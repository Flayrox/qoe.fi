package creator

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/qoefi/api/internal/anchors"
	"github.com/qoefi/api/internal/antispam"
	"github.com/qoefi/api/internal/emailverify"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/modules/articles"
	"github.com/qoefi/api/internal/queue"
	"github.com/qoefi/api/internal/response"
	"github.com/qoefi/api/internal/secguard"
	"github.com/qoefi/api/internal/shortcode"
	pkgslug "github.com/qoefi/api/internal/slug"
	"github.com/qoefi/api/internal/trust"
)

// creatorOwnsArticle vérifie le lien de propriété : publication de la clé,
// auteur, ou co-auteur.
func (h *Handler) creatorOwnsArticle(ctx context.Context, articleID, publisherID, userID string) bool {
	var n int
	err := h.pool.QueryRow(ctx, `
		SELECT COUNT(*)::int FROM "Article" a
		WHERE a.id = $1
		  AND (
		    a."publisherId" = $2
		    OR a."authorId"::text = $3
		    OR a.id IN (SELECT "A" FROM "_CoAuthors" WHERE "B"::text = $4)
		  )`,
		articleID, publisherID, userID, userID).Scan(&n)
	return err == nil && n > 0
}

// POST /v1/creator/articles — crée un BROUILLON (ou publie/programme si demandé) lié au créateur.
// Réponse : 201 Created avec la shape détail complète (contentHtml + contentMarkdown).
type apiArticleCreateInput struct {
	Title                  string   `json:"title"`
	Slug                   string   `json:"slug"`
	Content                string   `json:"content"`       // HTML ou Markdown selon contentFormat
	ContentFormat          string   `json:"contentFormat"` // html (défaut) | markdown
	CategoryID             string   `json:"categoryId"`
	Tags                   []string `json:"tags"`
	IsPremium              bool     `json:"isPremium"`
	Visibility             string   `json:"visibility"`
	ImageURL               string   `json:"imageUrl"`
	SeoTitle               string   `json:"seoTitle"`
	SeoDescription         string   `json:"seoDescription"`
	AllowComments          *bool    `json:"allowComments"`
	AllowPublicAnnotations *bool    `json:"allowPublicAnnotations"`
	AllowDownload          *bool    `json:"allowDownload"`
	Published              bool     `json:"published"`
	ScheduledAt            *string  `json:"scheduledAt"`
}

func isValidVisibility(v string) bool {
	switch v {
	case "PUBLIC", "PAID_SUBSCRIBERS", "MEMBERS_ONLY", "TIER_SPECIFIC":
		return true
	}
	return false
}

// normalizeTags applique la règle documentée de la création : 10 tags au plus,
// 50 caractères chacun, contenu assaini (XSS compris). Le PATCH doit passer par
// le même contrôle : sans lui, il contournait la borne et l'assainissement que
// la création applique.
func normalizeTags(tags []string) ([]string, error) {
	if len(tags) > 10 {
		return nil, errors.New("trop de tags (max 10)")
	}
	for i, tag := range tags {
		cleanTag, err := antispam.SanitizeAndValidateText(tag, 1, 50, antispam.TextOptions{CheckXSS: true})
		if err != nil {
			return nil, err
		}
		tags[i] = cleanTag
	}
	return tags, nil
}

func isValidImageURL(u string) bool {
	u = strings.TrimSpace(u)
	if u == "" {
		return true
	}
	return strings.HasPrefix(u, "https://") || strings.HasPrefix(u, "http://") || (strings.HasPrefix(u, "/") && !strings.HasPrefix(u, "//"))
}

func resolveTrustActorID(ctx context.Context, userID, publisherID string) string {
	if userID != "" {
		return userID
	}
	if p, ok := middleware.GetPrincipal(ctx); ok {
		if p.UserID != nil && *p.UserID != "" {
			return *p.UserID
		}
		if p.CreatedByUserID != nil && *p.CreatedByUserID != "" {
			return *p.CreatedByUserID
		}
	}
	return publisherID
}

