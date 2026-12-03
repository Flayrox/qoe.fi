package discover

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/modules/home"
	"github.com/qoefi/api/internal/testutil"
)

var poolTest *pgxpool.Pool

func TestMain(m *testing.M) {
	p, err := testutil.TryPool(context.Background())
	if err != nil {
		log.Printf("testcontainers indisponible, tests DB skippes: %v", err)
		poolTest = nil
	} else {
		poolTest = p
	}
	code := m.Run()
	if poolTest != nil {
		testutil.Cleanup()
	}
	os.Exit(code)
}

func requirePool(t *testing.T) {
	t.Helper()
	if poolTest == nil {
		t.Skip("DB indisponible (Docker/testcontainers requis)")
	}
}

type mockStore struct {
	popularFn         func(ctx context.Context, viewerID string, excludeFollowed bool, limit int) ([]ArticleHit, error)
	anchorFn          func(ctx context.Context, viewerID string) (*AnchorArticle, error)
	similarFn         func(ctx context.Context, anchorID, embeddingText, viewerID string, limit int) ([]ArticleHit, error)
	topicFn           func(ctx context.Context, topic, viewerID string, limit int) ([]ArticleHit, error)
	fallbackTopicsFn  func(ctx context.Context, limit int) ([]string, error)
}

func (m *mockStore) PopularRecentArticles(ctx context.Context, viewerID string, excludeFollowed bool, limit int) ([]ArticleHit, error) {
	if m.popularFn == nil {
		return nil, nil
	}
	return m.popularFn(ctx, viewerID, excludeFollowed, limit)
}

func (m *mockStore) LatestEngagedAnchor(ctx context.Context, viewerID string) (*AnchorArticle, error) {
	if m.anchorFn == nil {
		return nil, nil
	}
	return m.anchorFn(ctx, viewerID)
}

func (m *mockStore) SimilarArticles(ctx context.Context, anchorID, embeddingText, viewerID string, limit int) ([]ArticleHit, error) {
	if m.similarFn == nil {
		return nil, nil
	}
	return m.similarFn(ctx, anchorID, embeddingText, viewerID, limit)
}

func (m *mockStore) TopicArticles(ctx context.Context, topic, viewerID string, limit int) ([]ArticleHit, error) {
	if m.topicFn == nil {
		return nil, nil
	}
	return m.topicFn(ctx, topic, viewerID, limit)
}

func (m *mockStore) FallbackActiveTopics(ctx context.Context, limit int) ([]string, error) {
	if m.fallbackTopicsFn == nil {
		return nil, nil
	}
	return m.fallbackTopicsFn(ctx, limit)
}

type mockTrends struct {
	fn func(ctx context.Context, limit int) ([]home.SemanticTrendingTopic, error)
}

func (m *mockTrends) GetSemanticTrends(ctx context.Context, limit int) ([]home.SemanticTrendingTopic, error) {
	if m.fn == nil {
		return nil, nil
	}
	return m.fn(ctx, limit)
}

type mockCreators struct {
	fn func(ctx context.Context, userID string, limit int) ([]home.SuggestedCreator, error)
}

func (m *mockCreators) GetSuggestedCreators(ctx context.Context, userID string, limit int) ([]home.SuggestedCreator, error) {
	if m.fn == nil {
		return nil, nil
	}
	return m.fn(ctx, userID, limit)
}

func hit(id, title string) ArticleHit {
	name := "Alice"
	username := "alice"
	return ArticleHit{
		ID:          id,
		Slug:        id + "-slug",
		Title:       title,
		Excerpt:     "Extrait " + title,
		ReadingTime: 5,
		PublishedAt: "2026-11-26T12:00:00Z",
		AuthorID:    "author-1",
		Author: ArticleAuthor{
			ID:       "author-1",
			Name:     &name,
			Username: &username,
		},
		Publisher: &ArticlePublisher{
			ID:   "pub-1",
			Name: "Pub",
			Slug: "pub",
			Type: "PERSONAL",
		},
	}
}

