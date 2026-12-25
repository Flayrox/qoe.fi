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
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/qoefi/api/internal/emailtrack"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/modules/billing"
	"github.com/qoefi/api/internal/response"
)

// =====================================================================
// 📋 Parité API créateur / studio web — agenda, programmation, statistiques,
// revenus, médiathèque et newsletters. Toutes les routes sont derrière
// APIKeyAuth + RequireAPIScope et bornées à la publication de la clé.
// =====================================================================

// WithBilling branche le service billing (revenus, formules) et le client
// Stripe optionnel. Nil-safe : GET /v1/creator/revenue répond 503 sans eux.
func (h *Handler) WithBilling(svc *billing.Service, stripe *billing.StripeClient) *Handler {
	h.billing = svc
	h.stripe = stripe
	return h
}

// apiAgendaItem est un élément daté de l'agenda (article, idée, échéance).
type apiAgendaItem struct {
	ID          string  `json:"id"`
	Kind        string  `json:"kind"`
	State       string  `json:"state"`
	Title       string  `json:"title"`
	Date        string  `json:"date"`
	Slug        string  `json:"slug,omitempty"`
	Status      string  `json:"status,omitempty"`
	ScheduledAt *string `json:"scheduledAt,omitempty"`
	PublishedAt *string `json:"publishedAt,omitempty"`
	DueAt       *string `json:"dueAt,omitempty"`
	Notes       *string `json:"notes,omitempty"`
	// dateT n'est pas sérialisé : sert uniquement au tri stable.
	dateT time.Time
}

type apiAgendaPreferences struct {
	PublisherID string `json:"publisherId,omitempty"`
	Timezone    string `json:"timezone"`
	WeekStart   int    `json:"weekStart"`
	DefaultView string `json:"defaultView"`
}

type apiAgendaResponse struct {
	Items       []apiAgendaItem      `json:"items"`
	Preferences apiAgendaPreferences `json:"preferences"`
}

// agendaActorUserID : porteur utilisateur de la clé (personnelle ou créée par
// un utilisateur pour un média). Vide pour une clé média sans porteur.
func agendaActorUserID(ctx context.Context) string {
	if uid, ok := middleware.UserID(ctx); ok && uid != "" {
		return uid
	}
	if p, ok := middleware.GetPrincipal(ctx); ok && p.CreatedByUserID != nil {
		return *p.CreatedByUserID
	}
	return ""
}

func parseAgendaDueAt(raw *string) (*time.Time, error) {
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return nil, nil
	}
	t, err := time.Parse(time.RFC3339, strings.TrimSpace(*raw))
	if err != nil {
		return nil, errors.New("dueAt doit être au format ISO 8601 (RFC3339)")
	}
	utc := t.UTC()
	return &utc, nil
}

func cleanAgendaTitle(raw string) (string, error) {
	title := strings.Join(strings.Fields(raw), " ")
	if title == "" {
		return "", errors.New("Le titre est obligatoire.")
	}
	if utf8.RuneCountInString(title) > 200 {
		return "", errors.New("Le titre ne doit pas dépasser 200 caractères.")
	}
	return title, nil
}

func cleanAgendaNotes(raw *string) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	notes := strings.TrimSpace(*raw)
	if notes == "" {
		return nil, nil
	}
	if utf8.RuneCountInString(notes) > 2000 {
		return nil, errors.New("Les notes ne doivent pas dépasser 2000 caractères.")
	}
	return &notes, nil
}

func formatOptionalTime(t sql.NullTime) *string {
	if !t.Valid {
		return nil
	}
	s := t.Time.UTC().Format(time.RFC3339)
	return &s
}