func (h *Handler) apiArticleCreate(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	publisherID, _ := middleware.PublisherID(r.Context())

	var in apiArticleCreateInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	// Brouillon autorisé ; publication ou programmation exigent une adresse
	// e-mail confirmée.
	if in.Published || (in.ScheduledAt != nil && strings.TrimSpace(*in.ScheduledAt) != "") {
		if !emailverify.Require(w, r, h.emailVerifier, userID) {
			return
		}
	}
	if !articles.IsValidContentFormat(in.ContentFormat) {
		response.BadRequest(w, "contentFormat invalide (html | markdown)")
		return
	}
	cleanTitle, err := antispam.SanitizeAndValidateText(in.Title, 1, 300, antispam.TextOptions{CheckXSS: true})
	if err != nil {
		response.BadRequest(w, err.Error())
		return
	}
	in.Title = cleanTitle
	if in.Content != "" {
		cleanContent, cerr := antispam.SanitizeAndValidateText(in.Content, 0, 500_000, antispam.TextOptions{AllowNewlines: true, CheckXSS: true})
		if cerr != nil {
			response.BadRequest(w, cerr.Error())
			return
		}
		in.Content = articles.NormalizeContent(cleanContent, in.ContentFormat)
	}
	if !isValidImageURL(in.ImageURL) {
		response.BadRequest(w, "imageUrl invalide (http://, https:// ou chemin relatif attendu)")
		return
	}
	if in.SeoTitle != "" {
		cleanSEO, serr := antispam.SanitizeAndValidateText(in.SeoTitle, 0, 200, antispam.TextOptions{CheckXSS: true})
		if serr != nil {
			response.BadRequest(w, serr.Error())
			return
		}
		in.SeoTitle = cleanSEO
	}
	if in.SeoDescription != "" {
		cleanDesc, derr := antispam.SanitizeAndValidateText(in.SeoDescription, 0, 500, antispam.TextOptions{CheckXSS: true})
		if derr != nil {
			response.BadRequest(w, derr.Error())
			return
		}
		in.SeoDescription = cleanDesc
	}
	actorID := resolveTrustActorID(r.Context(), userID, publisherID)
	prof := h.sec.EvaluateRequest(r.Context(), r, actorID)
	if !h.sec.EnforceRateLimit(r.Context(), w, r, "articles-create", actorID, prof.Tier, secguard.QuotasArticlesCreate) {
		return
	}
	if !h.sec.CheckModeration(r.Context(), w, actorID, "articles-create", in.Title+"\n"+in.Content, prof) {
		return
	}
	if !h.sec.EnforceContentWrite(r.Context(), w, actorID, "articles-create", "", prof, func(tier trust.Tier) error {
		return antispam.ValidateArticle(in.Title, in.Content, tier)
	}) {
		return
	}
	tags, err := normalizeTags(in.Tags)
	if err != nil {
		response.BadRequest(w, err.Error())
		return
	}
	if in.CategoryID != "" {
		// La catégorie doit appartenir à la publication de l'article : sans ce
		// filtre, une clé rattachait son article à la catégorie d'une autre
		// publication.
		var categoryID string
		if err := h.pool.QueryRow(r.Context(),
			`SELECT id FROM "Category" WHERE (id = $1 OR slug = $1) AND "publisherId" = $2`,
			in.CategoryID, publisherID).Scan(&categoryID); err != nil {
			response.BadRequest(w, "categoryId inconnue pour cette publication")
			return
		}
		in.CategoryID = categoryID
	}

	visibility := "PUBLIC"
	if in.Visibility != "" {
		if !isValidVisibility(in.Visibility) {
			response.BadRequest(w, "visibility invalide")
			return
		}
		visibility = in.Visibility
	} else if in.IsPremium {
		visibility = "PAID_SUBSCRIBERS"
	}

	allowComments := true
	if in.AllowComments != nil {
		allowComments = *in.AllowComments
	}
	allowAnnotations := true
	if in.AllowPublicAnnotations != nil {
		allowAnnotations = *in.AllowPublicAnnotations
	}
	allowDownload := false
	if in.AllowDownload != nil {
		allowDownload = *in.AllowDownload
	}

	var scheduledTime sql.NullTime
	status := "DRAFT"
	published := false
	if in.ScheduledAt != nil && strings.TrimSpace(*in.ScheduledAt) != "" {
		t, perr := time.Parse(time.RFC3339, strings.TrimSpace(*in.ScheduledAt))
		if perr != nil {
			response.BadRequest(w, "scheduledAt doit être au format ISO 8601 (RFC3339)")
			return
		}
		// La colonne est un TIMESTAMP sans fuseau : on y stocke l'instant UTC,
		// jamais l'heure locale de l'offset fourni par le client.
		scheduledTime = sql.NullTime{Time: t.UTC(), Valid: true}
		status = "SCHEDULED"
	} else if in.Published && strings.TrimSpace(in.Content) != "" {
		status = "PUBLISHED"
		published = true
	}

	idPrefix := strings.ReplaceAll(slugify(in.Title), "-", "")
	if len(idPrefix) > 8 {
		idPrefix = idPrefix[:8]
	} else if idPrefix == "" {
		idPrefix = "art"
	}
	// Identifiant aléatoire (et non un modulo d'horloge) : deux créations
	// rapprochées ne peuvent plus entrer en collision sur la clé primaire.
	id, err := newArticleID(idPrefix)
	if err != nil {
		log.Printf("[creator] article id: %v", err)
		response.Internal(w)
		return
	}
	shortCode := h.uniqueShortCode(r.Context())

	baseSlug := slugify(in.Title)
	if strings.TrimSpace(in.Slug) != "" {
		if clean := slugify(in.Slug); clean != "" {
			baseSlug = clean
		}
	}
	if baseSlug == "" {
		baseSlug = "article"
	}
	if pkgslug.ExtractTrailingShortCode(baseSlug) == "" {
		baseSlug = baseSlug + "-" + shortCode
	}
	slug, err := h.uniqueArticleSlug(r.Context(), baseSlug)
	if err != nil {
		log.Printf("[creator] unique slug: %v", err)
		response.Internal(w)
		return
	}

	authorID := userID
	if authorID == "" {
		if p, ok := middleware.GetPrincipal(r.Context()); ok {
			if p.UserID != nil && *p.UserID != "" {
				authorID = *p.UserID
			} else if p.CreatedByUserID != nil && *p.CreatedByUserID != "" {
				authorID = *p.CreatedByUserID
			}
		}
	}
	if authorID == "" && publisherID != "" {
		err := h.pool.QueryRow(r.Context(),
			`SELECT mm."userId"::text FROM "MediaMember" mm
			 JOIN "Media" m ON m.id = mm."mediaId"
			 WHERE m."publisherId" = $1 AND mm.role = 'owner' LIMIT 1`,
			publisherID).Scan(&authorID)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			log.Printf("[creator] article author: %v", err)
			response.Internal(w)
			return
		}
	}

	if tags == nil {
		tags = []string{}
	}
	// L'index unique fait foi sur le code court : le pré-contrôle ne protège pas
	// d'une course entre deux créations. On régénère le code (et le suffixe du
	// slug) puis on rejoue l'insertion.
	var insertErr error
	for attempt := 0; attempt < 5; attempt++ {
		_, insertErr = h.pool.Exec(r.Context(), `
		INSERT INTO "Article" (id, title, slug, "shortCode", content, published, visibility,
		                       "readingTime", status, "isPremium", "semanticTags",
		                       "imageUrl", "seoTitle", "seoDescription",
		                       "allowComments", "allowPublicAnnotations", "allowDownload", "scheduledAt",
		                       "categoryId", "publisherId", "authorId", "createdAt", "updatedAt")
		VALUES ($1, $2, $3, $4, NULLIF($5,''), $6, $7, $8, $9, $10, $11,
		        NULLIF($12,''), NULLIF($13,''), NULLIF($14,''),
		        $15, $16, $17, $18,
		        NULLIF($19,''), NULLIF($20,''), $21, now(), now())`,
			id, in.Title, slug, shortCode, in.Content, published, visibility,
			readingTimeFromHTML(in.Content), status, in.IsPremium, tags,
			strings.TrimSpace(in.ImageURL), strings.TrimSpace(in.SeoTitle), strings.TrimSpace(in.SeoDescription),
			allowComments, allowAnnotations, allowDownload, scheduledTime,
			in.CategoryID, publisherID, authorID)
		if insertErr == nil || !shortcode.IsUniqueViolation(insertErr) {
			break
		}
		// Une violation d'unicité peut porter sur le code court, le slug ou la
		// clé primaire : on régénère les trois pour que le rejeu aboutisse.
		newCode := h.uniqueShortCode(r.Context())
		if strings.HasSuffix(slug, "-"+shortCode) {
			slug = strings.TrimSuffix(slug, "-"+shortCode) + "-" + newCode
		}
		shortCode = newCode
		if id, err = newArticleID(idPrefix); err != nil {
			log.Printf("[creator] article id retry: %v", err)
			response.Internal(w)
			return
		}
	}
	if insertErr != nil {
		log.Printf("[creator] article create: %v", insertErr)
		response.Internal(w)
		return
	}

	if published {
		anchors.ReanchorArticle(r.Context(), h.pool, id)
		anchors.SyncOfficialMarks(r.Context(), h.pool, id)
	}
	if h.asynq != nil {
		_ = queue.PublishSearchSync(h.asynq, queue.SearchSyncPayload{ArticleID: id, Action: "upsert"})
	}

	h.serveCreatorArticleByID(w, r, id, http.StatusCreated)
}