func TestBuild_DeduplicationAcrossShelves(t *testing.T) {
	store := &mockStore{
		popularFn: func(ctx context.Context, viewerID string, excludeFollowed bool, limit int) ([]ArticleHit, error) {
			return []ArticleHit{hit("a1", "Art 1"), hit("a2", "Art 2")}, nil
		},
		anchorFn: func(ctx context.Context, viewerID string) (*AnchorArticle, error) {
			return &AnchorArticle{ID: "anchor-1", Title: "Source", Slug: "source", EmbeddingText: "[0.1]"}, nil
		},
		similarFn: func(ctx context.Context, anchorID, embeddingText, viewerID string, limit int) ([]ArticleHit, error) {
			// a1 est déjà dans out_of_bubble → doit être dédupliqué ; a3 reste.
			return []ArticleHit{hit("a1", "Art 1"), hit("a3", "Art 3")}, nil
		},
		topicFn: func(ctx context.Context, topic, viewerID string, limit int) ([]ArticleHit, error) {
			if topic == "IA" {
				// Tous déjà vus → cette étagère doit être omise après dédup.
				return []ArticleHit{hit("a2", "Art 2"), hit("a3", "Art 3")}, nil
			}
			return []ArticleHit{hit("a3", "Art 3"), hit("a4", "Art 4")}, nil
		},
	}
	trends := &mockTrends{
		fn: func(ctx context.Context, limit int) ([]home.SemanticTrendingTopic, error) {
			return []home.SemanticTrendingTopic{
				{ID: "IA", TopicName: "IA"},
				{ID: "Climat", TopicName: "Climat"},
			}, nil
		},
	}
	creators := &mockCreators{
		fn: func(ctx context.Context, userID string, limit int) ([]home.SuggestedCreator, error) {
			return []home.SuggestedCreator{{ID: "c1", Name: "Bob", Username: "bob"}}, nil
		},
	}

	svc := NewServiceWithDeps(store, trends, creators)
	res, err := svc.Build(context.Background(), "viewer-123")
	if err != nil {
		t.Fatalf("Build: %v", err)
	}

	// Attendu : out_of_bubble (a1, a2), because_you_liked (a3), topic_carousel Climat (a4), suggested_creators (c1).
	if len(res.Shelves) != 4 {
		t.Fatalf("len(Shelves) = %d, attendu 4 (%+v)", len(res.Shelves), res.Shelves)
	}
	if res.Shelves[0].Kind != ShelfOutOfBubble || len(res.Shelves[0].Articles) != 2 {
		t.Fatalf("shelf 0 inattendue: %+v", res.Shelves[0])
	}
	if res.Shelves[1].Kind != ShelfBecauseYouLiked || len(res.Shelves[1].Articles) != 1 || res.Shelves[1].Articles[0].ID != "a3" {
		t.Fatalf("shelf 1 inattendue: %+v", res.Shelves[1])
	}
	if res.Shelves[2].Kind != ShelfTopicCarousel || res.Shelves[2].Title != "Climat" || len(res.Shelves[2].Articles) != 1 || res.Shelves[2].Articles[0].ID != "a4" {
		t.Fatalf("shelf 2 inattendue: %+v", res.Shelves[2])
	}
	if res.Shelves[3].Kind != ShelfSuggestedCreators || len(res.Shelves[3].Creators) != 1 {
		t.Fatalf("shelf 3 inattendue: %+v", res.Shelves[3])
	}
}

func TestBuild_GracefulDegradationOnProviderFailure(t *testing.T) {
	store := &mockStore{
		popularFn: func(ctx context.Context, viewerID string, excludeFollowed bool, limit int) ([]ArticleHit, error) {
			return nil, errors.New("db timeout")
		},
		anchorFn: func(ctx context.Context, viewerID string) (*AnchorArticle, error) {
			return nil, errors.New("pgvector down")
		},
		topicFn: func(ctx context.Context, topic, viewerID string, limit int) ([]ArticleHit, error) {
			return []ArticleHit{hit("a10", "Topic Art")}, nil
		},
		fallbackTopicsFn: func(ctx context.Context, limit int) ([]string, error) {
			return []string{"Tech"}, nil
		},
	}
	trends := &mockTrends{
		fn: func(ctx context.Context, limit int) ([]home.SemanticTrendingTopic, error) {
			return nil, errors.New("trends unavailable")
		},
	}
	creators := &mockCreators{
		fn: func(ctx context.Context, userID string, limit int) ([]home.SuggestedCreator, error) {
			return nil, errors.New("creators unavailable")
		},
	}

	svc := NewServiceWithDeps(store, trends, creators)
	res, err := svc.Build(context.Background(), "viewer-1")
	if err != nil {
		t.Fatalf("Build ne doit pas échouer sur panne partielle: %v", err)
	}
	if len(res.Shelves) != 1 || res.Shelves[0].Kind != ShelfTopicCarousel || res.Shelves[0].Title != "Tech" {
		t.Fatalf("attendu uniquement topic_carousel Tech via fallback, got %+v", res.Shelves)
	}
}