// GET /v1/creator/agenda — agenda éditorial de la publication de la clé :
// articles (brouillons, programmés, publiés), idées et échéances, préférences.
func (h *Handler) apiAgenda(w http.ResponseWriter, r *http.Request) {
	publisherID, _ := middleware.PublisherID(r.Context())
	userID, _ := middleware.UserID(r.Context())
	if publisherID == "" {
		response.NotFound(w, "Publication introuvable")
		return
	}

	items := []apiAgendaItem{}

	// Articles liés au créateur (même périmètre que la liste CMS).
	aRows, err := h.pool.Query(r.Context(), `
		SELECT a.id::text, a.slug, a.title, a.status, a.published,
		       a."scheduledAt", a."createdAt", a."updatedAt"
		FROM "Article" a
		WHERE (
		    a."publisherId" = $1
		    OR ($2 <> '' AND a."authorId"::text = $2)
		    OR ($3 <> '' AND a.id IN (SELECT "A" FROM "_CoAuthors" WHERE "B"::text = $3))
		  )
		  AND (a."isClaimed" = true OR a."isAuthorSovereignCopy" = false)
		ORDER BY a."updatedAt" DESC
		LIMIT 300`, publisherID, userID, userID)
	if err != nil {
		log.Printf("[creator] agenda articles: %v", err)
		response.Internal(w)
		return
	}
	for aRows.Next() {
		var id, slug, title, status string
		var published bool
		var scheduledAt sql.NullTime
		var createdAt, updatedAt time.Time
		if err := aRows.Scan(&id, &slug, &title, &status, &published, &scheduledAt, &createdAt, &updatedAt); err != nil {
			aRows.Close()
			log.Printf("[creator] agenda articles scan: %v", err)
			response.Internal(w)
			return
		}
		it := apiAgendaItem{
			ID:     id,
			Kind:   "article",
			Title:  strings.TrimSpace(title),
			Slug:   slug,
			Status: status,
		}
		if it.Title == "" {
			it.Title = "Sans titre"
		}
		if sched := formatOptionalTime(scheduledAt); sched != nil {
			it.ScheduledAt = sched
		}
		switch {
		case status == "PUBLISHED" || published:
			it.State = "published"
			it.dateT = createdAt.UTC()
			pub := createdAt.UTC().Format(time.RFC3339)
			it.PublishedAt = &pub
		case status == "SCHEDULED" && scheduledAt.Valid:
			it.State = "scheduled"
			it.dateT = scheduledAt.Time.UTC()
		default:
			it.State = "draft"
			it.dateT = updatedAt.UTC()
		}
		it.Date = it.dateT.Format(time.RFC3339)
		items = append(items, it)
	}
	aRows.Close()
	if err := aRows.Err(); err != nil {
		log.Printf("[creator] agenda articles rows: %v", err)
		response.Internal(w)
		return
	}
	// Idées et échéances de la publication.
	eRows, err := h.pool.Query(r.Context(), `
		SELECT id, kind, title, notes, "dueAt", "createdAt", "updatedAt"
		FROM "AgendaEntry"
		WHERE "publisherId" = $1
		ORDER BY "createdAt" ASC`, publisherID)
	if err != nil {
		log.Printf("[creator] agenda entries: %v", err)
		response.Internal(w)
		return
	}
	for eRows.Next() {
		var id, kind, title string
		var notes sql.NullString
		var dueAt sql.NullTime
		var createdAt, updatedAt time.Time
		if err := eRows.Scan(&id, &kind, &title, &notes, &dueAt, &createdAt, &updatedAt); err != nil {
			eRows.Close()
			log.Printf("[creator] agenda entries scan: %v", err)
			response.Internal(w)
			return
		}
		it := apiAgendaItem{
			ID:    id,
			Kind:  kind,
			State: kind,
			Title: title,
		}
		if notes.Valid {
			v := notes.String
			it.Notes = &v
		}
		if due := formatOptionalTime(dueAt); due != nil {
			it.DueAt = due
			it.dateT = dueAt.Time.UTC()
		} else {
			it.dateT = updatedAt.UTC()
		}
		it.Date = it.dateT.Format(time.RFC3339)
		items = append(items, it)
	}
	eRows.Close()
	if err := eRows.Err(); err != nil {
		log.Printf("[creator] agenda entries rows: %v", err)
		response.Internal(w)
		return
	}

	// Tri chronologique stable (date puis id), comme l'agenda du studio.
	for i := 1; i < len(items); i++ {
		for j := i; j > 0; j-- {
			before := items[j].dateT.Before(items[j-1].dateT)
			same := items[j].dateT.Equal(items[j-1].dateT)
			if before || (same && items[j].ID < items[j-1].ID) {
				items[j-1], items[j] = items[j], items[j-1]
			}
		}
	}
	if len(items) > 400 {
		items = items[:400]
	}

	prefs := apiAgendaPreferences{
		PublisherID: publisherID,
		Timezone:    "Europe/Paris",
		WeekStart:   1,
		DefaultView: "month",
	}
	if userID != "" {
		var weekStart int
		err := h.pool.QueryRow(r.Context(), `
			SELECT "publisherId", timezone, "weekStart", "defaultView"
			FROM "AgendaPreference"
			WHERE "userId" = $1::uuid AND "publisherId" = $2`, userID, publisherID).
			Scan(&prefs.PublisherID, &prefs.Timezone, &weekStart, &prefs.DefaultView)
		if err == nil {
			prefs.WeekStart = weekStart
		} else if !errors.Is(err, pgx.ErrNoRows) {
			log.Printf("[creator] agenda preferences: %v", err)
			response.Internal(w)
			return
		}
	}

	w.Header().Set("Cache-Control", "private, no-store")
	response.OK(w, apiAgendaResponse{Items: items, Preferences: prefs})
}

