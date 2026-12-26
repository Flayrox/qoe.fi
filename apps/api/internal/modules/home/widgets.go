package home

// Widgets de la home lecteur — GET /v1/home/onboarding, /v1/home/suggested-creators
// et /v1/home/semantic-trends. Port Go des 3 appels Prisma restants de
// home/page.tsx (packages/db/feed.ts + packages/db/onboarding.ts).

import (
	"context"
	"errors"
	"log"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/qoefi/api/internal/abuse"
	"github.com/qoefi/api/internal/modules/newsletters"
	"github.com/qoefi/api/internal/queue"
)

// ── Onboarding data ──────────────────────────────────────────────────────────

type OnboardingCreator struct {
	ID          string  `json:"id"`
	Name        *string `json:"name"`
	Slug        *string `json:"slug"`
	Subdomain   *string `json:"subdomain"`
	LogoURL     *string `json:"logoUrl"`
	HeroText    *string `json:"heroText"`
	IsCertified bool    `json:"isCertified"`
}

type OnboardingData struct {
	Categories        []OnboardingCategory `json:"categories"`
	SuggestedCreators []OnboardingCreator  `json:"suggestedCreators"`
}

// GetOnboardingData renvoie les catégories statiques + créateurs certifiés
// (fallback : n'importe quel créateur, comme le Prisma).
func (s *Service) GetOnboardingData(ctx context.Context) (OnboardingData, error) {
	out := OnboardingData{Categories: richDefaultTopics}
	creators, err := s.onboardingCreators(ctx, true)
	if err != nil {
		return OnboardingData{}, err
	}
	if len(creators) == 0 {
		// Fallback : n'importe quel créateur (aucun certifié en base).
		creators, err = s.onboardingCreators(ctx, false)
		if err != nil {
			return OnboardingData{}, err
		}
	}
	if creators == nil {
		creators = []OnboardingCreator{}
	}
	out.SuggestedCreators = creators
	return out, nil
}

