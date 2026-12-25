package tracking

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/vectorfeed"
	"github.com/redis/go-redis/v9"
)

const discoverCacheInvalidateTimeout = 200 * time.Millisecond

type Service struct {
	pool                     *pgxpool.Pool
	discoverCacheInvalidator func(ctx context.Context, userID string)
	// showLessPersist est surchargeable en test unitaire sans Postgres.
	showLessPersist func(ctx context.Context, userID, articleID, thoughtID string) (string, bool, error)
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

// SetDiscoverCacheInvalidator branche un rappel appelé après un « Voir moins »
// réussi pour invalider le cache de découverte utilisateur.
func (s *Service) SetDiscoverCacheInvalidator(fn func(ctx context.Context, userID string)) *Service {
	s.discoverCacheInvalidator = fn
	return s
}

// SetRedisCache branche un client Redis optionnel pour invalider la clé
// `discover:v1:user:<userID>` après un « Voir moins » (best-effort, timeout 200 ms).
func (s *Service) SetRedisCache(rc *redis.Client) *Service {
	if rc == nil {
		s.discoverCacheInvalidator = nil
		return s
	}
	s.discoverCacheInvalidator = func(ctx context.Context, userID string) {
		if userID == "" {
			return
		}
		delCtx, cancel := context.WithTimeout(ctx, discoverCacheInvalidateTimeout)
		defer cancel()
		_ = rc.Del(delCtx, discoverCacheKey(userID)).Err()
	}
	return s
}

func discoverCacheKey(userID string) string {
	return "discover:v1:user:" + userID
}

func (s *Service) invalidateDiscoverCache(ctx context.Context, userID string) {
	if s.discoverCacheInvalidator == nil || userID == "" {
		return
	}
	s.discoverCacheInvalidator(ctx, userID)
}

func toUUID(id string) pgtype.UUID {
	u := pgtype.UUID{}
	_ = u.Scan(id)
	return u
}

// TrackReadingSession mirrors apps/core/src/app/api/analytics/reading-session/route.ts
// Updates article completionRate (EMA 0.9/0.1), inserts ReadingSession, purges 90j, and triggers vector EMA.
func (s *Service) TrackReadingSession(ctx context.Context, userID, articleID, source, status string, scrollDepth int, dwellSeconds int, readingTimeMinutes int, hostname, referrerUsername *string) (float64, error) {
	return s.TrackReadingSessionWithAnon(ctx, userID, "", articleID, source, status, scrollDepth, dwellSeconds, readingTimeMinutes, hostname, referrerUsername)
}

// TrackReadingSessionWithAnon enregistre la ReadingSession pour les lecteurs
// connectés (userID) comme anonymes (anonHash journalier non-identifiant).
// La rétention de 90 jours (stats Studio 30d/90d) est purgée par le worker,
// pas ici : aucun DELETE sur le chemin chaud.
func (s *Service) TrackReadingSessionWithAnon(ctx context.Context, userID, anonHash, articleID, source, status string, scrollDepth int, dwellSeconds int, readingTimeMinutes int, hostname, referrerUsername *string) (float64, error) {
	if articleID == "" {
		return 0, nil
	}
	// Validate enums (same as Next.js)
	validStatuses := map[string]bool{"BOUNCE": true, "SKIM": true, "READ_PARTIAL": true, "READ_COMPLETE": true}
	if !validStatuses[status] {
		status = "READ_PARTIAL"
	}
	validSources := map[string]bool{"feed": true, "subdomain": true, "public_profile": true, "direct": true}
	if !validSources[source] {
		source = "direct"
	}
	if hostname != nil && len(*hostname) > 200 {
		v := (*hostname)[:200]
		hostname = &v
	}
	if referrerUsername != nil && len(*referrerUsername) > 100 {
		v := (*referrerUsername)[:100]
		referrerUsername = &v
	}
	if scrollDepth < 0 {
		scrollDepth = 0
	}
	if scrollDepth > 100 {
		scrollDepth = 100
	}
	if dwellSeconds < 0 {
		dwellSeconds = 0
	}
	if readingTimeMinutes < 1 {
		readingTimeMinutes = 5
	}

	// Compute sessionRate
	sessionRate := 0.5
	switch status {
	case "READ_COMPLETE":
		sessionRate = 1.0
	case "SKIM":
		sessionRate = 0.2
	case "READ_PARTIAL":
		v := float64(scrollDepth) / 100
		if v > 0.8 {
			v = 0.8
		}
		sessionRate = v
	case "BOUNCE":
		sessionRate = 0.05
	}
	// Mise à jour atomique de l'EMA (0.9/0.1) : un SELECT suivi d'un UPDATE
	// perdait des mises à jour quand deux lectures du même article arrivaient
	// en parallèle (article chaud). L'arrondi à 2 décimales est fait en SQL.
	var updated float64
	if err := s.pool.QueryRow(ctx, `
		UPDATE "Article"
		SET "completionRate" = ROUND(("completionRate" * 0.9 + $2 * 0.1)::numeric, 2)::float8,
		    "updatedAt" = now()
		WHERE id = $1
		RETURNING "completionRate"`, articleID, sessionRate).Scan(&updated); err != nil {
		return 0, err
	}

	// Enregistre la ReadingSession pour les lecteurs connectés ET anonymes (avec anonHash)
	if userID != "" {
		_, _ = s.pool.Exec(ctx, `
			INSERT INTO "ReadingSession" (id, "articleId", "userId", "anonHash", source, status, "scrollDepth", "dwellSeconds", "readingTimeMinutes", hostname, "referrerUsername", "createdAt")
			VALUES (gen_random_uuid()::text, $1, $2, NULL, $3, $4, $5, $6, $7, $8, $9, now())
		`, articleID, toUUID(userID), source, status, scrollDepth, dwellSeconds, readingTimeMinutes, hostname, referrerUsername)
		// Rétention : aucune suppression ici. La purge des sessions > 90 jours
		// est assurée par le worker (workers.RunReadingSessionRetention), hors
		// du chemin chaud de lecture.
		// Trace durable de lecture : ReadingSession est purgée à 90 jours,
		// donc User.lastSeenAt conserve le signal pour la politique des
		// abonnés inactifs (180 jours). Écriture bornée (5 min) et best-effort.
		_, _ = s.pool.Exec(ctx, `UPDATE "User" SET "lastSeenAt" = now()
			WHERE id = $1
			  AND ("lastSeenAt" IS NULL OR "lastSeenAt" < now() - interval '5 minutes')`, toUUID(userID))
		// Vector EMA: trigger async (fire-and-forget)
		_ = s.updateUserVector(ctx, userID, articleID, status)
	} else {
		_, _ = s.pool.Exec(ctx, `
			INSERT INTO "ReadingSession" (id, "articleId", "userId", "anonHash", source, status, "scrollDepth", "dwellSeconds", "readingTimeMinutes", hostname, "referrerUsername", "createdAt")
			VALUES (gen_random_uuid()::text, $1, NULL, $2, $3, $4, $5, $6, $7, $8, $9, now())
		`, articleID, pgTextPtr(anonHash), source, status, scrollDepth, dwellSeconds, readingTimeMinutes, hostname, referrerUsername)
	}

	return updated, nil
}

func (s *Service) updateUserVector(ctx context.Context, userID, articleID, status string) error {
	// Fetch article embedding
	var embeddingText pgtype.Text
	err := s.pool.QueryRow(ctx, `SELECT COALESCE("embedding"::text, '') FROM "Article" WHERE id=$1`, articleID).Scan(&embeddingText)
	if err != nil || !embeddingText.Valid || embeddingText.String == "" {
		return err
	}
	// EMA normalisée (package partagé vectorfeed) : lecture complétée déplace
	// plus le profil qu'une lecture partielle. Fire-and-forget best-effort.
	vec, ok := vectorfeed.ParseLit(embeddingText.String)
	if !ok {
		return nil
	}
	// Calibrage par statut (dwell time gating, comme TikTok/Netflix) :
	//   READ_COMPLETE  → fort positif (complétion)
	//   READ_PARTIAL   → positif faible
	//   SKIM           → clic passif (à peine positif)
	//   BOUNCE         → négatif implicite (l'utilisateur a quitté tout de suite)
	switch status {
	case "READ_COMPLETE":
		return vectorfeed.ApplyInteraction(ctx, s.pool, userID, vec, vectorfeed.InteractionReadComplete)
	case "SKIM":
		return vectorfeed.ApplyInteraction(ctx, s.pool, userID, vec, vectorfeed.InteractionClick)
	case "BOUNCE":
		return vectorfeed.ApplyNegative(ctx, s.pool, userID, vec, 0.06)
	default:
		return vectorfeed.ApplyInteraction(ctx, s.pool, userID, vec, vectorfeed.InteractionReadPartial)
	}
}

// TrackFeedImpression enregistre un batch d'impressions (IntersectionObserver) + purge 30j.
func (s *Service) TrackFeedImpression(ctx context.Context, userID string, items []FeedImpressionItem) (int, error) {
	if len(items) == 0 {
		return 0, nil
	}
	// Filter valid
	valid := make([]FeedImpressionItem, 0, len(items))
	for _, it := range items {
		if (it.ItemType == "ARTICLE" || it.ItemType == "THOUGHT") && it.ItemID != "" {
			if it.Position < 0 {
				it.Position = 0
			}
			if it.Position > 500 {
				it.Position = 500
			}
			valid = append(valid, it)
		}
	}
	if len(valid) == 0 {
		return 0, nil
	}
	// Insertion une par une : la première erreur remonte (le handler répond
	// success:false et journalise) au lieu d'annoncer des lignes jamais écrites.
	inserted := 0
	for _, it := range valid {
		var uid pgtype.UUID
		if userID != "" {
			uid = toUUID(userID)
		}
		if _, err := s.pool.Exec(ctx, `
			INSERT INTO "FeedImpression" (id, "userId", "itemType", "itemId", position, "isDiscovery", "createdAt")
			VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, now())
		`, uid, it.ItemType, it.ItemID, it.Position, it.IsDiscovery); err != nil {
			return inserted, fmt.Errorf("insert feed impression: %w", err)
		}
		inserted++
	}
	// Purge 30j 5% du temps (best-effort)
	if len(valid) > 0 && time.Now().UnixNano()%20 == 0 {
		cutoff := time.Now().Add(-30 * 24 * time.Hour)
		_, _ = s.pool.Exec(ctx, `DELETE FROM "FeedImpression" WHERE "createdAt" < $1`, cutoff)
	}
	return inserted, nil
}

type FeedImpressionItem struct {
	ItemType    string `json:"itemType"`
	ItemID      string `json:"itemId"`
	Position    int    `json:"position"`
	IsDiscovery bool   `json:"isDiscovery"`
}

// TrackShowLess enregistre un ContentFeedback SHOW_LESS + éloignement vectoriel,
// puis invalide le cache Discover utilisateur.
func (s *Service) TrackShowLess(ctx context.Context, userID, articleID, thoughtID string) (string, bool, error) {
	if articleID == "" && thoughtID == "" {
		return "", false, nil
	}
	if userID == "" {
		return "", false, nil
	}
	persist := s.persistShowLess
	if s.showLessPersist != nil {
		persist = s.showLessPersist
	}
	feedbackID, vectorAdjusted, err := persist(ctx, userID, articleID, thoughtID)
	if err != nil {
		return "", false, err
	}
	s.invalidateDiscoverCache(ctx, userID)
	return feedbackID, vectorAdjusted, nil
}

func (s *Service) persistShowLess(ctx context.Context, userID, articleID, thoughtID string) (string, bool, error) {
	// Upsert ContentFeedback — idempotent même quand articleId/thoughtId est NULL.
	// NB: ON CONFLICT sur (userId, articleId, thoughtId, type) ne déduplique PAS en
	// Postgres dès qu'une des colonnes est NULL (les NULL sont distincts). On passe
	// donc par un INSERT ... WHERE NOT EXISTS avec COALESCE pour garantir qu'un
	// « Voir moins » répété ne crée pas de doublon.
	var feedbackID string
	err := s.pool.QueryRow(ctx, `
		INSERT INTO "ContentFeedback" (id, "userId", "articleId", "thoughtId", type, "createdAt")
		SELECT gen_random_uuid()::text, $1, $2, $3, 'SHOW_LESS', now()
		WHERE NOT EXISTS (
			SELECT 1 FROM "ContentFeedback"
			WHERE "userId" = $1
			  AND COALESCE("articleId",'') = COALESCE($2,'')
			  AND COALESCE("thoughtId",'') = COALESCE($3,'')
			  AND type = 'SHOW_LESS'
		)
		RETURNING id
	`, toUUID(userID), pgTextPtr(articleID), pgTextPtr(thoughtID)).Scan(&feedbackID)
	if err == pgx.ErrNoRows {
		// Déjà signalé « Voir moins » → récupérer l'id existant.
		err = s.pool.QueryRow(ctx, `SELECT id FROM "ContentFeedback" WHERE "userId"=$1 AND COALESCE("articleId",'')=COALESCE($2,'') AND COALESCE("thoughtId",'')=COALESCE($3,'') AND type='SHOW_LESS'`, toUUID(userID), pgTextPtr(articleID), pgTextPtr(thoughtID)).Scan(&feedbackID)
	}
	if err != nil {
		return "", false, err
	}
	// Vector feedback
	vectorAdjusted := false
	table := "Article"
	targetID := articleID
	if thoughtID != "" {
		table = "Post"
		targetID = thoughtID
	}
	var embeddingText pgtype.Text
	_ = s.pool.QueryRow(ctx, `SELECT COALESCE("embedding"::text, '') FROM "`+table+`" WHERE id=$1`, targetID).Scan(&embeddingText)
	if embeddingText.Valid && embeddingText.String != "" {
		// Éloignement vectoriel normalisé (package partagé vectorfeed) :
		// « Voir moins » est un négatif explicite → éloignement fort (0.15).
		if vec, ok := vectorfeed.ParseLit(embeddingText.String); ok {
			if err := vectorfeed.ApplyNegative(ctx, s.pool, userID, vec, 0.15); err == nil {
				vectorAdjusted = true
			}
		}
	}
	return feedbackID, vectorAdjusted, nil
}

// TrackShowMore enregistre un ContentFeedback SHOW_MORE + rapprochement vectoriel
// positif : « montre-moi plus de contenu comme ça » pousse le profil vers l'item
// (EMA normalisé via vectorfeed, fire-and-forget best-effort).
func (s *Service) TrackShowMore(ctx context.Context, userID, articleID, thoughtID string) (string, bool, error) {
	if articleID == "" && thoughtID == "" {
		return "", false, nil
	}
	if userID == "" {
		return "", false, nil
	}
	// Upsert idempotent (même patte anti-doublon que TrackShowLess).
	var feedbackID string
	err := s.pool.QueryRow(ctx, `
		INSERT INTO "ContentFeedback" (id, "userId", "articleId", "thoughtId", type, "createdAt")
		SELECT gen_random_uuid()::text, $1, $2, $3, 'SHOW_MORE', now()
		WHERE NOT EXISTS (
			SELECT 1 FROM "ContentFeedback"
			WHERE "userId" = $1
			  AND COALESCE("articleId",'') = COALESCE($2,'')
			  AND COALESCE("thoughtId",'') = COALESCE($3,'')
			  AND type = 'SHOW_MORE'
		)
		RETURNING id
	`, toUUID(userID), pgTextPtr(articleID), pgTextPtr(thoughtID)).Scan(&feedbackID)
	if err == pgx.ErrNoRows {
		// Déjà signalé « Voir plus » → récupérer l'id existant (idempotent).
		err = s.pool.QueryRow(ctx, `SELECT id FROM "ContentFeedback" WHERE "userId"=$1 AND COALESCE("articleId",'')=COALESCE($2,'') AND COALESCE("thoughtId",'')=COALESCE($3,'') AND type='SHOW_MORE'`, toUUID(userID), pgTextPtr(articleID), pgTextPtr(thoughtID)).Scan(&feedbackID)
	}
	if err != nil {
		return "", false, err
	}
	// Rapprochement vectoriel positif.
	vectorAdjusted := false
	table := "Article"
	targetID := articleID
	if thoughtID != "" {
		table = "Post"
		targetID = thoughtID
	}
	var embeddingText pgtype.Text
	_ = s.pool.QueryRow(ctx, `SELECT COALESCE("embedding"::text, '') FROM "`+table+`" WHERE id=$1`, targetID).Scan(&embeddingText)
	if embeddingText.Valid && embeddingText.String != "" {
		if vec, ok := vectorfeed.ParseLit(embeddingText.String); ok {
			if err := vectorfeed.ApplyInteraction(ctx, s.pool, userID, vec, vectorfeed.InteractionShowMore); err == nil {
				vectorAdjusted = true
			}
		}
	}
	return feedbackID, vectorAdjusted, nil
}

func pgTextPtr(s string) pgtype.Text {
	if s == "" {
		return pgtype.Text{Valid: false}
	}
	return pgtype.Text{String: s, Valid: true}
}

// ReadingHistoryItem is one deduplicated reading session with its article.
type ReadingHistoryItem struct {
	ID           string                `json:"id"`
	Source       string                `json:"source"`
	Status       string                `json:"status"`
	ScrollDepth  int32                 `json:"scrollDepth"`
	DwellSeconds int32                 `json:"dwellSeconds"`
	CreatedAt    pgtype.Timestamp      `json:"createdAt"`
	Article      ReadingHistoryArticle `json:"article"`
}

type ReadingHistoryArticle struct {
	ID          string                   `json:"id"`
	Title       string                   `json:"title"`
	Slug        string                   `json:"slug"`
	ImageURL    pgtype.Text              `json:"imageUrl"`
	ReadingTime int32                    `json:"readingTime"`
	CreatedAt   pgtype.Timestamp         `json:"createdAt"`
	Publisher   *ReadingHistoryPublisher `json:"publisher"`
}

type ReadingHistoryPublisher struct {
	ID        string      `json:"id"`
	Name      string      `json:"name"`
	Slug      string      `json:"slug"`
	Subdomain pgtype.Text `json:"subdomain"`
}

// ReadingHistory mirrors the Prisma query of apps/core/src/app/(reader)/history/page.tsx:
// sessions des N derniers jours, dédupliquées par article (la plus récente), triées par date.
func (s *Service) ReadingHistory(ctx context.Context, userID string, days int) ([]ReadingHistoryItem, error) {
	if days < 1 {
		days = 14
	}
	// Plafond aligné sur le contrat du handler (1..365) : ramener 90 jours à 30
	// en silence tronquait l'historique demandé. LIMIT 100 borne toujours les
	// lignes renvoyées.
	if days > 365 {
		days = 365
	}
	since := time.Now().AddDate(0, 0, -days)
	rows, err := s.pool.Query(ctx, `
		SELECT t.id, t.source, t.status, t."scrollDepth", t."dwellSeconds", t."createdAt",
		       a.id, a.title, a.slug, a."imageUrl", a."readingTime", a."createdAt",
		       p.id, p.name, p.slug, p.subdomain
		FROM (
			SELECT DISTINCT ON (rs."articleId") rs.id, rs.source, rs.status, rs."scrollDepth", rs."dwellSeconds", rs."createdAt", rs."seq", rs."articleId"
			FROM "ReadingSession" rs
			WHERE rs."userId" = $1 AND rs."createdAt" >= $2
			ORDER BY rs."articleId", rs."seq" DESC
		) t
		JOIN "Article" a ON a.id = t."articleId"
		LEFT JOIN "Publisher" p ON p.id = a."publisherId"
		ORDER BY t."seq" DESC
		LIMIT 100
	`, toUUID(userID), since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []ReadingHistoryItem{}
	for rows.Next() {
		var it ReadingHistoryItem
		var pubID, pubName, pubSlug pgtype.Text
		var pubSubdomain pgtype.Text
		if err := rows.Scan(
			&it.ID, &it.Source, &it.Status, &it.ScrollDepth, &it.DwellSeconds, &it.CreatedAt,
			&it.Article.ID, &it.Article.Title, &it.Article.Slug, &it.Article.ImageURL, &it.Article.ReadingTime, &it.Article.CreatedAt,
			&pubID, &pubName, &pubSlug, &pubSubdomain,
		); err != nil {
			return nil, err
		}
		if pubName.Valid {
			it.Article.Publisher = &ReadingHistoryPublisher{ID: pubID.String, Name: pubName.String, Slug: pubSlug.String, Subdomain: pubSubdomain}
		}
		items = append(items, it)
	}
	return items, rows.Err()
}