type apiAgendaEntryInput struct {
	Kind  string  `json:"kind"`
	Title string  `json:"title"`
	Notes *string `json:"notes"`
	DueAt *string `json:"dueAt"`
}

// POST /v1/creator/agenda/entries — crée une idée ou une échéance.
func (h *Handler) apiAgendaEntryCreate(w http.ResponseWriter, r *http.Request) {
	publisherID, _ := middleware.PublisherID(r.Context())
	userID := agendaActorUserID(r.Context())
	if publisherID == "" {
		response.NotFound(w, "Publication introuvable")
		return
	}
	if userID == "" {
		response.BadRequest(w, "Clé API sans utilisateur porteur")
		return
	}
	var in apiAgendaEntryInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	kind := strings.TrimSpace(in.Kind)
	if kind != "idea" && kind != "deadline" {
		response.BadRequest(w, "kind invalide (idea | deadline)")
		return
	}
	title, err := cleanAgendaTitle(in.Title)
	if err != nil {
		response.BadRequest(w, err.Error())
		return
	}
	notes, err := cleanAgendaNotes(in.Notes)
	if err != nil {
		response.BadRequest(w, err.Error())
		return
	}
	dueAt, err := parseAgendaDueAt(in.DueAt)
	if err != nil {
		response.BadRequest(w, err.Error())
		return
	}
	if kind == "deadline" && dueAt == nil {
		response.BadRequest(w, "Une échéance demande une date.")
		return
	}
	duePG := pgtype.Timestamp{}
	if dueAt != nil {
		duePG = pgtype.Timestamp{Time: dueAt.UTC(), Valid: true}
	}
	var id string
	var createdAt, updatedAt time.Time
	if err := h.pool.QueryRow(r.Context(), `
		INSERT INTO "AgendaEntry" ("id", "userId", "publisherId", kind, title, notes, "dueAt", "createdAt", "updatedAt")
		VALUES (gen_random_uuid()::text, $1::uuid, $2, $3, $4, $5, $6, now(), now())
		RETURNING id, "createdAt", "updatedAt"`,
		userID, publisherID, kind, title, notes, duePG).Scan(&id, &createdAt, &updatedAt); err != nil {
		log.Printf("[creator] agenda entry create: %v", err)
		response.Internal(w)
		return
	}
	item := apiAgendaItem{
		ID:    id,
		Kind:  kind,
		State: kind,
		Title: title,
		Notes: notes,
	}
	if due := formatOptionalTime(sql.NullTime{Time: duePG.Time, Valid: duePG.Valid}); due != nil {
		item.DueAt = due
		item.dateT = duePG.Time.UTC()
	} else {
		item.dateT = updatedAt.UTC()
	}
	item.Date = item.dateT.Format(time.RFC3339)
	response.Created(w, item)
}

type apiAgendaEntryPatch struct {
	Title *string `json:"title"`
	Notes *string `json:"notes"`
	DueAt *string `json:"dueAt"`
}