// serveCreatorArticleByID rend la shape détail complète pour un id interne
// (création/édition) : contenu HTML + markdown, catégorie, auteurs, statut.
func (h *Handler) serveCreatorArticleByID(w http.ResponseWriter, r *http.Request, id string, statusCode int) {
	var full apiArticleFull
	full.Authors = []apiAuthor{}
	var createdAt, updatedAt time.Time
	var scheduledAt sql.NullTime
	var draftContent sql.NullString
	var catID, catSlug, catName sql.NullString
	var tags []string

	err := h.pool.QueryRow(r.Context(), `
		SELECT a.id::text, a.slug, a."shortCode", a.title, COALESCE(a.content,''), a."draftContent", a."imageUrl",
		       a.status, a.published, a."readingTime", a."isPremium", a.visibility::text,
		       a."allowComments", a."allowPublicAnnotations", a."allowDownload",
		       a."seoTitle", a."seoDescription", a."canonicalType", a."canonicalUrl",
		       a."createdAt", a."updatedAt", a."scheduledAt",
		       a."semanticTags", cat.id::text, cat.slug, cat.name
		FROM "Article" a
		LEFT JOIN "Category" cat ON cat.id = a."categoryId"
		WHERE a.id = $1`, id).Scan(
		&full.ID, &full.Slug, &full.ShortCode, &full.Title, &full.ContentHTML, &draftContent, &full.CoverURL,
		&full.Status, &full.Published, &full.ReadingTime, &full.IsPremium, &full.Visibility,
		&full.AllowComments, &full.AllowPublicAnnotations, &full.AllowDownload,
		&full.SeoTitle, &full.SeoDescription, &full.CanonicalType, &full.CanonicalURL,
		&createdAt, &updatedAt, &scheduledAt,
		&tags, &catID, &catSlug, &catName)
	if err != nil {
		log.Printf("[creator] article by id %s: %v", id, err)
		response.Internal(w)
		return
	}
	full.ImageURL = full.CoverURL
	full.HasUnpublishedChanges = draftContent.Valid && draftContent.String != ""
	full.PublishedAt = createdAt.Format("2006-01-02T15:04:05Z07:00")
	full.UpdatedAt = updatedAt.Format("2006-01-02T15:04:05Z07:00")
	if scheduledAt.Valid {
		s := scheduledAt.Time.Format("2006-01-02T15:04:05Z07:00")
		full.ScheduledAt = &s
	}
	full.ContentMarkdown = htmlToMarkdown(full.ContentHTML)
	full.Excerpt = stripHTMLTags(full.ContentHTML, 180)
	full.Tags = func() []any {
		out := make([]any, len(tags))
		for i, v := range tags {
			out[i] = v
		}
		return out
	}()
	if catID.Valid {
		full.Category = &apiCategoryRef{ID: catID.String, Slug: catSlug.String, Name: catName.String}
	}
	h.resolveAuthors(r.Context(), map[string]int{full.ID: 0}, &full)

	callerID, _ := middleware.UserID(r.Context())
	baseSlug := full.Slug
	if callerID != "" && baseSlug != "" {
		full.Slug = h.effectiveSlug(r.Context(), full.ID, callerID, baseSlug)
		full.Authors = h.withEffectiveSlugs(r.Context(), full.ID, full.Authors, baseSlug)
	}

	response.JSON(w, statusCode, full)
}