func TestBuild_ProviderTimeoutBounded(t *testing.T) {
	store := &mockStore{
		popularFn: func(ctx context.Context, viewerID string, excludeFollowed bool, limit int) ([]ArticleHit, error) {
			<-ctx.Done()
			return nil, ctx.Err()
		},
		topicFn: func(ctx context.Context, topic, viewerID string, limit int) ([]ArticleHit, error) {
			return []ArticleHit{hit("a20", "Fast")}, nil
		},
	}
	trends := &mockTrends{
		fn: func(ctx context.Context, limit int) ([]home.SemanticTrendingTopic, error) {
			return []home.SemanticTrendingTopic{{ID: "Science", TopicName: "Science"}}, nil
		},
	}

	svc := NewServiceWithDeps(store, trends, nil)
	svc.providerTimeout = 40 * time.Millisecond

	start := time.Now()
	res, err := svc.Build(context.Background(), "")
	elapsed := time.Since(start)
	if err != nil {
		t.Fatalf("Build: %v", err)
	}
	if elapsed > 500*time.Millisecond {
		t.Fatalf("Build trop lent (%v), timeout provider non respecté", elapsed)
	}
	if len(res.Shelves) != 1 || res.Shelves[0].Articles[0].ID != "a20" {
		t.Fatalf("shelves inattendues: %+v", res.Shelves)
	}
}

func TestBuild_AnonymousVsAuthenticated(t *testing.T) {
	var seenExcludeFollowed []bool
	anchorCalled := false

	store := &mockStore{
		popularFn: func(ctx context.Context, viewerID string, excludeFollowed bool, limit int) ([]ArticleHit, error) {
			seenExcludeFollowed = append(seenExcludeFollowed, excludeFollowed)
			return []ArticleHit{hit("p1", "Pop")}, nil
		},
		anchorFn: func(ctx context.Context, viewerID string) (*AnchorArticle, error) {
			anchorCalled = true
			return &AnchorArticle{ID: "anc-1", Title: "Mon article", Slug: "mon-article", EmbeddingText: "[0.2]"}, nil
		},
		similarFn: func(ctx context.Context, anchorID, embeddingText, viewerID string, limit int) ([]ArticleHit, error) {
			return []ArticleHit{hit("s1", "Sim")}, nil
		},
	}

	svc := NewServiceWithDeps(store, &mockTrends{}, &mockCreators{})

	// Cas anonyme
	anonRes, err := svc.Build(context.Background(), "")
	if err != nil {
		t.Fatalf("Build anon: %v", err)
	}
	if anchorCalled {
		t.Fatal("LatestEngagedAnchor ne doit pas être appelé pour un anonyme")
	}
	if len(seenExcludeFollowed) != 1 || seenExcludeFollowed[0] {
		t.Fatalf("excludeFollowed attendu false pour anonyme, got %v", seenExcludeFollowed)
	}
	if len(anonRes.Shelves) != 1 || anonRes.Shelves[0].Title != "Populaires cette semaine" {
		t.Fatalf("étagère anonyme inattendue: %+v", anonRes.Shelves)
	}

	// Cas connecté
	authRes, err := svc.Build(context.Background(), "user-42")
	if err != nil {
		t.Fatalf("Build auth: %v", err)
	}
	if !anchorCalled {
		t.Fatal("LatestEngagedAnchor attendu pour utilisateur connecté")
	}
	if len(seenExcludeFollowed) != 2 || !seenExcludeFollowed[1] {
		t.Fatalf("excludeFollowed attendu true pour connecté, got %v", seenExcludeFollowed)
	}
	if len(authRes.Shelves) != 2 {
		t.Fatalf("len(Shelves) connecté = %d, attendu 2", len(authRes.Shelves))
	}
	if authRes.Shelves[0].Title != "Hors de votre bulle" {
		t.Fatalf("titre hors bulle inattendu: %q", authRes.Shelves[0].Title)
	}
	if authRes.Shelves[1].Kind != ShelfBecauseYouLiked || authRes.Shelves[1].Anchor == nil || authRes.Shelves[1].Anchor.ID != "anc-1" {
		t.Fatalf("étagère because_you_liked inattendue: %+v", authRes.Shelves[1])
	}
}