// PATCH /v1/creator/agenda/entries/{id} — modifie une idée ou une échéance.
func (h *Handler) apiAgendaEntryUpdate(w http.ResponseWriter, r *http.Request) {
	publisherID, _ := middleware.PublisherID(r.Context())
	entryID := chi.URLParam(r, "id")
	if publisherID == "" {
		response.NotFound(w, "Publication introuvable")
		return
	}
	var kind, title string
	var notes sql.NullString
	var dueAt sql.NullTime
	var createdAt, updatedAt time.Time
	err := h.pool.QueryRow(r.Context(), `
		SELECT kind, title, notes, "dueAt", "createdAt", "updatedAt"
		FROM "AgendaEntry"
		WHERE id = $1 AND "publisherId" = $2`, entryID, publisherID).
		Scan(&kind, &title, &notes, &dueAt, &createdAt, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		response.NotFound(w, "Élément introuvable.")
		return
	}
	if err != nil {
		log.Printf("[creator] agenda entry read: %v", err)
		response.Internal(w)
		return
	}

	var in apiAgendaEntryPatch
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	var notesPtr *string
	if notes.Valid {
		v := notes.String
		notesPtr = &v
	}
	var dueTime *time.Time
	if dueAt.Valid {
		t := dueAt.Time.UTC()
		dueTime = &t
	}
	if in.Title != nil {
		title, err = cleanAgendaTitle(*in.Title)
		if err != nil {
			response.BadRequest(w, err.Error())
			return
		}
	}
	if in.Notes != nil {
		notesPtr, err = cleanAgendaNotes(in.Notes)
		if err != nil {
			response.BadRequest(w, err.Error())
			return
		}
	}
	if in.DueAt != nil {
		dueTime, err = parseAgendaDueAt(in.DueAt)
		if err != nil {
			response.BadRequest(w, err.Error())
			return
		}
	}
	if kind == "deadline" && dueTime == nil {
		response.BadRequest(w, "Une échéance demande une date.")
		return
	}
	notesWrite := pgtype.Text{}
	if notesPtr != nil {
		notesWrite = pgtype.Text{String: *notesPtr, Valid: true}
	}
	dueWrite := pgtype.Timestamp{}
	if dueTime != nil {
		dueWrite = pgtype.Timestamp{Time: dueTime.UTC(), Valid: true}
	}
	if err := h.pool.QueryRow(r.Context(), `
		UPDATE "AgendaEntry"
		SET title = $2, notes = $3, "dueAt" = $4, "updatedAt" = now()
		WHERE id = $1 AND "publisherId" = $5
		RETURNING "updatedAt"`, entryID, title, notesWrite, dueWrite, publisherID).Scan(&updatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.NotFound(w, "Élément introuvable.")
			return
		}
		log.Printf("[creator] agenda entry update: %v", err)
		response.Internal(w)
		return
	}
	item := apiAgendaItem{
		ID:    entryID,
		Kind:  kind,
		State: kind,
		Title: title,
		Notes: notesPtr,
	}
	if due := formatOptionalTime(sql.NullTime{Time: dueWrite.Time, Valid: dueWrite.Valid}); due != nil {
		item.DueAt = due
		item.dateT = dueWrite.Time.UTC()
	} else {
		item.dateT = updatedAt.UTC()
	}
	item.Date = item.dateT.Format(time.RFC3339)
	response.OK(w, item)
}

// DELETE /v1/creator/agenda/entries/{id} — supprime une idée ou une échéance.
func (h *Handler) apiAgendaEntryDelete(w http.ResponseWriter, r *http.Request) {
	publisherID, _ := middleware.PublisherID(r.Context())
	entryID := chi.URLParam(r, "id")
	if publisherID == "" {
		response.NotFound(w, "Publication introuvable")
		return
	}
	tag, err := h.pool.Exec(r.Context(),
		`DELETE FROM "AgendaEntry" WHERE id = $1 AND "publisherId" = $2`, entryID, publisherID)
	if err != nil {
		log.Printf("[creator] agenda entry delete: %v", err)
		response.Internal(w)
		return
	}
	if tag.RowsAffected() == 0 {
		response.NotFound(w, "Élément introuvable.")
		return
	}
	response.OK(w, map[string]bool{"deleted": true})
}

// ─── Programmation (agenda des publications) ─────────────────────────

type apiScheduleItem struct {
	ID          string          `json:"id"`
	Slug        string          `json:"slug"`
	Title       string          `json:"title"`
	Excerpt     string          `json:"excerpt"`
	Status      string          `json:"status"`
	Published   bool            `json:"published"`
	ScheduledAt string          `json:"scheduledAt"`
	PublishedAt string          `json:"publishedAt"`
	UpdatedAt   string          `json:"updatedAt"`
	Category    *apiCategoryRef `json:"category,omitempty"`
}

