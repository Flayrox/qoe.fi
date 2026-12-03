package discover

import (
	"context"
	"encoding/json"
	"log"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/modules/home"
	"github.com/redis/go-redis/v9"
	"golang.org/x/sync/errgroup"
)

const (
	defaultProviderTimeout = 3 * time.Second
	defaultShelfLimit      = 10
	defaultCreatorsLimit   = 6
	maxTopicCarousels      = 2
	cacheAnonTTL           = 5 * time.Minute
	cacheUserTTL           = 2 * time.Minute
	cacheOpTimeout         = 200 * time.Millisecond
)

// Cache est l'interface minimale de cache JSON utilisée par Service.
type Cache interface {
	Get(ctx context.Context, key string) (string, error)
	Set(ctx context.Context, key string, value string, ttl time.Duration) error
}

type redisCacheAdapter struct {
	client *redis.Client
}

func (a *redisCacheAdapter) Get(ctx context.Context, key string) (string, error) {
	return a.client.Get(ctx, key).Result()
}

func (a *redisCacheAdapter) Set(ctx context.Context, key string, value string, ttl time.Duration) error {
	return a.client.Set(ctx, key, value, ttl).Err()
}

// Service orchestre les providers d'étagères pour GET /v1/discover.
type Service struct {
	store           Store
	trends          TrendsProvider
	creators        CreatorsProvider
	cache           Cache
	providerTimeout time.Duration
}

// SetRedisCache branche un cache Redis optionnel sur GET /v1/discover.
func (s *Service) SetRedisCache(rc *redis.Client) {
	if rc != nil {
		s.cache = &redisCacheAdapter{client: rc}
	}
}

// SetCache branche un cache injectable (tests unitaires).
func (s *Service) SetCache(c Cache) {
	s.cache = c
}

func discoverCacheKeyAndTTL(viewerID string) (string, time.Duration) {
	if viewerID == "" {
		return "discover:v1:anon", cacheAnonTTL
	}
	return "discover:v1:user:" + viewerID, cacheUserTTL
}

// NewService construit le service de découverte branché sur Postgres et home.Service.
func NewService(pool *pgxpool.Pool, homeSvc *home.Service) *Service {
	var trends TrendsProvider
	var creators CreatorsProvider
	if homeSvc != nil {
		trends = homeSvc
		creators = homeSvc
	}
	return &Service{
		store:           newPGStore(pool),
		trends:          trends,
		creators:        creators,
		providerTimeout: defaultProviderTimeout,
	}
}

// NewServiceWithDeps construit un Service injectable pour les tests unitaires.
func NewServiceWithDeps(store Store, trends TrendsProvider, creators CreatorsProvider) *Service {
	return &Service{
		store:           store,
		trends:          trends,
		creators:        creators,
		providerTimeout: defaultProviderTimeout,
	}
}