// apiArticleUpdateInput : champs modifiables via PATCH (tous optionnels).
type apiArticleUpdateInput struct {
	Title                  *string  `json:"title"`
	Content                *string  `json:"content"`       // HTML ou Markdown selon contentFormat
	ContentFormat          *string  `json:"contentFormat"` // html (défaut) | markdown
	CategoryID             *string  `json:"categoryId"`
	Tags                   []string `json:"tags"`
	IsPremium              *bool    `json:"isPremium"`
	Visibility             *string  `json:"visibility"`
	ImageURL               *string  `json:"imageUrl"`
	SeoTitle               *string  `json:"seoTitle"`
	SeoDescription         *string  `json:"seoDescription"`
	AllowComments          *bool    `json:"allowComments"`
	AllowPublicAnnotations *bool    `json:"allowPublicAnnotations"`
	AllowDownload          *bool    `json:"allowDownload"`
	ScheduledAt            *string  `json:"scheduledAt"`
	Publish                *bool    `json:"publish"` // true → PUBLISHED, false → DRAFT
	RegenSlug              *bool    `json:"regenerateSlug"`
}

// PATCH /v1/creator/articles/{id} — met à jour un de SES articles.
func (h *Handler) apiArticleUpdate(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	publisherID, _ := middleware.PublisherID(r.Context())
	userID, _ := middleware.UserID(r.Context())

	if !h.creatorOwnsArticle(r.Context(), id, publisherID, userID) {
		response.NotFound(w, "Article introuvable")
		return
	}

	var in apiArticleUpdateInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}

	actorID := resolveTrustActorID(r.Context(), userID, publisherID)
	prof := h.sec.EvaluateRequest(r.Context(), r, actorID)
	if !h.sec.EnforceRateLimit(r.Context(), w, r, "articles-edit", actorID, prof.Tier, secguard.QuotasArticlesEdit) {
		return
	}

	// Toutes les écritures passent par une transaction : un PATCH refusé en
	// cours de route (tag invalide, visibilité d'un article publié, catégorie
	// étrangère…) ne laisse pas l'article à moitié modifié. Sur un faux pool
	// de test, `begin` est nil et les écritures restent directes.
	var tx pgx.Tx
	db := h.pool
	if h.begin != nil {
		var err error
		tx, err = h.begin(r.Context())
		if err != nil {
			log.Printf("[creator] update begin: %v", err)
			response.Internal(w)
			return
		}
		defer func() { _ = tx.Rollback(context.Background()) }()
		db = tx
	}
	needsReanchor := false
	publishedNow := false

	// Titre.
	if in.Title != nil && strings.TrimSpace(*in.Title) != "" {
		title, terr := antispam.SanitizeAndValidateText(*in.Title, 1, 300, antispam.TextOptions{CheckXSS: true})
		if terr != nil {
			response.BadRequest(w, terr.Error())
			return
		}
		if _, err := db.Exec(r.Context(),
			`UPDATE "Article" SET title = $2, "updatedAt" = now() WHERE id = $1`,
			id, title); err != nil {
			log.Printf("[creator] update title: %v", err)
			response.Internal(w)
			return
		}
		if in.RegenSlug != nil && *in.RegenSlug {
			var oldSlug, status string
			var published bool
			var shortCode sql.NullString
			if err := db.QueryRow(r.Context(),
				`SELECT slug, published, status, "shortCode" FROM "Article" WHERE id = $1`, id).
				Scan(&oldSlug, &published, &status, &shortCode); err != nil {
				log.Printf("[creator] regen slug read: %v", err)
				response.Internal(w)
				return
			}

			base := slugify(title)
			if base == "" {
				base = "article"
			}
			if shortCode.Valid && shortCode.String != "" && pkgslug.ExtractTrailingShortCode(base) == "" {
				base = base + "-" + shortCode.String
			}
			newSlug, err := h.uniqueArticleSlug(r.Context(), base)
			if err != nil {
				log.Printf("[creator] regen slug unique: %v", err)
				response.Internal(w)
				return
			}
			if newSlug != oldSlug && oldSlug != "" {
				wasPublished := published || status == "PUBLISHED"
				if !wasPublished {
					if err := db.QueryRow(r.Context(),
						`SELECT EXISTS(SELECT 1 FROM "ArticleSnapshot" WHERE "articleId" = $1 AND reason = 'PUBLISHED')`,
						id).Scan(&wasPublished); err != nil {
						log.Printf("[creator] regen slug snapshot: %v", err)
						response.Internal(w)
						return
					}
				}
				if wasPublished {
					if _, err := db.Exec(r.Context(),
						`INSERT INTO "ArticleSlugHistory" (id, "articleId", slug) VALUES (gen_random_uuid()::text, $1, $2) ON CONFLICT (slug) DO NOTHING`,
						id, oldSlug); err != nil {
						log.Printf("[creator] regen slug history: %v", err)
						response.Internal(w)
						return
					}
				}
			}
			if _, err := db.Exec(r.Context(),
				`UPDATE "Article" SET slug = $2, "updatedAt" = now() WHERE id = $1`, id, newSlug); err != nil {
				log.Printf("[creator] regen slug write: %v", err)
				response.Internal(w)
				return
			}
		}
	}
	// Contenu (+ temps de lecture recalculé, avec support markdown si contentFormat="markdown").
	if in.Content != nil {
		format := ""
		if in.ContentFormat != nil {
			if !articles.IsValidContentFormat(*in.ContentFormat) {
				response.BadRequest(w, "contentFormat invalide (html | markdown)")
				return
			}
			format = *in.ContentFormat
		}
		cleanContent, cerr := antispam.SanitizeAndValidateText(*in.Content, 0, 500_000, antispam.TextOptions{AllowNewlines: true, CheckXSS: true})
		if cerr != nil {
			response.BadRequest(w, cerr.Error())
			return
		}
		normalized := articles.NormalizeContent(cleanContent, format)
		if _, err := db.Exec(r.Context(),
			`UPDATE "Article" SET content = $2, "readingTime" = $3, "updatedAt" = now() WHERE id = $1`,
			id, normalized, readingTimeFromHTML(normalized)); err != nil {
			log.Printf("[creator] update content: %v", err)
			response.Internal(w)
			return
		}
		// Le contenu a changé → les offsets canoniques des surlignages peuvent
		// être périmés : passe de ré-ancrage après le commit (jamais bloquante).
		needsReanchor = true
	}
	// Image de couverture, SEO & paramètres de discussion/téléchargement.
	if in.ImageURL != nil {
		if !isValidImageURL(*in.ImageURL) {
			response.BadRequest(w, "imageUrl invalide (http://, https:// ou chemin relatif attendu)")
			return
		}
		if _, err := db.Exec(r.Context(),
			`UPDATE "Article" SET "imageUrl" = NULLIF($2,''), "updatedAt" = now() WHERE id = $1`,
			id, strings.TrimSpace(*in.ImageURL)); err != nil {
			log.Printf("[creator] update imageUrl: %v", err)
			response.Internal(w)
			return
		}
	}
	if in.SeoTitle != nil {
		cleanSEO, serr := antispam.SanitizeAndValidateText(*in.SeoTitle, 0, 200, antispam.TextOptions{CheckXSS: true})
		if serr != nil {
			response.BadRequest(w, serr.Error())
			return
		}
		if _, err := db.Exec(r.Context(),
			`UPDATE "Article" SET "seoTitle" = NULLIF($2,''), "updatedAt" = now() WHERE id = $1`,
			id, strings.TrimSpace(cleanSEO)); err != nil {
			log.Printf("[creator] update seoTitle: %v", err)
			response.Internal(w)
			return
		}
	}
	if in.SeoDescription != nil {
		cleanDesc, derr := antispam.SanitizeAndValidateText(*in.SeoDescription, 0, 500, antispam.TextOptions{CheckXSS: true})
		if derr != nil {
			response.BadRequest(w, derr.Error())
			return
		}
		if _, err := db.Exec(r.Context(),
			`UPDATE "Article" SET "seoDescription" = NULLIF($2,''), "updatedAt" = now() WHERE id = $1`,
			id, strings.TrimSpace(cleanDesc)); err != nil {
			log.Printf("[creator] update seoDescription: %v", err)
			response.Internal(w)
			return
		}
	}
	if in.AllowComments != nil {
		if _, err := db.Exec(r.Context(),
			`UPDATE "Article" SET "allowComments" = $2, "updatedAt" = now() WHERE id = $1`,
			id, *in.AllowComments); err != nil {
			log.Printf("[creator] update allowComments: %v", err)
			response.Internal(w)
			return
		}
	}
	if in.AllowPublicAnnotations != nil {
		if _, err := db.Exec(r.Context(),
			`UPDATE "Article" SET "allowPublicAnnotations" = $2, "updatedAt" = now() WHERE id = $1`,
			id, *in.AllowPublicAnnotations); err != nil {
			log.Printf("[creator] update allowPublicAnnotations: %v", err)
			response.Internal(w)
			return
		}
	}
	if in.AllowDownload != nil {
		if _, err := db.Exec(r.Context(),
			`UPDATE "Article" SET "allowDownload" = $2, "updatedAt" = now() WHERE id = $1`,
			id, *in.AllowDownload); err != nil {
			log.Printf("[creator] update allowDownload: %v", err)
			response.Internal(w)
			return
		}
	}
	// Visibilité explicite.
	if in.Visibility != nil {
		if !isValidVisibility(*in.Visibility) {
			response.BadRequest(w, "visibility invalide")
			return
		}
		isPrem := *in.Visibility == "PAID_SUBSCRIBERS" || *in.Visibility == "TIER_SPECIFIC"
		tag, err := db.Exec(r.Context(),
			`UPDATE "Article" SET visibility = $2, "isPremium" = $3, "updatedAt" = now() WHERE id = $1 AND status <> 'PUBLISHED'`,
			id, *in.Visibility, isPrem)
		if err != nil {
			log.Printf("[creator] update visibility: %v", err)
			response.Internal(w)
			return
		}
		if tag.RowsAffected() == 0 {
			// L'article est publié : la visibilité se change par une nouvelle
			// version, pas silencieusement ignorée.
			response.Error(w, http.StatusConflict, "Un article publié ne peut pas changer de visibilité")
			return
		}
	}
	// Programmation (scheduledAt).
	if in.ScheduledAt != nil {
		if strings.TrimSpace(*in.ScheduledAt) == "" {
			if _, err := db.Exec(r.Context(),
				`UPDATE "Article" SET "scheduledAt" = NULL, "updatedAt" = now() WHERE id = $1 AND status = 'SCHEDULED'`,
				id); err != nil {
				log.Printf("[creator] clear scheduledAt: %v", err)
				response.Internal(w)
				return
			}
		} else {
			t, perr := time.Parse(time.RFC3339, strings.TrimSpace(*in.ScheduledAt))
			if perr != nil {
				response.BadRequest(w, "scheduledAt doit être au format ISO 8601 (RFC3339)")
				return
			}
			if _, err := db.Exec(r.Context(),
				`UPDATE "Article" SET "scheduledAt" = $2, status = 'SCHEDULED', published = false, "updatedAt" = now() WHERE id = $1`,
				id, t.UTC()); err != nil {
				log.Printf("[creator] set scheduledAt: %v", err)
				response.Internal(w)
				return
			}
		}
	}
	// Catégorie (id ou slug ; vide = retirer).
	if in.CategoryID != nil {
		catID := sql.NullString{}
		if *in.CategoryID != "" {
			// Même règle qu'à la création : la catégorie doit appartenir à la
			// publication de l'article, pas à celle de la clé (un auteur peut
			// écrire pour un média dont la clé n'est pas la sienne).
			var articlePublisherID string
			if err := db.QueryRow(r.Context(),
				`SELECT "publisherId" FROM "Article" WHERE id = $1`, id).Scan(&articlePublisherID); err != nil {
				response.NotFound(w, "Article introuvable")
				return
			}
			if err := db.QueryRow(r.Context(),
				`SELECT id FROM "Category" WHERE (id = $1 OR slug = $1) AND "publisherId" = $2`,
				*in.CategoryID, articlePublisherID).Scan(&catID); err != nil {
				response.BadRequest(w, "categoryId inconnue pour cette publication")
				return
			}
		}
		if _, err := db.Exec(r.Context(),
			`UPDATE "Article" SET "categoryId" = NULLIF($2,''), "updatedAt" = now() WHERE id = $1`,
			id, catID.String); err != nil {
			log.Printf("[creator] update category: %v", err)
			response.Internal(w)
			return
		}
	}
	// Tags — même validation qu'à la création (borne et XSS).
	if in.Tags != nil {
		tags, err := normalizeTags(in.Tags)
		if err != nil {
			response.BadRequest(w, err.Error())
			return
		}
		if tags == nil || len(tags) == 0 {
			tags = []string{}
		}
		if _, err := db.Exec(r.Context(),
			`UPDATE "Article" SET "semanticTags" = $2, "updatedAt" = now() WHERE id = $1`,
			id, tags); err != nil {
			log.Printf("[creator] update tags: %v", err)
			response.Internal(w)
			return
		}
	}
	// Premium → visibilité alignée.
	if in.IsPremium != nil {
		vis := "PUBLIC"
		if *in.IsPremium {
			vis = "PAID_SUBSCRIBERS"
		}
		tag, err := db.Exec(r.Context(),
			`UPDATE "Article" SET "isPremium" = $2, visibility = $3, "updatedAt" = now() WHERE id = $1 AND status <> 'PUBLISHED'`,
			id, *in.IsPremium, vis)
		if err != nil {
			log.Printf("[creator] update premium: %v", err)
			response.Internal(w)
			return
		}
		if tag.RowsAffected() == 0 {
			response.Error(w, http.StatusConflict, "Un article publié ne peut pas changer de visibilité")
			return
		}
	}
	// Publication / dépublication.
	if in.Publish != nil {
		if *in.Publish {
			tag, err := db.Exec(r.Context(),
				`UPDATE "Article" SET published = true, status = 'PUBLISHED', "updatedAt" = now()
				 WHERE id = $1 AND COALESCE(content,'') <> ''`, id)
			if err != nil {
				log.Printf("[creator] publish: %v", err)
				response.Internal(w)
				return
			}
			if tag.RowsAffected() == 0 {
				// Contenu vide : refuser explicitement plutôt que répondre 200
				// alors que l'article reste en brouillon.
				response.Error(w, http.StatusConflict, "Impossible de publier un article vide")
				return
			}
			// Publication → dernière passe de ré-ancrage après le commit + les
			// annotations officielles du studio deviennent des entités ancrées
			// (l'auteur est lu en base — correct en co-écriture).
			needsReanchor = true
			publishedNow = true
		} else if _, err := db.Exec(r.Context(),
			`UPDATE "Article" SET published = false, status = 'DRAFT', "updatedAt" = now() WHERE id = $1`,
			id); err != nil {
			log.Printf("[creator] unpublish: %v", err)
			response.Internal(w)
			return
		}
	}

	if tx != nil {
		if err := tx.Commit(r.Context()); err != nil {
			log.Printf("[creator] update commit: %v", err)
			response.Internal(w)
			return
		}
	}
	if needsReanchor {
		// Après le commit : le ré-ancrage lit l'article réellement publié, pas
		// la version encore non validée de la transaction.
		anchors.ReanchorArticle(r.Context(), h.pool, id)
	}
	if publishedNow {
		anchors.SyncOfficialMarks(r.Context(), h.pool, id)
	}
	if h.asynq != nil {
		_ = queue.PublishSearchSync(h.asynq, queue.SearchSyncPayload{ArticleID: id, Action: "upsert"})
	}

	h.serveCreatorArticleByID(w, r, id, http.StatusOK)
}

// DELETE /v1/creator/articles/{id} — supprime définitivement un de SES articles.
func (h *Handler) apiArticleDelete(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	publisherID, _ := middleware.PublisherID(r.Context())
	userID, _ := middleware.UserID(r.Context())

	tag, err := h.pool.Exec(r.Context(), `
		DELETE FROM "Article" a
		WHERE a.id = $1 AND (
		  a."authorId"::text = $2
		  OR a."publisherId" = $3
		  OR a.id IN (SELECT "A" FROM "_CoAuthors" WHERE "B"::text = $2)
		)`,
		id, userID, publisherID)
	if err != nil {
		log.Printf("[creator] article delete: %v", err)
		response.Internal(w)
		return
	}
	if tag.RowsAffected() == 0 {
		response.NotFound(w, "Article introuvable")
		return
	}

	if h.asynq != nil {
		_ = queue.PublishSearchSync(h.asynq, queue.SearchSyncPayload{ArticleID: id, Action: "delete"})
	}

	response.OK(w, map[string]bool{"deleted": true})
}