// GET /v1/creator/schedule — articles programmés par la publication de la clé.
// Filtres `from`/`to` (RFC3339) sur scheduledAt, pagination offset.
func (h *Handler) apiScheduleList(w http.ResponseWriter, r *http.Request) {
	publisherID, _ := middleware.PublisherID(r.Context())
	userID, _ := middleware.UserID(r.Context())
	if publisherID == "" {
		response.NotFound(w, "Publication introuvable")
		return
	}
	limit, offset := parseLimitCursor(r)
	q := r.URL.Query()

	where := apiArticlesFrom + ` AND a.status = 'SCHEDULED' AND a."scheduledAt" IS NOT NULL`
	args := []any{publisherID, userID, userID}
	add := func(fragment string, v ...any) {
		for _, val := range v {
			args = append(args, val)
			fragment = strings.Replace(fragment, "$?", "$"+itoa(len(args)), 1)
		}
		where += fragment
	}
	for _, param := range []string{"from", "to"} {
		if v := strings.TrimSpace(q.Get(param)); v != "" {
			t, err := time.Parse(time.RFC3339, v)
			if err != nil {
				response.BadRequest(w, param+" doit être au format ISO 8601 (RFC3339)")
				return
			}
			if param == "from" {
				add(` AND a."scheduledAt" >= $?`, t.UTC())
			} else {
				add(` AND a."scheduledAt" <= $?`, t.UTC())
			}
		}
	}

	rows, err := h.pool.Query(r.Context(), `
		SELECT a.id::text, a.slug, a.title, COALESCE(a.content,''), a.status, a.published,
		       a."scheduledAt", a."createdAt", a."updatedAt",
		       cat.id::text, cat.slug, cat.name
		`+where+`
		ORDER BY a."scheduledAt" ASC, a.id ASC
		LIMIT $`+itoa(len(args)+1)+` OFFSET $`+itoa(len(args)+2),
		append(args, limit+1, offset)...)
	if err != nil {
		log.Printf("[creator] schedule: %v", err)
		response.Internal(w)
		return
	}
	items := []apiScheduleItem{}
	for rows.Next() {
		var it apiScheduleItem
		var content string
		var scheduledAt, createdAt, updatedAt time.Time
		var catID, catSlug, catName sql.NullString
		if err := rows.Scan(&it.ID, &it.Slug, &it.Title, &content, &it.Status, &it.Published,
			&scheduledAt, &createdAt, &updatedAt, &catID, &catSlug, &catName); err != nil {
			rows.Close()
			log.Printf("[creator] schedule scan: %v", err)
			response.Internal(w)
			return
		}
		it.Excerpt = stripHTMLTags(content, 180)
		it.ScheduledAt = scheduledAt.UTC().Format(time.RFC3339)
		it.PublishedAt = createdAt.UTC().Format(time.RFC3339)
		it.UpdatedAt = updatedAt.UTC().Format(time.RFC3339)
		if catID.Valid {
			it.Category = &apiCategoryRef{ID: catID.String, Slug: catSlug.String, Name: catName.String}
		}
		items = append(items, it)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		log.Printf("[creator] schedule rows: %v", err)
		response.Internal(w)
		return
	}
	hasMore := len(items) > limit
	if hasMore {
		items = items[:limit]
	}
	var total int
	if err := h.pool.QueryRow(r.Context(), `SELECT COUNT(*)::int `+where, args...).Scan(&total); err != nil {
		log.Printf("[creator] schedule total: %v", err)
		response.Internal(w)
		return
	}
	nextCursor := ""
	if hasMore {
		nextCursor = itoa(offset + limit)
	}
	w.Header().Set("Cache-Control", "private, no-store")
	response.OK(w, map[string]any{
		"items":      items,
		"total":      total,
		"hasMore":    hasMore,
		"nextCursor": nextCursor,
	})
}

// ─── Statistiques créateur ────────────────────────────────────────────

type apiCreatorStatsArticles struct {
	Total     int `json:"total"`
	Published int `json:"published"`
	Drafts    int `json:"drafts"`
	Scheduled int `json:"scheduled"`
	Submitted int `json:"submitted"`
}

type apiCreatorStatsViews struct {
	Total           int `json:"total"`
	AvgDwellSeconds int `json:"avgDwellSeconds"`
}

type apiTopArticleStat struct {
	ID                   string  `json:"id"`
	Slug                 string  `json:"slug"`
	Title                string  `json:"title"`
	Status               string  `json:"status"`
	Published            bool    `json:"published"`
	PublishedAt          string  `json:"publishedAt"`
	Views                int     `json:"views"`
	AvgCompletionPercent float64 `json:"avgCompletionPercent"`
	AvgDwellSeconds      int     `json:"avgDwellSeconds"`
}

type apiCreatorStats struct {
	Period      string                      `json:"period"`
	Articles    apiCreatorStatsArticles     `json:"articles"`
	Subscribers apiSubscribersStatsResponse `json:"subscribers"`
	Views       apiCreatorStatsViews        `json:"views"`
	TopArticles []apiTopArticleStat         `json:"topArticles"`
}

