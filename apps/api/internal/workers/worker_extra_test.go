package workers

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/hibiken/asynq"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/meilisearch/meilisearch-go"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/subscriptions"
	"github.com/qoefi/api/internal/testutil"
	"github.com/qoefi/api/internal/vectorfeed"
)

// ─── Newsletter worker ────────────────────────────────────────────────

func seedNewsletter(t *testing.T) string {
	requirePool(t)
	t.Helper()
	fx, err := testutil.SeedWebhooks(context.Background(), poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	// 2 abonnés actifs + 1 inactif (pas compté).
	subs := []struct {
		email   string
		active  bool
		premium bool
	}{
		{"a@test.dev", true, false},
		{"b@test.dev", true, true},
		{"c@test.dev", false, false},
	}
	for _, s := range subs {
		if _, err := poolTest.Exec(context.Background(),
			`INSERT INTO "Subscriber" (id, email, "publisherId", status, "isActive", "isPremium", "updatedAt")
			 VALUES (gen_random_uuid()::text, $1, $2, 'ACTIVE', $3, $4, now())`,
			s.email, fx.PublisherID, s.active, s.premium,
		); err != nil {
			t.Fatalf("subscriber %s: %v", s.email, err)
		}
	}
	return fx.PublisherID
}

func TestNewsletter_HandleArticlePublished_ProcessesActiveSubscribers(t *testing.T) {
	pubID := seedNewsletter(t)
	worker := NewNewsletterWorker(poolTest)

	payload, _ := json.Marshal(map[string]any{
		"publisherId": pubID,
		"articleId":   "art_news",
		"authorId":    "00000000-0000-0000-0000-000000000010",
		"title":       "Lettre",
		"visibility":  "PUBLIC",
	})
	if err := worker.HandleArticlePublished(context.Background(), asynq.NewTask("article.published", payload)); err != nil {
		t.Fatalf("HandleArticlePublished: %v", err)
	}
}

func TestNewsletter_HandleArticlePublished_NoSubscribers(t *testing.T) {
	requirePool(t)
	fx, err := testutil.SeedWebhooks(context.Background(), poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	worker := NewNewsletterWorker(poolTest)

	payload, _ := json.Marshal(map[string]any{
		"publisherId": fx.PublisherID,
		"articleId":   "art_1", "title": "x",
	})
	if err := worker.HandleArticlePublished(context.Background(), asynq.NewTask("article.published", payload)); err != nil {
		t.Fatalf("HandleArticlePublished: %v", err)
	}
}

func TestNewsletter_HandleArticlePublished_InvalidPayload(t *testing.T) {
	worker := NewNewsletterWorker(poolTest)
	if err := worker.HandleArticlePublished(context.Background(), asynq.NewTask("article.published", []byte("{bad"))); err == nil {
		t.Fatal("payload invalide = nil, attendu erreur")
	}
}

func TestNewsletter_HandlePostLiked_NoOp(t *testing.T) {
	worker := NewNewsletterWorker(poolTest)
	payload, _ := json.Marshal(map[string]any{"postId": "p1"})
	if err := worker.HandlePostLiked(context.Background(), asynq.NewTask("post.liked", payload)); err != nil {
		t.Fatalf("HandlePostLiked: %v", err)
	}
}

func TestNewsletter_StripHTML(t *testing.T) {
	if got := stripHTML("<p>Bonjour <b>monde</b></p>"); got != "Bonjour monde" {
		t.Fatalf("stripHTML = %q", got)
	}
}

// ─── Stripe worker ────────────────────────────────────────────────────

// seedStripe crée une publication personnelle + owner avec wallet à 0.
func seedStripe(t *testing.T) (pubID, ownerID string) {
	requirePool(t)
	t.Helper()
	fx, err := testutil.SeedWebhooks(context.Background(), poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	// Le owner du seed a la publication personnelle → GetPersonalOwnerForCredit.
	return fx.PublisherID, fx.OwnerID
}

func stripeTask(t *testing.T, eventID, eventType string, data map[string]any) *asynq.Task {
	t.Helper()
	payload, _ := json.Marshal(map[string]any{
		"eventId":   eventID,
		"eventType": eventType,
		"data":      data,
	})
	return asynq.NewTask("stripe.event", payload)
}

func TestStripe_PaymentSucceeded_CreditsOwnerWallet(t *testing.T) {
	pubID, ownerID := seedStripe(t)
	worker := NewStripeWorker(poolTest, nil)

	err := worker.HandleStripeEvent(context.Background(), stripeTask(t, "evt_1", "invoice.payment_succeeded", map[string]any{
		"metadata": map[string]any{
			"creatorId":       pubID,
			"subscriberEmail": "reader@test.dev",
		},
		"customer_email": "reader@test.dev",
		"amount_paid":    float64(2000), // 20,00 €
	}))
	if err != nil {
		t.Fatalf("HandleStripeEvent: %v", err)
	}

	// Barème unique : c'est le droit Pro (SubscriptionGrant) qui fixe la
	// commission, plus le rôle du compte. Sans octroi Pro → 10 % → 18,00 €.
	var balance int32
	if err := poolTest.QueryRow(context.Background(),
		`SELECT "walletBalanceCents" FROM "User" WHERE id = $1`, ownerID,
	).Scan(&balance); err != nil {
		t.Fatalf("wallet: %v", err)
	}
	if balance != 1800 {
		t.Fatalf("wallet = %d, attendu 1800 (2000 - 10%%)", balance)
	}

	// Avec le droit Pro accordé à la publication, la commission passe à 5 %.
	now := time.Now().UTC()
	if _, err := subscriptions.GrantPlan(context.Background(), poolTest,
		subscriptions.SubjectPublisher, pubID, subscriptions.PlanPro, now, nil,
		"staff", "test barème", now); err != nil {
		t.Fatalf("octroi Pro: %v", err)
	}
	if err := worker.HandleStripeEvent(context.Background(), stripeTask(t, "evt_2", "invoice.payment_succeeded", map[string]any{
		"metadata": map[string]any{
			"creatorId":       pubID,
			"subscriberEmail": "reader@test.dev",
		},
		"customer_email": "reader@test.dev",
		"amount_paid":    float64(2000),
	})); err != nil {
		t.Fatalf("HandleStripeEvent (Pro): %v", err)
	}
	if err := poolTest.QueryRow(context.Background(),
		`SELECT "walletBalanceCents" FROM "User" WHERE id = $1`, ownerID,
	).Scan(&balance); err != nil {
		t.Fatalf("wallet (Pro): %v", err)
	}
	if balance != 3700 {
		t.Fatalf("wallet = %d, attendu 3700 (1800 + 2000 - 5%%)", balance)
	}

	// L'abonné est premium (isActive + isPremium + LTV).
	var isPremium bool
	if err := poolTest.QueryRow(context.Background(),
		`SELECT "isPremium" FROM "Subscriber" WHERE email = 'reader@test.dev' AND "publisherId" = $1`,
		pubID,
	).Scan(&isPremium); err != nil {
		t.Fatalf("subscriber: %v", err)
	}
	if !isPremium {
		t.Fatal("abonné non premium après payment_succeeded")
	}
}

func TestStripe_SubscriptionDeleted_SetsCanceled(t *testing.T) {
	pubID, _ := seedStripe(t)
	worker := NewStripeWorker(poolTest, nil)

	// Abonné actif au départ.
	if _, err := poolTest.Exec(context.Background(),
		`INSERT INTO "Subscriber" (id, email, "publisherId", status, "isActive", "isPremium", "updatedAt")
		 VALUES (gen_random_uuid()::text, 'del@test.dev', $1, 'ACTIVE', true, true, now())`,
		pubID,
	); err != nil {
		t.Fatalf("subscriber: %v", err)
	}

	err := worker.HandleStripeEvent(context.Background(), stripeTask(t, "evt_2", "customer.subscription.deleted", map[string]any{
		"metadata": map[string]any{
			"creatorId":       pubID,
			"subscriberEmail": "del@test.dev",
		},
	}))
	if err != nil {
		t.Fatalf("HandleStripeEvent: %v", err)
	}

	var status string
	var active bool
	if err := poolTest.QueryRow(context.Background(),
		`SELECT status, "isActive" FROM "Subscriber" WHERE email = 'del@test.dev'`,
	).Scan(&status, &active); err != nil {
		t.Fatalf("subscriber: %v", err)
	}
	if status != "CANCELED" || active {
		t.Fatalf("subscriber = %q/%v, attendu CANCELED/inactif", status, active)
	}
}

// L'annulation Stripe d'un abonnement créateur arrive sans subscriberEmail
// (metadata posée par Checkout, mais l'ancien code ne la posait pas) : l'id
// d'abonnement doit suffire à couper l'accès.
func TestStripe_SubscriptionDeleted_ByIdSansMetadata(t *testing.T) {
	pubID, _ := seedStripe(t)
	worker := NewStripeWorker(poolTest, nil)

	if _, err := poolTest.Exec(context.Background(),
		`INSERT INTO "Subscriber" (id, email, "publisherId", status, "isActive", "isPremium", "stripeSubscriptionId", "updatedAt")
		 VALUES (gen_random_uuid()::text, 'byid@test.dev', $1, 'ACTIVE', true, true, 'sub_deleted_1', now())`,
		pubID,
	); err != nil {
		t.Fatalf("subscriber: %v", err)
	}

	if err := worker.HandleStripeEvent(context.Background(), stripeTask(t, "evt_del_byid", "customer.subscription.deleted", map[string]any{
		"object": map[string]any{"id": "sub_deleted_1", "metadata": map[string]any{}},
	})); err != nil {
		t.Fatalf("HandleStripeEvent: %v", err)
	}

	var status string
	var active, premium bool
	if err := poolTest.QueryRow(context.Background(),
		`SELECT status, "isActive", "isPremium" FROM "Subscriber" WHERE email = 'byid@test.dev'`,
	).Scan(&status, &active, &premium); err != nil {
		t.Fatalf("subscriber: %v", err)
	}
	if status != "CANCELED" || active || premium {
		t.Fatalf("subscriber = %q/%v/%v, attendu CANCELED/false/false", status, active, premium)
	}
}

// L'annulation d'un abonnement Plus doit couper le droit SubscriptionGrant
// (sinon le lecteur garde Plus même après résiliation).
func TestStripe_SubscriptionDeleted_RevokesPlusGrant(t *testing.T) {
	requirePool(t)
	fx, err := testutil.SeedWebhooks(context.Background(), poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	worker := NewStripeWorker(poolTest, nil)
	now := time.Now().UTC()
	if _, err := subscriptions.EnsurePlanGrant(context.Background(), poolTest,
		subscriptions.SubjectUser, fx.OwnerID, subscriptions.PlanPlus,
		now, now.AddDate(0, 1, 0), "stripe", "stripe:sub_plus_1", now); err != nil {
		t.Fatalf("octroi Plus: %v", err)
	}

	if err := worker.HandleStripeEvent(context.Background(), stripeTask(t, "evt_plus_cancel", "customer.subscription.deleted", map[string]any{
		"object": map[string]any{
			"id":       "sub_plus_1",
			"metadata": map[string]any{"plan": "plus", "userId": fx.OwnerID},
		},
	})); err != nil {
		t.Fatalf("HandleStripeEvent: %v", err)
	}

	// Vérifier l'octroi Stripe lui-même (le compte peut aussi porter un Pro
	// laissé par un autre test partagé, qui donne Plus par héritage).
	var stillActive bool
	if err := poolTest.QueryRow(context.Background(),
		`SELECT EXISTS(
			SELECT 1 FROM "SubscriptionGrant"
			WHERE "note" = 'stripe:sub_plus_1' AND "grantedBy" = 'stripe'
			  AND ("endsAt" IS NULL OR "endsAt" > $1::timestamp)
		)`, time.Now().UTC(),
	).Scan(&stillActive); err != nil {
		t.Fatalf("lecture octroi: %v", err)
	}
	if stillActive {
		t.Fatal("octroi Plus encore effectif après customer.subscription.deleted")
	}
}

// La facture Stripe porte les metadata dans `subscription_details.metadata` :
// sans ce repli, le paiement n'était ni attribué ni crédité.
func TestStripe_PaymentSucceeded_SubscriptionDetailsMetadata(t *testing.T) {
	pubID, ownerID := seedStripe(t)
	worker := NewStripeWorker(poolTest, nil)

	// Le barème dépend du droit Pro (octroyé ou non par les tests partagés).
	fee := 10
	if subscriptions.HasPro(context.Background(), poolTest, pubID, time.Now().UTC()) {
		fee = 5
	}
	want := 1000 - 1000*fee/100

	if err := worker.HandleStripeEvent(context.Background(), stripeTask(t, "evt_invoice_meta", "invoice.payment_succeeded", map[string]any{
		"object": map[string]any{
			"subscription_details": map[string]any{
				"metadata": map[string]any{
					"creatorId":       pubID,
					"subscriberEmail": "invoice@test.dev",
				},
			},
			"amount_paid": float64(1000),
		},
	})); err != nil {
		t.Fatalf("HandleStripeEvent: %v", err)
	}

	var balance int32
	if err := poolTest.QueryRow(context.Background(),
		`SELECT "walletBalanceCents" FROM "User" WHERE id = $1`, ownerID,
	).Scan(&balance); err != nil {
		t.Fatalf("wallet: %v", err)
	}
	if int(balance) != want {
		t.Fatalf("wallet = %d, attendu %d (1000 - %d%%)", balance, want, fee)
	}
}

func TestStripe_UnknownEvent_NoOp(t *testing.T) {
	seedStripe(t)
	worker := NewStripeWorker(poolTest, nil)

	if err := worker.HandleStripeEvent(context.Background(), stripeTask(t, "evt_3", "checkout.session.completed", nil)); err != nil {
		t.Fatalf("HandleStripeEvent: %v", err)
	}
}

func TestStripe_PaymentFailed_SetsPastDue(t *testing.T) {
	pubID, _ := seedStripe(t)
	worker := NewStripeWorker(poolTest, nil)

	if _, err := poolTest.Exec(context.Background(),
		`INSERT INTO "Subscriber" (id, email, "publisherId", status, "isActive", "isPremium", "updatedAt")
		 VALUES (gen_random_uuid()::text, 'failed@test.dev', $1, 'ACTIVE', true, true, now())`,
		pubID,
	); err != nil {
		t.Fatalf("subscriber: %v", err)
	}

	if err := worker.HandleStripeEvent(context.Background(), stripeTask(t, "evt_failed", "invoice.payment_failed", map[string]any{
		"metadata": map[string]any{
			"creatorId":       pubID,
			"subscriberEmail": "failed@test.dev",
		},
	})); err != nil {
		t.Fatalf("HandleStripeEvent: %v", err)
	}

	var status string
	var active bool
	if err := poolTest.QueryRow(context.Background(),
		`SELECT status, "isActive" FROM "Subscriber" WHERE email = 'failed@test.dev'`,
	).Scan(&status, &active); err != nil {
		t.Fatalf("subscriber: %v", err)
	}
	if status != "PAST_DUE" || active {
		t.Fatalf("subscriber = %q/%v, attendu PAST_DUE/inactif", status, active)
	}
}

// resolvePublisherID doit retomber sur la publication personnelle quand
// creatorRef est un user (et non une publication).
func TestStripe_PaymentFailed_PersonalPublisherFallback(t *testing.T) {
	_, ownerID := seedStripe(t)
	fx, err := testutil.SeedWebhooks(context.Background(), poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	worker := NewStripeWorker(poolTest, nil)

	if _, err := poolTest.Exec(context.Background(),
		`INSERT INTO "Subscriber" (id, email, "publisherId", status, "isActive", "isPremium", "updatedAt")
		 VALUES (gen_random_uuid()::text, 'personal@test.dev', $1, 'ACTIVE', true, true, now())`,
		fx.PublisherID,
	); err != nil {
		t.Fatalf("subscriber: %v", err)
	}

	if err := worker.HandleStripeEvent(context.Background(), stripeTask(t, "evt_personal", "invoice.payment_failed", map[string]any{
		"metadata": map[string]any{
			"creatorId":       ownerID,
			"subscriberEmail": "personal@test.dev",
		},
	})); err != nil {
		t.Fatalf("HandleStripeEvent: %v", err)
	}

	var status string
	if err := poolTest.QueryRow(context.Background(),
		`SELECT status FROM "Subscriber" WHERE email = 'personal@test.dev'`,
	).Scan(&status); err != nil {
		t.Fatalf("subscriber: %v", err)
	}
	if status != "PAST_DUE" {
		t.Fatalf("subscriber = %q, attendu PAST_DUE via publication personnelle", status)
	}
}

func TestStripe_PaymentFailed_MissingMetadata_NoOp(t *testing.T) {
	seedStripe(t)
	worker := NewStripeWorker(poolTest, nil)

	if err := worker.HandleStripeEvent(context.Background(), stripeTask(t, "evt_nometadata", "invoice.payment_failed", nil)); err != nil {
		t.Fatalf("metadata absente = erreur, attendu no-op silencieux: %v", err)
	}
}

func TestStripe_MissingEventID_Error(t *testing.T) {
	seedStripe(t)
	worker := NewStripeWorker(poolTest, nil)

	payload, _ := json.Marshal(map[string]any{"eventType": "invoice.payment_succeeded"})
	if err := worker.HandleStripeEvent(context.Background(), asynq.NewTask("stripe.event", payload)); err == nil {
		t.Fatal("eventId manquant = nil, attendu erreur")
	}
}

func TestStripe_InvalidPayload_Error(t *testing.T) {
	worker := NewStripeWorker(poolTest, nil)
	if err := worker.HandleStripeEvent(context.Background(), asynq.NewTask("stripe.event", []byte("{"))); err == nil {
		t.Fatal("payload invalide = nil, attendu erreur")
	}
}

// ─── Search worker (Meilisearch mock) ─────────────────────────────────

// mockSyncer enregistre les opérations DeleteDocument/AddDocuments.
type mockSyncer struct {
	deleted []string
	added   []map[string]any
	err     error
}

func (m *mockSyncer) DeleteDocument(_ context.Context, identifier string, opts *meilisearch.DocumentOptions) (*meilisearch.TaskInfo, error) {
	if m.err != nil {
		return nil, m.err
	}
	m.deleted = append(m.deleted, identifier)
	return &meilisearch.TaskInfo{}, nil
}

func (m *mockSyncer) AddDocuments(_ context.Context, documentsPtr interface{}, opts *meilisearch.DocumentOptions) (*meilisearch.TaskInfo, error) {
	if m.err != nil {
		return nil, m.err
	}
	docs, _ := documentsPtr.([]any)
	for _, d := range docs {
		if doc, ok := d.(map[string]any); ok {
			m.added = append(m.added, doc)
		}
	}
	return &meilisearch.TaskInfo{}, nil
}

func newTestSearchWorker(t *testing.T, m *mockSyncer) *SearchWorker {
	t.Helper()
	return &SearchWorker{pool: poolTest, q: db.New(poolTest), idx: m}
}

func searchTask(t *testing.T, action, articleID string) *asynq.Task {
	t.Helper()
	payload, _ := json.Marshal(map[string]any{"action": action, "articleId": articleID})
	return asynq.NewTask("search.sync", payload)
}

func TestSearch_HandleSync_Upsert(t *testing.T) {
	requirePool(t)
	// Seed articles (auteur + publication + catégories).
	fx, err := testutil.SeedArticles(context.Background(), poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	_ = fx

	// Récupère un article publié réel (art_test_002 = article-payant).
	var articleID string
	if err := poolTest.QueryRow(context.Background(),
		`SELECT id FROM "Article" WHERE slug = 'recette-pates'`,
	).Scan(&articleID); err != nil {
		t.Fatalf("article: %v", err)
	}

	mock := &mockSyncer{}
	worker := newTestSearchWorker(t, mock)
	if err := worker.HandleSearchSync(context.Background(), searchTask(t, "upsert", articleID)); err != nil {
		t.Fatalf("HandleSearchSync: %v", err)
	}
	if len(mock.added) != 1 {
		t.Fatalf("added = %d, attendu 1 document", len(mock.added))
	}
	if mock.added[0]["id"] != articleID {
		t.Fatalf("doc id = %v", mock.added[0]["id"])
	}
	if mock.added[0]["published"] != true {
		t.Fatalf("doc published = %v", mock.added[0]["published"])
	}
	if len(mock.deleted) != 0 {
		t.Fatalf("deleted = %v, attendu 0", mock.deleted)
	}
}

func TestSearch_HandleSync_Delete(t *testing.T) {
	mock := &mockSyncer{}
	worker := newTestSearchWorker(t, mock)
	if err := worker.HandleSearchSync(context.Background(), searchTask(t, "delete", "art_x")); err != nil {
		t.Fatalf("HandleSearchSync(delete): %v", err)
	}
	if len(mock.deleted) != 1 || mock.deleted[0] != "art_x" {
		t.Fatalf("deleted = %v", mock.deleted)
	}
	if len(mock.added) != 0 {
		t.Fatalf("added = %v, attendu 0", mock.added)
	}
}

func TestSearch_HandleSync_UnknownArticle_Deletes(t *testing.T) {
	requirePool(t)
	mock := &mockSyncer{}
	worker := newTestSearchWorker(t, mock)
	if err := worker.HandleSearchSync(context.Background(), searchTask(t, "upsert", "art_inexistant")); err != nil {
		t.Fatalf("HandleSearchSync: %v", err)
	}
	if len(mock.deleted) != 1 || mock.deleted[0] != "art_inexistant" {
		t.Fatalf("deleted = %v, attendu suppression de l'article inconnu", mock.deleted)
	}
}

func TestSearch_HandleSync_MeliError_Returned(t *testing.T) {
	mock := &mockSyncer{err: errors.New("meili down")}
	worker := newTestSearchWorker(t, mock)
	if err := worker.HandleSearchSync(context.Background(), searchTask(t, "delete", "art_x")); err == nil {
		t.Fatal("erreur Meili = nil, attendu erreur")
	}
}

// meilisearchMock sert un faux serveur Meilisearch : il enregistre les
// requêtes et répond selon le chemin/méthode pour couvrir Setup/ensureIndex/
// doJSON/ReindexAll sans serveur réel.
type meilisearchMock struct {
	t        *testing.T
	requests []string
	// primaryOK : si true, le GET de l'index répond primaryKey "id" (le
	// chemin « index déjà corrigé ») ; sinon 404 → recréation de l'index.
	primaryOK bool
}

func (m *meilisearchMock) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	m.requests = append(m.requests, r.Method+" "+r.URL.Path)
	w.Header().Set("Content-Type", "application/json")
	switch {
	case r.Method == http.MethodGet && r.URL.Path == "/indexes/"+searchIndex:
		if m.primaryOK {
			_, _ = w.Write([]byte(`{"uid":"` + searchIndex + `","primaryKey":"id"}`))
		} else {
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"message":"index not found"}`))
		}
	case r.Method == http.MethodPost && r.URL.Path == "/indexes/"+searchIndex+"/documents/fetch":
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"results":[],"total":0,"offset":0,"limit":1000}`))
	case r.Method == http.MethodPost && r.URL.Path == "/indexes/"+searchIndex+"/documents":
		w.WriteHeader(http.StatusAccepted)
		_, _ = w.Write([]byte(`{"taskUid":42,"type":"documentAdditionOrUpdate","status":"enqueued"}`))
	case r.Method == http.MethodDelete && r.URL.Path == "/indexes/"+searchIndex:
		_, _ = w.Write([]byte(`{"taskUid":43}`))
	default:
		w.WriteHeader(http.StatusAccepted)
		_, _ = w.Write([]byte(`{"taskUid":1,"status":"enqueued"}`))
	}
}

func newMeiliServer(t *testing.T, primaryOK bool) (*httptest.Server, *meilisearchMock) {
	t.Helper()
	m := &meilisearchMock{t: t, primaryOK: primaryOK}
	srv := httptest.NewServer(m)
	t.Cleanup(srv.Close)
	return srv, m
}

// Le filtre de langue dépend d'un attribut filtrable : l'oublier dans le
// Setup rendrait la recherche silencieusement non filtrée.
func TestSearch_FilterableAttributesIncludeLanguage(t *testing.T) {
	found := false
	for _, attr := range searchFilterableAttributes {
		if attr == "language" {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("language absent des attributs filtrables : %v", searchFilterableAttributes)
	}
}

func TestSearch_Setup_CreatesIndexWhenMissing(t *testing.T) {
	srv, mock := newMeiliServer(t, false)
	t.Setenv("MEILISEARCH_HOST", srv.URL)

	worker := &SearchWorker{pool: poolTest, q: db.New(poolTest)}
	worker.Setup(context.Background())

	// GET index (404) + POST /indexes (create) + PATCH filterable + PATCH settings.
	joined := strings.Join(mock.requests, "\n")
	for _, want := range []string{
		"GET /indexes/" + searchIndex,
		"POST /indexes",
		"PATCH /indexes/" + searchIndex + "/settings",
		"PUT /indexes/" + searchIndex + "/settings/filterable-attributes",
	} {
		if !strings.Contains(joined, want) {
			t.Errorf("Setup devait émettre %q ; requêtes:\n%s", want, joined)
		}
	}
}

func TestSearch_Setup_KeepsExistingPrimaryKeyID(t *testing.T) {
	srv, mock := newMeiliServer(t, true)
	t.Setenv("MEILISEARCH_HOST", srv.URL)

	worker := &SearchWorker{pool: poolTest, q: db.New(poolTest)}
	worker.Setup(context.Background())

	joined := strings.Join(mock.requests, "\n")
	if strings.Contains(joined, "DELETE /indexes/"+searchIndex) {
		t.Errorf("index OK (primaryKey=id) : re-création indésirable:\n%s", joined)
	}
	if !strings.Contains(joined, "PUT /indexes/"+searchIndex+"/settings/filterable-attributes") {
		t.Errorf("filterable-attributes attendu:\n%s", joined)
	}
}

func TestSearch_ReindexAll_BackfillsArticles(t *testing.T) {
	requirePool(t)
	fx, err := testutil.SeedArticles(context.Background(), poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	_ = fx

	srv, _ := newMeiliServer(t, true)
	t.Setenv("MEILISEARCH_HOST", srv.URL)

	worker := &SearchWorker{pool: poolTest, q: db.New(poolTest)}
	total, upserted, err := worker.ReindexAll(context.Background())
	if err != nil {
		t.Fatalf("ReindexAll: %v", err)
	}
	if total <= 0 {
		t.Fatalf("total = %d, attendu > 0 articles en base", total)
	}
	if upserted != total {
		t.Fatalf("upserted = %d, attendu %d (aucun pré-existant)", upserted, total)
	}
}

// Le document indexé doit porter les métadonnées utiles à la recherche
// tenant (image + temps de lecture), sinon l’UI retombe sur le bundle.
func TestSearchDocMap_IncludesTenantMetadata(t *testing.T) {
	doc := searchDocMap(
		"art_1", "Titre", "<p>corps</p>", "titre", []string{"titre"},
		"author_1", pgtype.Text{String: "cat_1", Valid: true}, "pub_1", true, false, "fr-FR",
		pgtype.Text{String: "https://cdn.test/cover.jpg", Valid: true}, 7,
		pgtype.Text{}, pgtype.Text{},
		time.UnixMilli(1000), time.UnixMilli(2000),
	)
	if doc["imageUrl"] != "https://cdn.test/cover.jpg" {
		t.Fatalf("imageUrl = %v", doc["imageUrl"])
	}
	if doc["readingTime"] != int32(7) {
		t.Fatalf("readingTime = %v", doc["readingTime"])
	}
	if doc["categoryId"] != "cat_1" {
		t.Fatalf("categoryId = %v", doc["categoryId"])
	}
	if doc["language"] != "fr" {
		t.Fatalf("language = %v, attendu fr (sous-étiquette)", doc["language"])
	}
}

// Une langue inconnue ne doit pas créer de champ : le filtre Meilisearch
// conserve les documents sans `language` (fail-open).
func TestSearchDocMap_OmitsUnknownLanguage(t *testing.T) {
	doc := searchDocMap(
		"art_1", "Titre", "<p>corps</p>", "titre", []string{"titre"},
		"author_1", pgtype.Text{}, "pub_1", true, false, "",
		pgtype.Text{}, 7, pgtype.Text{}, pgtype.Text{},
		time.UnixMilli(1000), time.UnixMilli(2000),
	)
	if _, ok := doc["language"]; ok {
		t.Fatalf("language ne doit pas être indexé pour une langue inconnue : %v", doc["language"])
	}
}

// ─── Embedding worker (jina-embeddings-v3) ───────────────────────────

// mockEmbedder imite le service d'inférence (vecteur 1024 dims, tronqué en
// 512 par le worker via MRL).
type mockEmbedder struct {
	vec    []float32
	fn     func(text string, callIdx int) []float32
	inputs []string
	err    error
}

func (m *mockEmbedder) Embed(_ context.Context, text string) ([]float32, error) {
	idx := len(m.inputs)
	m.inputs = append(m.inputs, text)
	if m.err != nil {
		return nil, m.err
	}
	if m.fn != nil {
		return m.fn(text, idx), nil
	}
	return m.vec, nil
}

func vec1024() []float32 {
	v := make([]float32, 1024)
	for i := range v {
		v[i] = 0.01 * float32(i%97)
	}
	return v
}

func TestEmbedding_Normalize_StripsHTMLAndPaywall(t *testing.T) {
	got := normalizeForEmbedding("Titre", `<h1>Titre</h1><p>Intro <b>gratuite</b></p><div data-type="paywall-divider"></div><p>Contenu PAYANT SENSIBLE</p>`)
	if !strings.Contains(got, "Intro gratuite") {
		t.Fatalf("normalize: intro absente -> %q", got)
	}
	if strings.Contains(got, "PAYANT") {
		t.Fatalf("normalize: contenu premium leaké -> %q", got)
	}
	if strings.Contains(got, "<p>") || strings.Contains(got, "<div>") {
		t.Fatalf("normalize: HTML résiduel -> %q", got)
	}
	if strings.Contains(got, "  ") {
		t.Fatalf("normalize: espaces multiples -> %q", got)
	}
}

func TestEmbedding_Normalize_TruncatesLongText(t *testing.T) {
	long := strings.Repeat("éèàœ ", 15000) // ~135k octets UTF-8
	got := normalizeForEmbedding("T", long)
	if len(got) > maxArticleBytes {
		t.Fatalf("normalize: pas de troncature (%d octets > %d)", len(got), maxArticleBytes)
	}
	if !utf8.ValidString(got) {
		t.Fatal("normalize: troncature a cassé une rune UTF-8")
	}
}

func TestEmbedding_ChunkArticleForEmbedding_LongFrenchArticle(t *testing.T) {
	title := "Réflexions sur l'économie, la littérature et l'œuvre d'art"
	paragraph := "<p>« L'éducation esthétique et la liberté d'expression façonnent notre époque à travers des récits singuliers où chaque détail compte énormément. »</p>"
	section := "<h2>Chapitre sur l'équilibre général et la création</h2>" + strings.Repeat(paragraph, 6)
	// ~25 000 caractères avant le paywall + contenu sensible après le paywall.
	longHTML := strings.Repeat(section, 25) + `<div data-type="paywall-divider"></div><p>SECRET_PREMIUM_PAYWALL_LEAK</p>`

	chunks := chunkArticleForEmbedding(title, longHTML)
	if len(chunks) < 10 {
		t.Fatalf("attendu plusieurs chunks pour un article de ~25k car., obtenu %d", len(chunks))
	}
	for i, c := range chunks {
		if !utf8.ValidString(c) {
			t.Fatalf("chunk %d invalide UTF-8", i)
		}
		if len(c) > chunkMaxBytes {
			t.Fatalf("chunk %d dépasse %d octets: %d", i, chunkMaxBytes, len(c))
		}
		if !strings.HasPrefix(c, title+"\n\n") {
			t.Fatalf("chunk %d ne contient pas le titre en rappel en tête: %q", i, c[:min(len(c), 80)])
		}
		if strings.Contains(c, "SECRET_PREMIUM_PAYWALL_LEAK") {
			t.Fatalf("chunk %d contient du texte situé après le paywall", i)
		}
		if strings.Contains(c, "<p>") || strings.Contains(c, "<h2>") {
			t.Fatalf("chunk %d contient du HTML résiduel", i)
		}
	}
}

func TestEmbedding_EmbedChunks_MeanPoolsAndNormalizesL2(t *testing.T) {
	t.Setenv(envEmbeddingDims, "512")
	title := "Étude sur la littérature française et l'esthétique moderne"
	paragraph := "<p>« L'analyse approfondie des œuvres littéraires françaises révèle une richesse sémantique remarquable à chaque époque historique. »</p>"
	longHTML := strings.Repeat("<h2>Chapitre thématique</h2>"+strings.Repeat(paragraph, 6), 25)

	chunks := chunkArticleForEmbedding(title, longHTML)
	if len(chunks) < 10 {
		t.Fatalf("attendu >= 10 chunks, obtenu %d", len(chunks))
	}

	mock := &mockEmbedder{
		fn: func(_ string, callIdx int) []float32 {
			v := make([]float32, 1024)
			for d := range v {
				v[d] = 0.1
			}
			v[callIdx%512] = 5.0
			return v
		},
	}
	worker := &EmbeddingWorker{embedder: mock}

	finalVec, err := worker.embedChunks(context.Background(), "art_long", chunks)
	if err != nil {
		t.Fatalf("embedChunks: %v", err)
	}
	if len(mock.inputs) != len(chunks) {
		t.Fatalf("mockEmbedder appelé %d fois, attendu %d", len(mock.inputs), len(chunks))
	}
	if len(finalVec) != 512 {
		t.Fatalf("len(finalVec) = %d, attendu 512", len(finalVec))
	}

	var normSq float64
	for _, x := range finalVec {
		normSq += float64(x) * float64(x)
	}
	norm := math.Sqrt(normSq)
	if math.Abs(norm-1.0) > 1e-5 {
		t.Fatalf("norme L2 = %f, attendu 1.0", norm)
	}
	if finalVec[0] <= finalVec[1] {
		t.Fatalf("bonus chapô 1.5x non appliqué: finalVec[0]=%f <= finalVec[1]=%f", finalVec[0], finalVec[1])
	}
}

func TestEmbedding_HandleArticleEmbedding_LongArticle_MeanPoolsAndNormalizesL2(t *testing.T) {
	requirePool(t)
	t.Setenv(envEmbeddingURL, "http://embed.test")
	fx, err := testutil.SeedArticles(context.Background(), poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	_ = fx

	var articleID string
	if err := poolTest.QueryRow(context.Background(),
		`SELECT id FROM "Article" WHERE slug = 'premier-article'`,
	).Scan(&articleID); err != nil {
		t.Fatalf("article: %v", err)
	}

	paragraph := "<p>L'analyse approfondie des œuvres littéraires françaises révèle une richesse sémantique remarquable à chaque époque historique.</p>"
	longContent := strings.Repeat("<h2>Section thématique</h2>"+strings.Repeat(paragraph, 5), 25)
	if _, err := poolTest.Exec(context.Background(),
		`UPDATE "Article" SET title = $2, content = $3, embedding = NULL WHERE id = $1`,
		articleID, "Grande étude sur la littérature", longContent,
	); err != nil {
		t.Fatalf("update article long: %v", err)
	}

	mock := &mockEmbedder{
		fn: func(_ string, callIdx int) []float32 {
			v := make([]float32, 1024)
			// Chaque chunk active fortement une coordonnée distincte + un fond commun.
			for d := range v {
				v[d] = 0.1
			}
			v[callIdx%512] = 5.0
			return v
		},
	}

	worker := &EmbeddingWorker{
		pool:     poolTest,
		q:        db.New(poolTest),
		embedder: mock,
	}
	payload, _ := json.Marshal(map[string]any{"articleId": articleID})
	if err := worker.HandleArticleEmbedding(context.Background(), asynq.NewTask("embedding.article", payload)); err != nil {
		t.Fatalf("HandleArticleEmbedding: %v", err)
	}

	if len(mock.inputs) < 5 {
		t.Fatalf("attendu plusieurs appels à Embed sur un article long, obtenu %d", len(mock.inputs))
	}
	for i, in := range mock.inputs {
		if !utf8.ValidString(in) || len(in) > chunkMaxBytes {
			t.Fatalf("chunk envoyé %d invalide (utf8=%v, len=%d)", i, utf8.ValidString(in), len(in))
		}
	}

	var embText string
	if err := poolTest.QueryRow(context.Background(),
		`SELECT "embedding"::text FROM "Article" WHERE id = $1`, articleID,
	).Scan(&embText); err != nil {
		t.Fatalf("lecture embedding: %v", err)
	}
	stored, ok := vectorfeed.ParseLit(embText)
	if !ok {
		t.Fatalf("impossible de décoder le vecteur stocké: %q", embText)
	}
	if len(stored) != 512 {
		t.Fatalf("dimension stockée = %d, attendu 512", len(stored))
	}
	var normSq float64
	for _, x := range stored {
		normSq += float64(x) * float64(x)
	}
	norm := math.Sqrt(normSq)
	if math.Abs(norm-1.0) > 1e-4 {
		t.Fatalf("norme L2 = %f, attendu 1.0", norm)
	}
	// Le chunk 0 a reçu un bonus de pondération 1.5x : sa coordonnée dominante (0)
	// doit être supérieure à celle du chunk 1 (coordonnée 1) à longueur comparable.
	if stored[0] <= stored[1] {
		t.Fatalf("bonus chapô 1.5x non reflété: stored[0]=%f <= stored[1]=%f", stored[0], stored[1])
	}
}

func TestEmbedding_HandleArticleEmbedding_UpsertsVector(t *testing.T) {
	requirePool(t)
	t.Setenv(envEmbeddingURL, "http://embed.test")
	fx, err := testutil.SeedArticles(context.Background(), poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	_ = fx

	var articleID string
	if err := poolTest.QueryRow(context.Background(),
		`SELECT id FROM "Article" WHERE slug = 'premier-article'`,
	).Scan(&articleID); err != nil {
		t.Fatalf("article: %v", err)
	}

	worker := &EmbeddingWorker{
		pool:     poolTest,
		q:        db.New(poolTest),
		embedder: &mockEmbedder{vec: vec1024()},
	}
	payload, _ := json.Marshal(map[string]any{"articleId": articleID})
	if err := worker.HandleArticleEmbedding(context.Background(), asynq.NewTask("embedding.article", payload)); err != nil {
		t.Fatalf("HandleArticleEmbedding: %v", err)
	}

	var has bool
	if err := poolTest.QueryRow(context.Background(),
		`SELECT ("embedding" IS NOT NULL) FROM "Article" WHERE id = $1`, articleID,
	).Scan(&has); err != nil {
		t.Fatalf("embedding read: %v", err)
	}
	if !has {
		t.Fatal("embedding non persisté en base")
	}
}

func TestEmbedding_HandlePostEmbedding_UpsertsVector(t *testing.T) {
	requirePool(t)
	t.Setenv(envEmbeddingURL, "http://embed.test")

	// Une pensée racine du seed posts (contenu + tags).
	var postID string
	if err := poolTest.QueryRow(context.Background(),
		`INSERT INTO "Post" (id, content, "authorId", tags, "createdAt", "updatedAt")
		 VALUES ('post-embed-test', 'Le foot, c''est la seule religion qui rassemble. #ligue1',
		         (SELECT id FROM "User" LIMIT 1), ARRAY['foot','ligue1'], now(), now())
		 RETURNING id`,
	).Scan(&postID); err != nil {
		t.Fatalf("seed post: %v", err)
	}

	worker := &EmbeddingWorker{
		pool:     poolTest,
		q:        db.New(poolTest),
		embedder: &mockEmbedder{vec: vec1024()},
	}
	payload, _ := json.Marshal(map[string]any{"postId": postID})
	if err := worker.HandlePostEmbedding(context.Background(), asynq.NewTask("embedding.post", payload)); err != nil {
		t.Fatalf("HandlePostEmbedding: %v", err)
	}

	var has bool
	if err := poolTest.QueryRow(context.Background(),
		`SELECT ("embedding" IS NOT NULL) FROM "Post" WHERE id = $1`, postID,
	).Scan(&has); err != nil {
		t.Fatalf("embedding read: %v", err)
	}
	if !has {
		t.Fatal("embedding post non persisté en base")
	}
}

func TestEmbedding_HandlePostEmbedding_MissingID_Errors(t *testing.T) {
	t.Setenv(envEmbeddingURL, "http://embed.test")
	worker := &EmbeddingWorker{
		pool:     poolTest,
		q:        db.New(poolTest),
		embedder: &mockEmbedder{vec: vec1024()},
	}
	payload, _ := json.Marshal(map[string]any{})
	if err := worker.HandlePostEmbedding(context.Background(), asynq.NewTask("embedding.post", payload)); err == nil {
		t.Fatal("postId manquant devrait être une erreur")
	}
}

func TestEmbedding_HandleArticleEmbedding_WrongDimension_Errors(t *testing.T) {
	requirePool(t)
	t.Setenv(envEmbeddingURL, "http://embed.test")
	fx, err := testutil.SeedArticles(context.Background(), poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}

	var articleID string
	if err := poolTest.QueryRow(context.Background(),
		`SELECT id FROM "Article" WHERE slug = 'premier-article'`,
	).Scan(&articleID); err != nil {
		t.Fatalf("article: %v", err)
	}
	_ = fx

	worker := &EmbeddingWorker{
		pool:     poolTest,
		q:        db.New(poolTest),
		embedder: &mockEmbedder{vec: make([]float32, 128)}, // trop court vs MRL 512
	}
	payload, _ := json.Marshal(map[string]any{"articleId": articleID})
	if err := worker.HandleArticleEmbedding(context.Background(), asynq.NewTask("embedding.article", payload)); err == nil {
		t.Fatal("dimension 128 = nil, attendu erreur (MRL 512 attendu)")
	}
}

// embedServer simule le service d'inférence (API OpenAI-compatible).
func embedServer(t *testing.T, status int, dims int, capture *map[string]any) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Errorf("décodage requête: %v", err)
		}
		if capture != nil {
			*capture = body
		}
		if status != http.StatusOK {
			w.WriteHeader(status)
			return
		}
		emb := make([]float32, dims)
		for i := range emb {
			emb[i] = float32(i) * 0.01
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"data": []map[string]any{{"embedding": emb}},
		})
	}))
}

func TestEmbedding_Client_SendsTaskAndModel(t *testing.T) {
	var got map[string]any
	srv := embedServer(t, http.StatusOK, 512, &got)
	defer srv.Close()

	c := &httpEmbedClient{base: srv.URL, model: "jina-embeddings-v3", task: "retrieval.passage", http: srv.Client()}
	vec, err := c.Embed(context.Background(), "titre")
	if err != nil {
		t.Fatalf("Embed: %v", err)
	}
	if len(vec) != 512 {
		t.Fatalf("len(vec) = %d, attendu 512", len(vec))
	}
	if got["model"] != "jina-embeddings-v3" || got["task"] != "retrieval.passage" || got["input"] != "titre" {
		t.Fatalf("payload = %v", got)
	}
}

func TestEmbedding_Client_OmitsTaskWhenEmpty(t *testing.T) {
	var got map[string]any
	srv := embedServer(t, http.StatusOK, 512, &got)
	defer srv.Close()

	c := &httpEmbedClient{base: srv.URL, model: "m", http: srv.Client()}
	if _, err := c.Embed(context.Background(), "x"); err != nil {
		t.Fatalf("Embed: %v", err)
	}
	if _, present := got["task"]; present {
		t.Fatal("task ne doit pas être envoyé quand vide (llama.cpp)")
	}
}

func TestEmbedding_Client_HTTPError(t *testing.T) {
	srv := embedServer(t, http.StatusBadGateway, 512, nil)
	defer srv.Close()

	c := &httpEmbedClient{base: srv.URL, http: srv.Client()}
	if _, err := c.Embed(context.Background(), "x"); err == nil {
		t.Fatal("Embed doit échouer sur statut non-200")
	}
}

func TestEmbedding_Client_EmptyResponse(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"data":[]}`))
	}))
	defer srv.Close()

	c := &httpEmbedClient{base: srv.URL, http: srv.Client()}
	if _, err := c.Embed(context.Background(), "x"); err == nil {
		t.Fatal("Embed doit échouer sur réponse vide")
	}
}

func TestNewEmbeddingWorker_Defaults(t *testing.T) {
	t.Setenv(envEmbeddingURL, "http://infra:8081")
	t.Setenv(envEmbeddingModel, "jina-embeddings-v3")
	t.Setenv(envEmbeddingTask, "retrieval.passage")

	w := NewEmbeddingWorker(nil) // pool nil : construction uniquement
	if w == nil {
		t.Fatal("NewEmbeddingWorker = nil")
	}
	ec, ok := w.embedder.(*httpEmbedClient)
	if !ok {
		t.Fatalf("embedder de type %T, attendu *httpEmbedClient", w.embedder)
	}
	if ec.base != "http://infra:8081" || ec.model != "jina-embeddings-v3" || ec.task != "retrieval.passage" {
		t.Fatalf("client = %+v", ec)
	}
}

func TestEmbeddingWorker_EmbeddingDims(t *testing.T) {
	w := &EmbeddingWorker{}
	t.Setenv(envEmbeddingDims, "")
	if got := w.embeddingDims(); got != 512 {
		t.Fatalf("défaut = %d, attendu 512", got)
	}
	t.Setenv(envEmbeddingDims, "1024")
	if got := w.embeddingDims(); got != 1024 {
		t.Fatalf("env = %d, attendu 1024", got)
	}
	t.Setenv(envEmbeddingDims, "16")
	if got := w.embeddingDims(); got != 512 {
		t.Fatalf("16 → %d, attendu 512 (borne)", got)
	}
	t.Setenv(envEmbeddingDims, "abc")
	if got := w.embeddingDims(); got != 512 {
		t.Fatalf("abc → %d, attendu 512 (non numérique)", got)
	}
}

func TestEmbedding_HandleArticleEmbedding_NoEnv_Skips(t *testing.T) {
	requirePool(t)
	t.Setenv(envEmbeddingURL, "")
	fx, err := testutil.SeedArticles(context.Background(), poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	var articleID string
	if err := poolTest.QueryRow(context.Background(),
		`SELECT id FROM "Article" WHERE slug = 'premier-article'`,
	).Scan(&articleID); err != nil {
		t.Fatalf("article: %v", err)
	}
	_ = fx

	worker := &EmbeddingWorker{pool: poolTest, q: db.New(poolTest)}
	payload, _ := json.Marshal(map[string]any{"articleId": articleID})
	if err := worker.HandleArticleEmbedding(context.Background(), asynq.NewTask("embedding.article", payload)); err != nil {
		t.Fatalf("sans EMBEDDING_URL: %v (attendu skip nil)", err)
	}
}

// TestEmbedding_HandleUserEmbedding_UpsertsVector couvre le chemin nominal :
// user seedé avec une pensée publiée (contenu — jamais la bio), URL
// d'embedding active, puis vérifie que l'embedding du user est bien persisté
// sur User.embedding (recommandations « créateurs similaires »).
func TestEmbedding_HandleUserEmbedding_UpsertsVector(t *testing.T) {
	requirePool(t)
	t.Setenv(envEmbeddingURL, "http://embed.test")

	userID := "11111111-1111-1111-1111-111111111111"
	if _, err := poolTest.Exec(context.Background(),
		`INSERT INTO "User" (id, email, username, name, role, "createdAt", "updatedAt")
		 VALUES ($1, 'embed@test.dev', 'embeduser', 'Embed', 'creator', now(), now())`,
		userID,
	); err != nil {
		t.Fatalf("user: %v", err)
	}
	if _, err := poolTest.Exec(context.Background(),
		`INSERT INTO "Post" (id, content, "authorId", tags, "createdAt", "updatedAt")
		 VALUES ('post-embed-user-001', 'Derby ce soir, le virage va chanter !', $1,
		         ARRAY['foot','derby'], now(), now())`,
		userID,
	); err != nil {
		t.Fatalf("post: %v", err)
	}

	worker := &EmbeddingWorker{
		pool:     poolTest,
		q:        db.New(poolTest),
		embedder: &mockEmbedder{vec: vec1024()},
	}
	payload, _ := json.Marshal(map[string]any{"userId": userID})
	if err := worker.HandleUserEmbedding(context.Background(), asynq.NewTask("embedding.user", payload)); err != nil {
		t.Fatalf("HandleUserEmbedding: %v", err)
	}

	var has bool
	if err := poolTest.QueryRow(context.Background(),
		`SELECT ("embedding" IS NOT NULL) FROM "User" WHERE id = $1`, userID,
	).Scan(&has); err != nil {
		t.Fatalf("embedding read: %v", err)
	}
	if !has {
		t.Fatal("embedding user non persisté en base")
	}
}

// TestEmbedding_HandleUserEmbedding_WrongDimension_Errors couvre la branche
// erreur où l'inférence renvoie une dimension inférieure au MRL attendu.
func TestEmbedding_HandleUserEmbedding_WrongDimension_Errors(t *testing.T) {
	requirePool(t)
	t.Setenv(envEmbeddingURL, "http://embed.test")

	dimUserID := "22222222-2222-2222-2222-222222222222"
	if _, err := poolTest.Exec(context.Background(),
		`INSERT INTO "User" (id, email, username, name, role, "createdAt", "updatedAt")
		 VALUES ($1, 'dim@test.dev', 'dimuser', 'Dim', 'creator', now(), now())`,
		dimUserID,
	); err != nil {
		t.Fatalf("user: %v", err)
	}
	if _, err := poolTest.Exec(context.Background(),
		`INSERT INTO "Post" (id, content, "authorId", tags, "createdAt", "updatedAt")
		 VALUES ('post-embed-user-002', 'Contenu de test pour la dimension.', $1,
		         ARRAY['tech'], now(), now())`,
		dimUserID,
	); err != nil {
		t.Fatalf("post: %v", err)
	}

	worker := &EmbeddingWorker{
		pool:     poolTest,
		q:        db.New(poolTest),
		embedder: &mockEmbedder{vec: make([]float32, 128)}, // trop court vs MRL 512
	}
	payload, _ := json.Marshal(map[string]any{"userId": dimUserID})
	if err := worker.HandleUserEmbedding(context.Background(), asynq.NewTask("embedding.user", payload)); err == nil {
		t.Fatal("dimension 128 = nil, attendu erreur (MRL 512 attendu)")
	}
}

// TestEmbedding_HandleUserEmbedding_NoContent_ColdStart couvre la branche où
// l'utilisateur n'a aucun contenu publié : pas de vecteur (cold start, le
// feed le sert par fraîcheur/engagement) et aucune erreur — surtout pas
// d'embedding calculé depuis la bio.
func TestEmbedding_HandleUserEmbedding_NoContent_ColdStart(t *testing.T) {
	requirePool(t)
	t.Setenv(envEmbeddingURL, "http://embed.test")

	coldUserID := "33333333-3333-3333-3333-333333333333"
	if _, err := poolTest.Exec(context.Background(),
		`INSERT INTO "User" (id, email, username, name, role, "createdAt", "updatedAt")
		 VALUES ($1, 'cold@test.dev', 'colduser', 'Cold', 'user', now(), now())`,
		coldUserID,
	); err != nil {
		t.Fatalf("user: %v", err)
	}

	worker := &EmbeddingWorker{
		pool:     poolTest,
		q:        db.New(poolTest),
		embedder: &mockEmbedder{vec: vec1024()},
	}
	payload, _ := json.Marshal(map[string]any{"userId": coldUserID})
	if err := worker.HandleUserEmbedding(context.Background(), asynq.NewTask("embedding.user", payload)); err != nil {
		t.Fatalf("cold start doit être un no-op, pas %v", err)
	}

	var has bool
	if err := poolTest.QueryRow(context.Background(),
		`SELECT ("embedding" IS NOT NULL) FROM "User" WHERE id = $1`, coldUserID,
	).Scan(&has); err != nil {
		t.Fatalf("embedding read: %v", err)
	}
	if has {
		t.Fatal("user sans contenu ne doit PAS recevoir de vecteur (pas de bio)")
	}
}