func TestHandler_GetDiscover_HTTP(t *testing.T) {
	store := &mockStore{
		popularFn: func(ctx context.Context, viewerID string, excludeFollowed bool, limit int) ([]ArticleHit, error) {
			return []ArticleHit{hit("h1", "HTTP Art")}, nil
		},
	}
	svc := NewServiceWithDeps(store, &mockTrends{}, &mockCreators{})
	h := NewHandler(svc)

	r := chi.NewRouter()
	h.RegisterPublic(r)

	req := httptest.NewRequest(http.MethodGet, "/v1/discover", nil)
	req = req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, "viewer-http"))
	rr := httptest.NewRecorder()
	r.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, attendu 200 (body=%s)", rr.Code, rr.Body.String())
	}

	var decoded DiscoverResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &decoded); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(decoded.Shelves) != 1 || decoded.Shelves[0].Articles[0].ID != "h1" {
		t.Fatalf("réponse HTTP inattendue: %+v", decoded)
	}
}

func TestDiscover_DBIntegration(t *testing.T) {
	requirePool(t)
	svc := NewService(poolTest, home.NewService(poolTest))
	res, err := svc.Build(context.Background(), "")
	if err != nil {
		t.Fatalf("Build DB: %v", err)
	}
	if res.Shelves == nil {
		t.Fatal("Shelves ne doit jamais être nil")
	}
}

type memCache struct {
	data map[string]string
	sets int
}

func (m *memCache) Get(_ context.Context, key string) (string, error) {
	v, ok := m.data[key]
	if !ok {
		return "", errors.New("miss")
	}
	return v, nil
}

func (m *memCache) Set(_ context.Context, key, value string, _ time.Duration) error {
	if m.data == nil {
		m.data = map[string]string{}
	}
	m.data[key] = value
	m.sets++
	return nil
}

func TestBuild_CacheHitAndSkipEmpty(t *testing.T) {
	calls := 0
	store := &mockStore{
		popularFn: func(context.Context, string, bool, int) ([]ArticleHit, error) {
			calls++
			return []ArticleHit{{ID: "c1", Title: "Cached Article"}}, nil
		},
	}
	cache := &memCache{}
	svc := NewServiceWithDeps(store, nil, nil)
	svc.SetCache(cache)

	// 1er appel : miss -> peuple le cache
	res1, err := svc.Build(context.Background(), "")
	if err != nil || len(res1.Shelves) != 1 || calls != 1 || cache.sets != 1 {
		t.Fatalf("1er appel inattendu: res=%+v err=%v calls=%d sets=%d", res1, err, calls, cache.sets)
	}

	// 2e appel : hit -> ne rappelle pas le store
	res2, err := svc.Build(context.Background(), "")
	if err != nil || len(res2.Shelves) != 1 || res2.Shelves[0].Articles[0].ID != "c1" || calls != 1 {
		t.Fatalf("2e appel (hit cache) inattendu: res=%+v err=%v calls=%d", res2, err, calls)
	}

	// Réponse vide -> ne doit PAS être mise en cache
	emptyStore := &mockStore{
		popularFn: func(context.Context, string, bool, int) ([]ArticleHit, error) {
			return nil, nil
		},
	}
	emptyCache := &memCache{}
	emptySvc := NewServiceWithDeps(emptyStore, nil, nil)
	emptySvc.SetCache(emptyCache)
	if _, err := emptySvc.Build(context.Background(), "u1"); err != nil {
		t.Fatalf("Build vide: %v", err)
	}
	if emptyCache.sets != 0 {
		t.Fatalf("une réponse vide ne doit pas être cachée (sets=%d)", emptyCache.sets)
	}
}