// Build assemble les étagères de découverte en parallèle avec timeout borné,
// dégradation gracieuse par provider et déduplication inter-étagères.
func (s *Service) Build(ctx context.Context, viewerID string) (DiscoverResponse, error) {
	if s.cache != nil {
		key, _ := discoverCacheKeyAndTTL(viewerID)
		cctx, cancel := context.WithTimeout(ctx, cacheOpTimeout)
		raw, err := s.cache.Get(cctx, key)
		cancel()
		if err == nil && raw != "" {
			var cached DiscoverResponse
			if uerr := json.Unmarshal([]byte(raw), &cached); uerr == nil && len(cached.Shelves) > 0 {
				return cached, nil
			}
		}
	}

	var (
		outOfBubbleShelf *Shelf
		becauseShelf     *Shelf
		topicShelves     []Shelf
		creatorsShelf    *Shelf
	)

	g, gctx := errgroup.WithContext(ctx)

	// 1. Hors de votre bulle / Populaires récents
	g.Go(func() error {
		pctx, cancel := context.WithTimeout(gctx, s.providerTimeout)
		defer cancel()

		articles, err := s.store.PopularRecentArticles(pctx, viewerID, viewerID != "", defaultShelfLimit)
		if err != nil {
			log.Printf("[discover] out_of_bubble: %v", err)
			return nil
		}
		if len(articles) == 0 {
			return nil
		}
		title := "Populaires cette semaine"
		if viewerID != "" {
			title = "Hors de votre bulle"
		}
		outOfBubbleShelf = &Shelf{
			Kind:     ShelfOutOfBubble,
			ID:       string(ShelfOutOfBubble),
			Title:    title,
			Articles: articles,
		}
		return nil
	})

	// 2. Parce que vous avez aimé (uniquement si connecté avec historique vectorisé)
	if viewerID != "" {
		g.Go(func() error {
			pctx, cancel := context.WithTimeout(gctx, s.providerTimeout)
			defer cancel()

			anchor, err := s.store.LatestEngagedAnchor(pctx, viewerID)
			if err != nil {
				log.Printf("[discover] because_you_liked anchor: %v", err)
				return nil
			}
			if anchor == nil {
				return nil
			}
			articles, err := s.store.SimilarArticles(pctx, anchor.ID, anchor.EmbeddingText, viewerID, defaultShelfLimit)
			if err != nil {
				log.Printf("[discover] because_you_liked similar: %v", err)
				return nil
			}
			if len(articles) == 0 {
				return nil
			}
			becauseShelf = &Shelf{
				Kind:  ShelfBecauseYouLiked,
				ID:    string(ShelfBecauseYouLiked),
				Title: "Parce que vous avez aimé « " + anchor.Title + " »",
				Anchor: &ShelfAnchor{
					ID:    anchor.ID,
					Title: anchor.Title,
					Slug:  anchor.Slug,
				},
				Articles: articles,
			}
			return nil
		})
	}

	// 3. Carrousels thématiques (tendances sémantiques + repli tags actifs)
	g.Go(func() error {
		pctx, cancel := context.WithTimeout(gctx, s.providerTimeout)
		defer cancel()

		topics := s.resolveTopics(pctx)
		for _, topic := range topics {
			articles, err := s.store.TopicArticles(pctx, topic, viewerID, defaultShelfLimit)
			if err != nil {
				log.Printf("[discover] topic_carousel %q: %v", topic, err)
				continue
			}
			if len(articles) == 0 {
				continue
			}
			slug := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(topic), " ", "-"))
			topicShelves = append(topicShelves, Shelf{
				Kind:  ShelfTopicCarousel,
				ID:    "topic:" + slug,
				Title: topic,
				Anchor: &ShelfAnchor{
					ID:    topic,
					Title: topic,
					Slug:  slug,
				},
				Articles: articles,
			})
		}
		return nil
	})

	// 4. Créateurs suggérés
	if s.creators != nil {
		g.Go(func() error {
			pctx, cancel := context.WithTimeout(gctx, s.providerTimeout)
			defer cancel()

			raw, err := s.creators.GetSuggestedCreators(pctx, viewerID, defaultCreatorsLimit)
			if err != nil {
				log.Printf("[discover] suggested_creators: %v", err)
				return nil
			}
			if len(raw) == 0 {
				return nil
			}
			creators := make([]SuggestedCreator, 0, len(raw))
			for _, c := range raw {
				creators = append(creators, SuggestedCreator{
					ID:                 c.ID,
					Name:               c.Name,
					Username:           c.Username,
					Subdomain:          c.Subdomain,
					CustomDomain:       c.CustomDomain,
					LogoURL:            c.LogoURL,
					HeroText:           c.HeroText,
					IsCertified:        c.IsCertified,
					AffinityScore:      c.AffinityScore,
					RecentArticleTitle: c.RecentArticleTitle,
					SubscribersCount:   c.SubscribersCount,
				})
			}
			creatorsShelf = &Shelf{
				Kind:     ShelfSuggestedCreators,
				ID:       string(ShelfSuggestedCreators),
				Title:    "Créateurs suggérés",
				Creators: creators,
			}
			return nil
		})
	}

	_ = g.Wait()

	// Assemblage ordonné + déduplication inter-étagères par article.ID
	seenArticles := make(map[string]struct{})
	shelves := make([]Shelf, 0, 5)

	appendArticleShelf := func(sh *Shelf) {
		if sh == nil {
			return
		}
		deduped := make([]ArticleHit, 0, len(sh.Articles))
		for _, a := range sh.Articles {
			if _, ok := seenArticles[a.ID]; ok {
				continue
			}
			seenArticles[a.ID] = struct{}{}
			deduped = append(deduped, a)
		}
		if len(deduped) == 0 {
			return
		}
		copied := *sh
		copied.Articles = deduped
		shelves = append(shelves, copied)
	}

	appendArticleShelf(outOfBubbleShelf)
	appendArticleShelf(becauseShelf)
	for i := range topicShelves {
		appendArticleShelf(&topicShelves[i])
	}
	if creatorsShelf != nil && len(creatorsShelf.Creators) > 0 {
		shelves = append(shelves, *creatorsShelf)
	}

	resp := DiscoverResponse{Shelves: shelves}
	if s.cache != nil && len(shelves) > 0 {
		if raw, err := json.Marshal(resp); err == nil {
			key, ttl := discoverCacheKeyAndTTL(viewerID)
			cctx, cancel := context.WithTimeout(ctx, cacheOpTimeout)
			_ = s.cache.Set(cctx, key, string(raw), ttl)
			cancel()
		}
	}

	return resp, nil
}

func (s *Service) resolveTopics(ctx context.Context) []string {
	var topics []string
	if s.trends != nil {
		trends, err := s.trends.GetSemanticTrends(ctx, maxTopicCarousels)
		if err != nil {
			log.Printf("[discover] semantic trends: %v", err)
		} else {
			for _, t := range trends {
				if name := strings.TrimSpace(t.TopicName); name != "" {
					topics = append(topics, name)
				}
			}
		}
	}
	if len(topics) == 0 && s.store != nil {
		fallback, err := s.store.FallbackActiveTopics(ctx, maxTopicCarousels)
		if err != nil {
			log.Printf("[discover] fallback topics: %v", err)
		} else {
			topics = append(topics, fallback...)
		}
	}
	if len(topics) > maxTopicCarousels {
		topics = topics[:maxTopicCarousels]
	}
	return topics
}