func parseStatsSince(r *http.Request) (string, *time.Time, error) {
	period := strings.TrimSpace(r.URL.Query().Get("period"))
	if period == "" {
		period = "30d"
	}
	now := time.Now()
	switch period {
	case "24h":
		t := now.Add(-24 * time.Hour)
		return period, &t, nil
	case "7d":
		t := now.Add(-7 * 24 * time.Hour)
		return period, &t, nil
	case "30d":
		t := now.Add(-30 * 24 * time.Hour)
		return period, &t, nil
	case "90d":
		t := now.Add(-90 * 24 * time.Hour)
		return period, &t, nil
	case "all":
		return period, nil, nil
	default:
		return "", nil, errors.New("period invalide (24h | 7d | 30d | 90d | all)")
	}
}

// GET /v1/creator/stats?period=30d — synthèse contenu, abonnés, vues et top
// articles de la publication de la clé. Scope ANALYTICS.
func (h *Handler) apiCreatorStats(w http.ResponseWriter, r *http.Request) {
	publisherID, _ := middleware.PublisherID(r.Context())
	userID, _ := middleware.UserID(r.Context())
	if publisherID == "" {
		response.NotFound(w, "Publication introuvable")
		return
	}
	period, since, err := parseStatsSince(r)
	if err != nil {
		response.BadRequest(w, err.Error())
		return
	}
	out := apiCreatorStats{Period: period, TopArticles: []apiTopArticleStat{}}

	// Comptes d'articles par statut (même périmètre que la liste CMS).
	rows, err := h.pool.Query(r.Context(), `
		SELECT a.status, COUNT(*)::int `+apiArticlesFrom+` GROUP BY a.status`,
		publisherID, userID, userID)
	if err != nil {
		log.Printf("[creator] stats articles: %v", err)
		response.Internal(w)
		return
	}
	for rows.Next() {
		var status string
		var n int
		if err := rows.Scan(&status, &n); err != nil {
			rows.Close()
			log.Printf("[creator] stats articles scan: %v", err)
			response.Internal(w)
			return
		}
		out.Articles.Total += n
		switch status {
		case "PUBLISHED":
			out.Articles.Published = n
		case "DRAFT":
			out.Articles.Drafts = n
		case "SCHEDULED":
			out.Articles.Scheduled = n
		case "SUBMITTED":
			out.Articles.Submitted = n
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		log.Printf("[creator] stats articles rows: %v", err)
		response.Internal(w)
		return
	}

	// Abonnés (même agrégat que /v1/creator/subscribers/stats).
	if err := h.pool.QueryRow(r.Context(), `
		SELECT COUNT(*)::bigint,
		       COUNT(*) FILTER (WHERE "isActive" = true)::bigint,
		       COUNT(*) FILTER (WHERE "isActive" = true AND "isPremium" = true)::bigint
		FROM "Subscriber" WHERE "publisherId" = $1`, publisherID).
		Scan(&out.Subscribers.Total, &out.Subscribers.Active, &out.Subscribers.Premium); err != nil {
		log.Printf("[creator] stats subscribers: %v", err)
		response.Internal(w)
		return
	}

	creatorArticlesScope := `(
		a."publisherId" = $1
		OR ($2 <> '' AND a."authorId"::text = $2)
		OR ($3 <> '' AND a.id IN (SELECT "A" FROM "_CoAuthors" WHERE "B"::text = $3))
	)`

	viewArgs := []any{publisherID, userID, userID}
	viewSince := ""
	if since != nil {
		viewSince = ` AND rs."createdAt" >= $4`
		viewArgs = append(viewArgs, *since)
	}
	if err := h.pool.QueryRow(r.Context(), `
		SELECT COUNT(rs.id)::int, COALESCE(AVG(rs."dwellSeconds"), 0)::int
		FROM "Article" a
		LEFT JOIN "ReadingSession" rs ON rs."articleId" = a.id`+viewSince+`
		WHERE `+creatorArticlesScope, viewArgs...).
		Scan(&out.Views.Total, &out.Views.AvgDwellSeconds); err != nil {
		log.Printf("[creator] stats views: %v", err)
		response.Internal(w)
		return
	}

	topRows, err := h.pool.Query(r.Context(), `
		SELECT a.id::text, a.slug, a.title, a.status, a.published, a."createdAt",
		       COUNT(rs.id)::int,
		       COALESCE(AVG(rs."scrollDepth"), 0)::float8,
		       COALESCE(AVG(rs."dwellSeconds"), 0)::float8
		FROM "Article" a
		LEFT JOIN "ReadingSession" rs ON rs."articleId" = a.id`+viewSince+`
		WHERE `+creatorArticlesScope+`
		GROUP BY a.id, a.slug, a.title, a.status, a.published, a."createdAt"
		ORDER BY COUNT(rs.id) DESC, a."createdAt" DESC, a.id DESC
		LIMIT 10`, viewArgs...)
	if err != nil {
		log.Printf("[creator] stats top articles: %v", err)
		response.Internal(w)
		return
	}
	for topRows.Next() {
		var it apiTopArticleStat
		var createdAt time.Time
		var scroll, dwell float64
		if err := topRows.Scan(&it.ID, &it.Slug, &it.Title, &it.Status, &it.Published,
			&createdAt, &it.Views, &scroll, &dwell); err != nil {
			topRows.Close()
			log.Printf("[creator] stats top articles scan: %v", err)
			response.Internal(w)
			return
		}
		it.PublishedAt = createdAt.UTC().Format(time.RFC3339)
		it.AvgCompletionPercent = scroll
		it.AvgDwellSeconds = int(dwell)
		out.TopArticles = append(out.TopArticles, it)
	}
	topRows.Close()
	if err := topRows.Err(); err != nil {
		log.Printf("[creator] stats top articles rows: %v", err)
		response.Internal(w)
		return
	}

	w.Header().Set("Cache-Control", "private, no-store")
	response.OK(w, out)
}

// ─── Revenus et formules ──────────────────────────────────────────────

// GET /v1/creator/revenue — gains, soldes Stripe, versements, remboursements,
// litiges, gel éventuel et formules de la publication de la clé. Scope ANALYTICS.
func (h *Handler) apiCreatorRevenue(w http.ResponseWriter, r *http.Request) {
	publisherID, _ := middleware.PublisherID(r.Context())
	if publisherID == "" {
		response.NotFound(w, "Publication introuvable")
		return
	}
	if h.billing == nil {
		response.Error(w, http.StatusServiceUnavailable, "Revenus indisponibles")
		return
	}
	earnings, err := h.billing.CreatorEarnings(r.Context(), publisherID, h.stripe)
	if err != nil {
		log.Printf("[creator] revenue earnings: %v", err)
		response.Internal(w)
		return
	}
	tiers, err := h.billing.ListTiers(r.Context(), publisherID)
	if err != nil {
		log.Printf("[creator] revenue tiers: %v", err)
		response.Internal(w)
		return
	}
	accountID, err := h.billing.PublisherStripeAccount(r.Context(), publisherID)
	if err != nil {
		log.Printf("[creator] revenue connect account: %v", err)
		response.Internal(w)
		return
	}
	configured := h.stripe != nil && h.stripe.Configured()
	connect := map[string]any{
		"connected":        accountID != "",
		"configured":       configured,
		"chargesEnabled":   false,
		"payoutsEnabled":   false,
		"detailsSubmitted": false,
		"requirementsDue":  []string{},
	}
	if accountID != "" && configured {
		acct, err := h.stripe.GetAccount(r.Context(), accountID)
		if err != nil {
			log.Printf("[creator] revenue connect status: %v", err)
			response.Internal(w)
			return
		}
		connect["chargesEnabled"] = acct.ChargesEnabled
		connect["payoutsEnabled"] = acct.PayoutsEnabled
		connect["detailsSubmitted"] = acct.DetailsSubmitted
		connect["requirementsDue"] = acct.Requirements.CurrentlyDue
	}
	commission := 10
	if h.billing.IsPro(r.Context(), publisherID) {
		commission = 5
	}
	w.Header().Set("Cache-Control", "private, no-store")
	response.OK(w, map[string]any{
		"earnings":          earnings,
		"tiers":             tiers,
		"commissionPercent": commission,
		"connect":           connect,
	})
}

// ─── Médiathèque ──────────────────────────────────────────────────────

// GET /v1/creator/media — liste la médiathèque personnelle du porteur de la
// clé (pagination offset, filtre `q` sur l'URL et `targetType`). Scope READ.
func (h *Handler) apiMediaList(w http.ResponseWriter, r *http.Request) {
	if h.mediaAssets == nil {
		response.Error(w, http.StatusServiceUnavailable, "Médiathèque non configurée")
		return
	}
	ownerID := agendaActorUserID(r.Context())
	if ownerID == "" {
		response.Unauthorized(w, "Clé API sans utilisateur porteur")
		return
	}
	limit, offset := parseLimitCursor(r)
	items, err := h.mediaAssets.ListByOwner(r.Context(), ownerID, mediaassetsListOptions(
		r.URL.Query().Get("q"), r.URL.Query().Get("targetType"), limit, offset))
	if err != nil {
		h.writeMediaAssetError(w, err)
		return
	}
	hasMore := len(items) == limit
	nextCursor := ""
	if hasMore {
		nextCursor = itoa(offset + limit)
	}
	w.Header().Set("Cache-Control", "private, no-store")
	response.OK(w, map[string]any{
		"items":      items,
		"hasMore":    hasMore,
		"nextCursor": nextCursor,
	})
}

// ─── Newsletters ──────────────────────────────────────────────────────

type apiNewsletterIssue struct {
	ID              string  `json:"id"`
	PublisherID     string  `json:"publisherId"`
	Subject         string  `json:"subject"`
	PreviewText     *string `json:"previewText"`
	Status          string  `json:"status"`
	TotalRecipients int32   `json:"totalRecipients"`
	SentCount       int32   `json:"sentCount"`
	FailedCount     int32   `json:"failedCount"`
	CreatedAt       string  `json:"createdAt"`
	UpdatedAt       string  `json:"updatedAt"`
	SentAt          *string `json:"sentAt"`
}

// GET /v1/creator/newsletters — liste les numéros de newsletter de la
// publication de la clé (du plus récent au plus ancien). Scope READ.
func (h *Handler) apiNewslettersList(w http.ResponseWriter, r *http.Request) {
	publisherID, _ := middleware.PublisherID(r.Context())
	if publisherID == "" {
		response.NotFound(w, "Publication introuvable")
		return
	}
	limit, offset := parseLimitCursor(r)
	rows, err := h.pool.Query(r.Context(), `
		SELECT id, "publisherId", subject, "previewText", status,
		       "totalRecipients", "sentCount", "failedCount",
		       "createdAt", "updatedAt", "sentAt"
		FROM "NewsletterIssue"
		WHERE "publisherId" = $1
		ORDER BY "createdAt" DESC, id DESC
		LIMIT $2 OFFSET $3`, publisherID, limit+1, offset)
	if err != nil {
		log.Printf("[creator] newsletters: %v", err)
		response.Internal(w)
		return
	}
	items := []apiNewsletterIssue{}
	for rows.Next() {
		var it apiNewsletterIssue
		var preview sql.NullString
		var sentAt sql.NullTime
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&it.ID, &it.PublisherID, &it.Subject, &preview, &it.Status,
			&it.TotalRecipients, &it.SentCount, &it.FailedCount,
			&createdAt, &updatedAt, &sentAt); err != nil {
			rows.Close()
			log.Printf("[creator] newsletters scan: %v", err)
			response.Internal(w)
			return
		}
		if preview.Valid {
			v := preview.String
			it.PreviewText = &v
		}
		it.CreatedAt = createdAt.UTC().Format(time.RFC3339)
		it.UpdatedAt = updatedAt.UTC().Format(time.RFC3339)
		if sent := formatOptionalTime(sentAt); sent != nil {
			it.SentAt = sent
		}
		items = append(items, it)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		log.Printf("[creator] newsletters rows: %v", err)
		response.Internal(w)
		return
	}
	hasMore := len(items) > limit
	if hasMore {
		items = items[:limit]
	}
	var total int
	if err := h.pool.QueryRow(r.Context(),
		`SELECT COUNT(*)::int FROM "NewsletterIssue" WHERE "publisherId" = $1`, publisherID).Scan(&total); err != nil {
		log.Printf("[creator] newsletters total: %v", err)
		response.Internal(w)
		return
	}
	nextCursor := ""
	if hasMore {
		nextCursor = itoa(offset + limit)
	}
	w.Header().Set("Cache-Control", "private, no-store")
	response.OK(w, map[string]any{
		"items":      items,
		"total":      total,
		"hasMore":    hasMore,
		"nextCursor": nextCursor,
	})
}

// GET /v1/creator/newsletters/stats — clics suivis des e-mails de la
// publication (newsletters et parutions d'articles). Scope ANALYTICS.
func (h *Handler) apiNewsletterStats(w http.ResponseWriter, r *http.Request) {
	publisherID, _ := middleware.PublisherID(r.Context())
	if publisherID == "" {
		response.NotFound(w, "Publication introuvable")
		return
	}
	stats, err := emailtrack.PublisherClickStats(r.Context(), h.pool, publisherID)
	if err != nil {
		log.Printf("[creator] newsletter stats: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, stats)
}