// onboardingCreators charge les créateurs du widget d'onboarding. Toute erreur
// (requête, Scan, itération) remonte : avant, une panne rendait un 200 avec une
// liste vide, indistinguable d'un onboarding sans créateur.
func (s *Service) onboardingCreators(ctx context.Context, certifiedOnly bool) ([]OnboardingCreator, error) {
	doc := `
		SELECT p.id::text, u.name, p.slug, p.subdomain, p."logoUrl", p."heroText", p."isCertified"
		FROM "Publisher" p
		JOIN "User" u ON u."publisherId" = p.id
		WHERE p.type = 'PERSONAL' AND u.role = 'creator'`
	if certifiedOnly {
		doc += ` AND p."isCertified" = true`
	}
	doc += ` ORDER BY p."isCertified" DESC, p.id ASC LIMIT 8`

	rows, err := s.pool.Query(ctx, doc)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	creators := make([]OnboardingCreator, 0, 8)
	for rows.Next() {
		var c OnboardingCreator
		var name, slug, subdomain, logoURL, heroText pgtype.Text
		var certified bool
		if err := rows.Scan(&c.ID, &name, &slug, &subdomain, &logoURL, &heroText, &certified); err != nil {
			return nil, err
		}
		c.Name = textPtr(name)
		c.Slug = textPtr(slug)
		c.Subdomain = textPtr(subdomain)
		c.LogoURL = textPtr(logoURL)
		c.HeroText = textPtr(heroText)
		c.IsCertified = certified
		creators = append(creators, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return creators, nil
}

// ── Créateurs suggérés par similarité vectorielle ────────────────────────────

type SuggestedCreator struct {
	ID                 string  `json:"id"`
	Name               string  `json:"name"`
	Username           string  `json:"username"`
	Subdomain          *string `json:"subdomain"`
	CustomDomain       *string `json:"customDomain"`
	LogoURL            *string `json:"logoUrl"`
	HeroText           *string `json:"heroText"`
	IsCertified        bool    `json:"isCertified"`
	AffinityScore      int     `json:"affinityScore"`
	RecentArticleTitle *string `json:"recentArticleTitle"`
	SubscribersCount   int     `json:"subscribersCount"`
}

// GetSuggestedCreators renvoie les créateurs recommandés : similarité
// vectorielle si l'utilisateur a un embedding, sinon cold-start (recommandations
// plateforme + popularité). Port Go de getSuggestedCreatorsByVector.
func (s *Service) GetSuggestedCreators(ctx context.Context, userID string, limit int) ([]SuggestedCreator, error) {
	limit = clampHomeLimit(limit, 4, maxSuggestedCreators)
	// `excluded` contient des **ids de publication** : les créateurs déjà
	// suivis + la publication du lecteur. Avant, on y ajoutait l'id
	// UTILISATEUR et la requête comparait ces ids à `u.id` : les créateurs
	// déjà suivis continuaient donc d'être suggérés.
	excluded := []string{}
	var userVector *string

	if userID != "" {
		var emb pgtype.Text
		err := s.pool.QueryRow(ctx,
			`SELECT COALESCE("embedding"::text, '') FROM "User" WHERE id = $1`, toUUID(userID)).Scan(&emb)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
		if emb.Valid && emb.String != "" {
			userVector = &emb.String
		}
		rows, err := s.pool.Query(ctx, `SELECT "publisherId"::text FROM "Follows" WHERE "readerId" = $1`, toUUID(userID))
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var pid string
			if err := rows.Scan(&pid); err != nil {
				rows.Close()
				return nil, err
			}
			excluded = append(excluded, pid)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return nil, err
		}
		rows.Close()
		var ownPublisher string
		err = s.pool.QueryRow(ctx,
			`SELECT COALESCE("publisherId"::text, '') FROM "User" WHERE id = $1`, toUUID(userID)).Scan(&ownPublisher)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
		if ownPublisher != "" {
			excluded = append(excluded, ownPublisher)
		}
	}

	var q string
	var args []any
	if userVector != nil {
		q = `
		WITH AuthorStats AS (
			SELECT
				u.id::text, u.name, u.username, u."logoUrl", p."heroText", u."isCertified",
				p.subdomain, p."customDomain",
				COALESCE((1 - (COALESCE(u."embedding", a."embedding") <=> $1::vector))::float8, 0.5) AS sim_score,
				a.title AS recent_title,
				COUNT(DISTINCT s.id)::int AS subs_count
			FROM "User" u
			LEFT JOIN "LatestArticlePerAuthor" a ON a."authorId" = u.id
			LEFT JOIN "Publisher" p ON p.id = a."publisherId"
			LEFT JOIN "Subscriber" s ON s."publisherId" = p.id AND s."isActive" = true
			WHERE u."isShadowbanned" = false AND u."isSuspended" = false
		`
		if len(excluded) > 0 {
			q += ` AND u."publisherId"::text NOT IN (SELECT unnest($2::text[]))`
			args = append(args, userVector, excluded)
		} else {
			args = append(args, userVector)
		}
		if len(excluded) > 0 {
			q += `
			GROUP BY u.id, u.name, u.username, u."logoUrl", p."heroText", u."isCertified", p.subdomain, p."customDomain", u."embedding", a.id, a."embedding", a.title
		)
		SELECT id, name, username, "logoUrl", "heroText", "isCertified", subdomain, "customDomain", sim_score, recent_title, subs_count
		FROM AuthorStats
		ORDER BY (0.70 * sim_score + 0.20 * LEAST(1.0, subs_count / 50.0) + 0.10 * (CASE WHEN "isCertified" THEN 1.0 ELSE 0.0 END)) DESC, id ASC
		LIMIT $3`
			args = append(args, limit)
		} else {
			q += `
			GROUP BY u.id, u.name, u.username, u."logoUrl", p."heroText", u."isCertified", p.subdomain, p."customDomain", u."embedding", a.id, a."embedding", a.title
		)
		SELECT id, name, username, "logoUrl", "heroText", "isCertified", subdomain, "customDomain", sim_score, recent_title, subs_count
		FROM AuthorStats
		ORDER BY (0.70 * sim_score + 0.20 * LEAST(1.0, subs_count / 50.0) + 0.10 * (CASE WHEN "isCertified" THEN 1.0 ELSE 0.0 END)) DESC, id ASC
		LIMIT $2`
			args = append(args, limit)
		}
	} else {
		// Cold-start : sélections plateforme (Recommendation) en tête, puis
		// popularité (abonnés * 2 + certification * 5).
		pickIDs := s.platformPickUserIDs(ctx)
		q = `
		WITH AuthorStats AS (
			SELECT
				u.id::text, u.name, u.username, u."logoUrl", p."heroText", u."isCertified",
				p.subdomain, p."customDomain",
				0.0::float8 AS sim_score,
				a.title AS recent_title,
				COUNT(DISTINCT s.id)::int AS subs_count
			FROM "User" u
			LEFT JOIN "LatestArticlePerAuthor" a ON a."authorId" = u.id
			LEFT JOIN "Publisher" p ON p.id = a."publisherId"
			LEFT JOIN "Subscriber" s ON s."publisherId" = p.id AND s."isActive" = true
			WHERE u."isShadowbanned" = false AND u."isSuspended" = false
			  AND u."publisherId"::text NOT IN (SELECT unnest($1::text[]))
			GROUP BY u.id, u.name, u.username, u."logoUrl", p."heroText", u."isCertified", p.subdomain, p."customDomain", a.id, a.title
		)
		SELECT id, name, username, "logoUrl", "heroText", "isCertified", subdomain, "customDomain", sim_score, recent_title, subs_count
		FROM AuthorStats
		ORDER BY (CASE WHEN id::text = ANY($2::text[]) THEN 1 ELSE 0 END) DESC,
		         (subs_count * 2 + (CASE WHEN "isCertified" THEN 5 ELSE 0 END)) DESC,
		         id ASC
		LIMIT $3`
		args = append(args, excluded, pickIDs, limit)
	}

	rows, err := s.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SuggestedCreator
	for rows.Next() {
		var c SuggestedCreator
		var name, username, logoURL, heroText, subdomain, customDomain, recentTitle pgtype.Text
		var certified bool
		var sim float64
		var subs int32
		if err := rows.Scan(&c.ID, &name, &username, &logoURL, &heroText, &certified, &subdomain, &customDomain, &sim, &recentTitle, &subs); err == nil {
			c.Name = strOr(name, username, "Auteur souverain")
			c.Username = username.String
			c.Subdomain = textPtr(subdomain)
			c.CustomDomain = textPtr(customDomain)
			c.LogoURL = textPtr(logoURL)
			c.HeroText = textPtr(heroText)
			c.IsCertified = certified
			c.AffinityScore = int(math.Round(sim * 100))
			c.RecentArticleTitle = textPtr(recentTitle)
			c.SubscribersCount = int(subs)
			out = append(out, c)
		}
	}
	if out == nil {
		out = []SuggestedCreator{}
	}
	return out, rows.Err()
}

// platformPickUserIDs renvoie les ids des users des publications recommandées par
// la plateforme (table Recommendation) — équivalent Prisma getSuggestedCreatorsByVector cold-start.
func (s *Service) platformPickUserIDs(ctx context.Context) []string {
	ids, err := s.queryIDs(ctx, `SELECT DISTINCT "recommendedId"::text FROM "Recommendation"`)
	if err != nil {
		// Best-effort assumé (le classement retombe sur la popularité) mais
		// jamais muet : sans trace, une table absente ressemble à « aucune
		// recommandation ».
		log.Printf("[home] suggestions: recommendations: %v", err)
		return []string{}
	}
	if len(ids) == 0 {
		return []string{}
	}
	users, err := s.queryIDs(ctx,
		`SELECT u.id::text FROM "User" u WHERE u."publisherId"::text = ANY($1::text[])`, ids)
	if err != nil {
		log.Printf("[home] suggestions: recommended users: %v", err)
		return []string{}
	}
	return users
}

func (s *Service) queryIDs(ctx context.Context, q string, args ...any) ([]string, error) {
	rows, err := s.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// ── Trends sémantiques (croissance par catégorie) ────────────────────────────

type SemanticTrendingTopic struct {
	ID          string `json:"id"`
	TopicName   string `json:"topicName"`
	Description string `json:"description"`
	Count       int    `json:"count"`
	GrowthRate  string `json:"growthRate"`
}

// GetSemanticTrends calcule les « sujets émergents » par momentum d'ENGAGEMENT
// réel, et non plus par simple comptage de publications par catégorie (qui
// excluait les pensées et récompensait seulement qui publie beaucoup).
//
// On agrège les événements horodatés des 14 derniers jours — lectures
// d'articles (ReadingSession), likes de pensées (Like), retours « Voir
// plus/moins » (ContentFeedback) — portés par les tags sémantiques des
// contenus, et on compare le volume des 7 derniers jours à celui des 7
// précédents. Un sujet « émergent » est donc un sujet dont l'activité ACCÉLÈRE
// (attention réelle), pas un sujet à fort stock cumulé.
func (s *Service) GetSemanticTrends(ctx context.Context, limit int) ([]SemanticTrendingTopic, error) {
	limit = clampHomeLimit(limit, 5, maxSemanticTrends)
	now := time.Now()
	sevenDaysAgo := now.Add(-7 * 24 * time.Hour)
	fourteenDaysAgo := now.Add(-14 * 24 * time.Hour)

	rows, err := s.pool.Query(ctx, `
		WITH events AS (
			SELECT unnest(a."semanticTags") AS topic, rs."createdAt" AS ts
			FROM "ReadingSession" rs JOIN "Article" a ON a.id = rs."articleId"
			WHERE rs.status <> 'BOUNCE' AND rs."createdAt" >= $3
			  AND cardinality(a."semanticTags") > 0
			UNION ALL
			SELECT unnest(p.tags) AS topic, l."createdAt" AS ts
			FROM "Interaction" l JOIN "Post" p ON p.id = l."targetId"
			WHERE l.kind = 'LIKE' AND l."targetType" = 'POST'
			  AND p."isDraft" = false AND l."createdAt" >= $3
			  AND cardinality(p.tags) > 0
			UNION ALL
			SELECT unnest(a."semanticTags") AS topic, l."createdAt" AS ts
			FROM "Interaction" l JOIN "Article" a ON a.id = l."targetId"
			WHERE l.kind = 'LIKE' AND l."targetType" = 'ARTICLE'
			  AND l."createdAt" >= $3
			  AND cardinality(a."semanticTags") > 0
		),
		buckets AS (
			SELECT topic,
			       COUNT(*) FILTER (WHERE ts >= $1)                AS curr7,
			       COUNT(*) FILTER (WHERE ts >= $2 AND ts < $1)    AS prev7
			FROM events
			GROUP BY topic
		),
		scored AS (
			SELECT topic, curr7, prev7, curr7 + prev7 AS total,
			       CASE WHEN prev7 = 0 THEN curr7 * 14.0
			            ELSE (curr7::float8 - prev7::float8) / prev7::float8 * 100.0 END AS momentum
			FROM buckets
			WHERE curr7 > 0
		)
		SELECT topic, curr7, prev7, total, momentum
		FROM scored
		ORDER BY momentum DESC, total DESC
		LIMIT $4`, sevenDaysAgo, fourteenDaysAgo, fourteenDaysAgo, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]SemanticTrendingTopic, 0, 8)
	for rows.Next() {
		var topic string
		var curr7, prev7, total int
		var momentum float64
		if err := rows.Scan(&topic, &curr7, &prev7, &total, &momentum); err != nil {
			return nil, err
		}
		var growthRate string
		if prev7 == 0 {
			if curr7 > 0 {
				g := int(momentum)
				if g > 99 {
					g = 99
				}
				growthRate = "+" + itoa(g) + "% nouveaux"
			} else {
				growthRate = "+0% cette semaine"
			}
		} else {
			pct := int(math.Round(momentum))
			sign := "+"
			if pct < 0 {
				sign = "-"
				pct = -pct
			}
			suffix := " d'échanges"
			if pct >= 20 {
				suffix = " cette semaine"
			} else if pct == 0 {
				suffix = " d'activité"
			}
			growthRate = sign + itoa(pct) + "%" + suffix
		}
		out = append(out, SemanticTrendingTopic{
			ID:          topic,
			TopicName:   topic,
			Description: itoa(total) + " interactions récentes",
			Count:       curr7,
			GrowthRate:  growthRate,
		})
	}
	if out == nil {
		out = []SemanticTrendingTopic{}
	}
	return out, rows.Err()
}

// ── Newsletter ─────────────────────────────────────────────────────────────────

// SubscribeToNewsletter inscrit un email à la newsletter d'une publication
// (upsert idempotent) — port Go de subscribeToNewsletterAction.
//
// Double opt-in (RGPD/CNIL, fiche 01) : l'inscription publique crée un abonné
// SANS receiveArticles, porteur d'un confirmationToken, puis enfile l'envoi de
// l'email de confirmation (tâche asynq subscriber.confirm). Le lien signé
// envoyé par email confirme l'abonnement (Service.ConfirmSubscriber du module
// newsletters). Une adresse DÉJÀ confirmée qui se réinscrit ne change rien —
// elle a déjà prouvé la possession de sa boîte, inutile de lui renvoyer une
// confirmation. Une réinscription après désabonnement RFC 8058 NE réactive
// PAS : seul le clic sur le nouveau lien le fait (fiche 01 : aucune
// réactivation silencieuse).
func (s *Service) SubscribeToNewsletter(ctx context.Context, email, publisherID, locale string) (bool, error) {
	return s.SubscribeToNewsletterWithMeta(ctx, email, publisherID, locale, SubscribeMeta{})
}

// SubscribeMeta porte la preuve de consentement (RGPD) : source du formulaire,
// IP hachée (jamais en clair), agent utilisateur, version du texte accepté.
type SubscribeMeta struct {
	Source      string
	IPHash      string
	UserAgent   string
	TextVersion string
}

// SubscribeToNewsletterWithMeta est l'inscription publique avec preuve de
// consentement. Règle double opt-in inchangée : sans compte connecté, toute
// inscription reste en attente et exige le clic sur le lien de confirmation.
func (s *Service) SubscribeToNewsletterWithMeta(ctx context.Context, email, publisherID, locale string, meta SubscribeMeta) (bool, error) {
	// Coupe-feu inscriptions (fiche 06 §10) : engagé → refus AVANT toute
	// lecture/écriture. Les confirmations de clics en cours ne passent pas
	// par ici et aboutissent normalement.
	if abuse.SignupKillEngaged(ctx, s.pool) {
		return false, abuse.ErrSignupSuspended
	}
	var resolvedPublisherID string
	err := s.pool.QueryRow(ctx, `
		SELECT p.id FROM "Publisher" p
		LEFT JOIN "User" u ON u."publisherId" = p.id AND p.type = 'PERSONAL'
		WHERE p.id = $1
		   OR LOWER(p.slug) = LOWER($1)
		   OR LOWER(COALESCE(p.subdomain, '')) = LOWER($1)
		   OR u.id::text = $1
		ORDER BY (p.id = $1) DESC
		LIMIT 1`, publisherID).Scan(&resolvedPublisherID)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, errPublisherNotFound
	}
	if err != nil {
		return false, err
	}

	token, err := newsletters.NewConfirmationToken()
	if err != nil {
		return false, err
	}
	var subscriberID string
	var inserted bool
	var receiveArticles bool
	var confirmed bool
	err = s.pool.QueryRow(ctx, `
		INSERT INTO "Subscriber" (id, email, "publisherId", locale, "isActive", "receiveArticles", "confirmationToken", "createdAt", "updatedAt")
		VALUES (gen_random_uuid()::text, $1, $2, $3, true, false, $4, now(), now())
		ON CONFLICT ("email", "publisherId") DO UPDATE SET
		  "isActive" = true,
		  -- La langue N'EST PAS réécrite : elle est capturée à la première
		  -- inscription (choix du lecteur pour ses emails) et une réinscription
		  -- depuis un autre navigateur, ou dans une autre langue d'interface,
		  -- ne doit pas changer la langue des envois qu'il reçoit déjà. Même
		  -- principe que la réactivation : on ne modifie pas en silence un choix
		  -- antérieur du lecteur.
		  "confirmationToken" = CASE
		      WHEN "Subscriber"."confirmedAt" IS NOT NULL
		       AND "Subscriber"."receiveArticles" = true THEN NULL
		      ELSE EXCLUDED."confirmationToken" END,
		  "updatedAt" = now()
		RETURNING id, (xmax = 0) AS inserted, "receiveArticles",
		          ("confirmedAt" IS NOT NULL) AS confirmed`,
		email, resolvedPublisherID, locale, token).Scan(&subscriberID, &inserted, &receiveArticles, &confirmed)
	if err != nil {
		return false, err
	}

	// Preuve de consentement : source, IP hachée, agent, version du texte.
	// N'écrase jamais une preuve déjà présente (réinscription).
	if _, err := s.pool.Exec(ctx, `
		UPDATE "Subscriber"
		SET "consentSource" = COALESCE(NULLIF("consentSource", ''), $3),
		    "consentIpHash" = COALESCE(NULLIF("consentIpHash", ''), NULLIF($4, '')),
		    "consentUserAgent" = COALESCE(NULLIF("consentUserAgent", ''), NULLIF($5, '')),
		    "consentTextVersion" = COALESCE(NULLIF("consentTextVersion", ''), $6),
		    "consentAt" = COALESCE("consentAt", CASE WHEN "confirmedAt" IS NOT NULL THEN "confirmedAt" ELSE NULL END)
		WHERE "publisherId" = $1 AND LOWER(email) = LOWER($2)`,
		resolvedPublisherID, email, defaultMeta(meta.Source, "public_form"),
		meta.IPHash, truncateMeta(meta.UserAgent, 300), defaultMeta(meta.TextVersion, "v1")); err != nil {
		log.Printf("[home] preuve de consentement (%s): %v", email, err)
	}

	// Observation anti-abus (fiche 06 §9, mode observation fiche §11) :
	// chaque inscription est un fait (rafale = ferme de comptes possible).
	// Le verdict éventuel (needs_review) est journalisé et persisté pour la
	// revue — il ne bloque JAMAIS l'inscription (aucune sanction
	// automatique sur un signal faible). Un seul appel Observe (pivot lot 1 :
	// enregistrer sans évaluer est impossible).
	abuse.Observe(ctx, s.pool, time.Now(), abuse.Signal{
		Type: abuse.SignalSignupAttempt, SubjectType: abuse.SubjectPublisher, SubjectID: publisherID,
		Source: abuse.SourceHomeSubscribe, Confidence: abuse.ConfidenceObserved, Retention: abuse.SignupSignalRetention,
	})

	// Création effective d'un abonné en attente → événement webhook. Best-
	// effort : une panne Redis n'empêche JAMAIS l'inscription de réussir.
	if inserted && s.events != nil {
		if err := queue.PublishSubscriberCreated(s.events, queue.SubscriberCreatedPayload{
			SubscriberID: subscriberID,
			PublisherID:  publisherID,
			Email:        email,
		}); err != nil {
			log.Printf("[home] subscriber.created enqueue: %v", err)
		}
	}
	// Confirmation à envoyer sauf si déjà actif et confirmé (rien à prouver).
	// C'est le worker confirm_email qui lit le token en base et envoie le
	// lien signé ; ici on ne fait qu'enfiler la demande. Budget anti-abus
	// (fiche 06 P0) : au-delà de 3 demandes/jour pour cette adresse ou de
	// 2000/jour pour la publication, la demande reste enregistrée en attente
	// mais aucun e-mail ne part — sans le dire (réponse neutre).
	if !(receiveArticles && confirmed) && s.events != nil {
		if !abuse.ConfirmAllowed(ctx, s.pool, email, publisherID, time.Now()) {
			log.Printf("[home] confirmation non envoyée (budget épuisé) %s", email)
			return true, nil
		}
		if err := queue.PublishSubscriberConfirm(s.events, queue.SubscriberConfirmPayload{
			Email:       email,
			PublisherID: publisherID,
		}); err != nil {
			log.Printf("[home] subscriber.confirm enqueue: %v", err)
		}
	}
	return true, nil
}

// ── Helpers ──────────────────────────────────────────────────────────────────

func defaultMeta(v, fallback string) string {
	if strings.TrimSpace(v) == "" {
		return fallback
	}
	return strings.TrimSpace(v)
}

func truncateMeta(v string, max int) string {
	r := []rune(strings.TrimSpace(v))
	if len(r) > max {
		r = r[:max]
	}
	return string(r)
}

func textPtr(t pgtype.Text) *string {
	if !t.Valid || t.String == "" {
		return nil
	}
	v := t.String
	return &v
}

func strOr(primary pgtype.Text, fallback pgtype.Text, def string) string {
	if primary.Valid && primary.String != "" {
		return primary.String
	}
	if fallback.Valid && fallback.String != "" {
		return fallback.String
	}
	return def
}

func itoa(n int) string {
	return strconv.Itoa(n)
}
