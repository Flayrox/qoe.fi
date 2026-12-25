// Package agenda — agenda éditorial du studio : préférences serveur, idées
// et échéances, et agrégation des articles, pensées et entrées datées.
//
// La programmation elle-même reste portée par les modules existants :
// `articles.Schedule` (worker `scheduled_publisher`) et `posts.ScheduleThought`
// (filtre `scheduledAt <= now()` du fil). L'agenda ne fait que lire et
// classifier ces éléments (brouillon, programmé, publié, idée, échéance).
package agenda

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	defaultTimezone    = "Europe/Paris"
	defaultWeekStart   = 1
	defaultDefaultView = "month"
	maxTitleRunes      = 200
	maxNotesRunes      = 2000
	maxAgendaItems     = 400
)

var (
	// ErrNotFound signale un élément inexistant ou hors du champ d'accès.
	ErrNotFound = errors.New("introuvable")
	// ErrForbidden signale une publication non accessible par l'utilisateur.
	ErrForbidden = errors.New("accès refusé")
)

// InputError porte un message de validation destiné à l'appelant (HTTP 400).
type InputError struct {
	Message string
}

func (e *InputError) Error() string { return e.Message }

func invalid(format string, args ...any) error {
	return &InputError{Message: fmt.Sprintf(format, args...)}
}

// Preferences — réglages d'agenda par utilisateur et publication.
type Preferences struct {
	PublisherID string `json:"publisherId,omitempty"`
	Timezone    string `json:"timezone"`
	WeekStart   int    `json:"weekStart"`
	DefaultView string `json:"defaultView"`
}

// PreferencesPatch — mise à jour partielle des préférences.
type PreferencesPatch struct {
	PublisherID string  `json:"publisherId"`
	Timezone    *string `json:"timezone"`
	WeekStart   *int    `json:"weekStart"`
	DefaultView *string `json:"defaultView"`
}

// Publication — publication accessible pour le filtre de l'agenda.
type Publication struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Type string `json:"type"`
}

// Item — élément daté de l'agenda (article, pensée, idée ou échéance).
type Item struct {
	ID            string     `json:"id"`
	Kind          string     `json:"kind"`
	State         string     `json:"state"`
	Title         string     `json:"title"`
	Excerpt       string     `json:"excerpt,omitempty"`
	Date          time.Time  `json:"date"`
	ScheduledAt   *time.Time `json:"scheduledAt,omitempty"`
	PublishedAt   *time.Time `json:"publishedAt,omitempty"`
	CreatedAt     time.Time  `json:"createdAt"`
	UpdatedAt     time.Time  `json:"updatedAt"`
	PublisherID   string     `json:"publisherId"`
	PublisherName string     `json:"publisherName"`
	PublisherType string     `json:"publisherType"`
	Status        string     `json:"status,omitempty"`
	Notes         *string    `json:"notes,omitempty"`
	DueAt         *time.Time `json:"dueAt,omitempty"`
}

// Response — charge complète de l'écran agenda.
type Response struct {
	Items        []Item        `json:"items"`
	Publications []Publication `json:"publications"`
	Preferences  Preferences   `json:"preferences"`
}

// EntryInput — création d'une idée ou d'une échéance.
type EntryInput struct {
	PublisherID string  `json:"publisherId"`
	Kind        string  `json:"kind"`
	Title       string  `json:"title"`
	Notes       *string `json:"notes"`
	DueAt       *string `json:"dueAt"`
}

// EntryPatch — modification d'une idée ou d'une échéance.
type EntryPatch struct {
	Title *string `json:"title"`
	Notes *string `json:"notes"`
	DueAt *string `json:"dueAt"`
}

// Service porte la lecture et l'écriture de l'agenda.
type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

func validUUID(id string) bool {
	_, err := uuid.Parse(id)
	return err == nil
}

func textFromPG(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	v := t.String
	return &v
}

func timeFromPG(t pgtype.Timestamp) *time.Time {
	if !t.Valid {
		return nil
	}
	v := t.Time.UTC()
	return &v
}

func utcPtr(t time.Time) *time.Time {
	v := t.UTC()
	return &v
}

// canAccess vérifie que l'utilisateur possède la publication (personnelle)
// ou en est membre actif (média).
func (s *Service) canAccess(ctx context.Context, userID, publisherID string) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM "Publisher" p
			WHERE p.id = $2
			  AND (
				p.id = (SELECT u."publisherId" FROM "User" u WHERE u.id = $1::uuid)
				OR EXISTS (
					SELECT 1 FROM "Media" m
					JOIN "MediaMember" mm ON mm."mediaId" = m.id
					WHERE m."publisherId" = p.id
					  AND mm."userId" = $1::uuid
					  AND mm."status" = 'active'
				)
			  )
		)`, userID, publisherID).Scan(&ok)
	return ok, err
}

func (s *Service) personalPublisherID(ctx context.Context, userID string) (string, error) {
	var id string
	err := s.pool.QueryRow(ctx,
		`SELECT COALESCE("publisherId", '') FROM "User" WHERE id = $1::uuid`, userID).Scan(&id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrForbidden
		}
		return "", err
	}
	return id, nil
}

// resolvePublisher résout la publication cible (ou la publication personnelle
// si vide) et vérifie le droit d'accès. Une publication inaccessible répond
// ErrNotFound pour ne pas révéler son existence.
func (s *Service) resolvePublisher(ctx context.Context, userID, requested string) (string, error) {
	if userID == "" || !validUUID(userID) {
		return "", ErrForbidden
	}
	publisherID := strings.TrimSpace(requested)
	if publisherID == "" {
		personal, err := s.personalPublisherID(ctx, userID)
		if err != nil {
			return "", err
		}
		publisherID = personal
	}
	if publisherID == "" {
		return "", ErrNotFound
	}
	ok, err := s.canAccess(ctx, userID, publisherID)
	if err != nil {
		return "", err
	}
	if !ok {
		return "", ErrNotFound
	}
	return publisherID, nil
}

func (s *Service) listPublications(ctx context.Context, userID string) ([]Publication, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT p.id, p.name, p.type::text
		FROM "Publisher" p
		WHERE p.id = (SELECT u."publisherId" FROM "User" u WHERE u.id = $1::uuid)
		   OR EXISTS (
				SELECT 1 FROM "Media" m
				JOIN "MediaMember" mm ON mm."mediaId" = m.id
				WHERE m."publisherId" = p.id
				  AND mm."userId" = $1::uuid
				  AND mm."status" = 'active'
		   )
		ORDER BY (p.id = (SELECT u."publisherId" FROM "User" u WHERE u.id = $1::uuid)) DESC, p.name ASC`,
		userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]Publication, 0)
	for rows.Next() {
		var p Publication
		if err := rows.Scan(&p.ID, &p.Name, &p.Type); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Service) publisherInfo(ctx context.Context, publisherID string) (name, typ string, err error) {
	err = s.pool.QueryRow(ctx,
		`SELECT name, type::text FROM "Publisher" WHERE id = $1`, publisherID).Scan(&name, &typ)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", ErrNotFound
	}
	return name, typ, err
}

func defaultPreferences(publisherID string) Preferences {
	return Preferences{
		PublisherID: publisherID,
		Timezone:    defaultTimezone,
		WeekStart:   defaultWeekStart,
		DefaultView: defaultDefaultView,
	}
}

func validTimezone(value string) bool {
	value = strings.TrimSpace(value)
	if value == "" || len(value) > 64 {
		return false
	}
	_, err := time.LoadLocation(value)
	return err == nil
}

func (s *Service) readPreferences(ctx context.Context, userID, publisherID string) (Preferences, error) {
	prefs := defaultPreferences(publisherID)
	var weekStart int
	err := s.pool.QueryRow(ctx, `
		SELECT "publisherId", timezone, "weekStart", "defaultView"
		FROM "AgendaPreference"
		WHERE "userId" = $1::uuid AND "publisherId" = $2`,
		userID, publisherID).Scan(&prefs.PublisherID, &prefs.Timezone, &weekStart, &prefs.DefaultView)
	if errors.Is(err, pgx.ErrNoRows) {
		return prefs, nil
	}
	if err != nil {
		return Preferences{}, err
	}
	prefs.WeekStart = weekStart
	return prefs, nil
}

// GetPreferences retourne les préférences d'agenda pour la publication cible.
func (s *Service) GetPreferences(ctx context.Context, userID, publisherID string) (Preferences, error) {
	resolved, err := s.resolvePublisher(ctx, userID, publisherID)
	if err != nil {
		return Preferences{}, err
	}
	return s.readPreferences(ctx, userID, resolved)
}

// UpdatePreferences valide puis enregistre les préférences (upsert).
func (s *Service) UpdatePreferences(ctx context.Context, userID string, in PreferencesPatch) (Preferences, error) {
	resolved, err := s.resolvePublisher(ctx, userID, in.PublisherID)
	if err != nil {
		return Preferences{}, err
	}
	prefs, err := s.readPreferences(ctx, userID, resolved)
	if err != nil {
		return Preferences{}, err
	}
	if in.Timezone != nil {
		tz := strings.TrimSpace(*in.Timezone)
		if !validTimezone(tz) {
			return Preferences{}, invalid("Fuseau horaire invalide.")
		}
		prefs.Timezone = tz
	}
	if in.WeekStart != nil {
		switch *in.WeekStart {
		case 0, 1, 6:
			prefs.WeekStart = *in.WeekStart
		default:
			return Preferences{}, invalid("Jour de début de semaine invalide (0, 1 ou 6).")
		}
	}
	if in.DefaultView != nil {
		view := strings.TrimSpace(*in.DefaultView)
		if view != "month" && view != "week" {
			return Preferences{}, invalid("Vue d'agenda invalide (month ou week).")
		}
		prefs.DefaultView = view
	}
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO "AgendaPreference" ("id", "userId", "publisherId", timezone, "weekStart", "defaultView", "createdAt", "updatedAt")
		VALUES (gen_random_uuid()::text, $1::uuid, $2, $3, $4, $5, now(), now())
		ON CONFLICT ("userId", "publisherId") DO UPDATE
		SET timezone = EXCLUDED.timezone,
		    "weekStart" = EXCLUDED."weekStart",
		    "defaultView" = EXCLUDED."defaultView",
		    "updatedAt" = now()`,
		userID, resolved, prefs.Timezone, prefs.WeekStart, prefs.DefaultView); err != nil {
		return Preferences{}, err
	}
	prefs.PublisherID = resolved
	return prefs, nil
}

func (s *Service) articleItems(ctx context.Context, publisherID string, pub Publication) ([]Item, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT a.id, a.title, a.status, a.published, a."scheduledAt", a."createdAt", a."updatedAt",
		       COALESCE((
				   SELECT MAX(ev."createdAt") FROM "ArticleEvent" ev
				   WHERE ev."articleId" = a.id AND ev.type IN ('PUBLISHED', 'SCHEDULED_PUBLISHED')
			   ), a."updatedAt") AS "publishedAt"
		FROM "Article" a
		WHERE a."publisherId" = $1
		ORDER BY a."updatedAt" DESC
		LIMIT $2`, publisherID, maxAgendaItems)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	now := time.Now().UTC()
	items := make([]Item, 0)
	for rows.Next() {
		var (
			id, title, status string
			published         bool
			scheduledAt       pgtype.Timestamp
			createdAt         time.Time
			updatedAt         time.Time
			publishedAt       time.Time
		)
		if err := rows.Scan(&id, &title, &status, &published, &scheduledAt, &createdAt, &updatedAt, &publishedAt); err != nil {
			return nil, err
		}
		item := Item{
			ID:            id,
			Kind:          "article",
			Title:         strings.TrimSpace(title),
			CreatedAt:     createdAt.UTC(),
			UpdatedAt:     updatedAt.UTC(),
			PublisherID:   pub.ID,
			PublisherName: pub.Name,
			PublisherType: pub.Type,
			Status:        status,
		}
		if item.Title == "" {
			item.Title = "Sans titre"
		}
		if sched := timeFromPG(scheduledAt); sched != nil {
			item.ScheduledAt = sched
		}
		switch {
		case status == "PUBLISHED" || published:
			item.State = "published"
			item.Date = publishedAt.UTC()
			item.PublishedAt = utcPtr(publishedAt)
		case status == "SCHEDULED" && item.ScheduledAt != nil:
			item.State = "scheduled"
			item.Date = item.ScheduledAt.UTC()
			if item.ScheduledAt.After(now) {
				// programmation active
			}
		default:
			item.State = "draft"
			item.Date = item.UpdatedAt
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func collapseWhitespace(s string) string {
	return strings.Join(strings.Fields(s), " ")
}

func truncateRunes(s string, max int) string {
	if utf8.RuneCountInString(s) <= max {
		return s
	}
	runes := []rune(s)
	return strings.TrimSpace(string(runes[:max])) + "…"
}

func (s *Service) thoughtItems(ctx context.Context, userID string, pub Publication) ([]Item, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT p.id, p.content, p."isDraft", p."scheduledAt", p."createdAt", p."updatedAt"
		FROM "Post" p
		WHERE p."authorId" = $1::uuid
		  AND p."parentId" IS NULL
		  AND p."deletedAt" IS NULL
		  AND p."isHiddenByModerator" = false
		  AND p."isHiddenByAuthor" = false
		ORDER BY p."updatedAt" DESC
		LIMIT $2`, userID, maxAgendaItems)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	now := time.Now().UTC()
	items := make([]Item, 0)
	for rows.Next() {
		var (
			id, content string
			isDraft     bool
			scheduledAt pgtype.Timestamp
			createdAt   time.Time
			updatedAt   time.Time
		)
		if err := rows.Scan(&id, &content, &isDraft, &scheduledAt, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		clean := strings.TrimSpace(content)
		title := collapseWhitespace(clean)
		if title == "" {
			title = "Pensée"
		}
		item := Item{
			ID:            id,
			Kind:          "thought",
			Title:         truncateRunes(title, 120),
			Excerpt:       truncateRunes(clean, 500),
			CreatedAt:     createdAt.UTC(),
			UpdatedAt:     updatedAt.UTC(),
			PublisherID:   pub.ID,
			PublisherName: pub.Name,
			PublisherType: pub.Type,
		}
		if isDraft {
			item.State = "draft"
			item.Date = item.UpdatedAt
			item.Status = "DRAFT"
			if sched := timeFromPG(scheduledAt); sched != nil {
				item.ScheduledAt = sched
			}
		} else if sched := timeFromPG(scheduledAt); sched != nil && sched.After(now) {
			item.State = "scheduled"
			item.Date = sched.UTC()
			item.ScheduledAt = sched
			item.Status = "SCHEDULED"
		} else if sched != nil {
			// Pensée programmée dont l'échéance est passée : le fil la publie
			// automatiquement (filtre scheduledAt <= now()).
			item.State = "published"
			item.Date = sched.UTC()
			item.PublishedAt = sched
			item.Status = "PUBLISHED"
		} else {
			item.State = "published"
			item.Date = item.UpdatedAt
			item.PublishedAt = utcPtr(item.UpdatedAt)
			item.Status = "PUBLISHED"
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Service) entryItems(ctx context.Context, publisherID string, pub Publication) ([]Item, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, kind, title, notes, "dueAt", "createdAt", "updatedAt"
		FROM "AgendaEntry"
		WHERE "publisherId" = $1
		ORDER BY "createdAt" ASC`, publisherID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]Item, 0)
	for rows.Next() {
		var (
			id, kind, title string
			notes           pgtype.Text
			dueAt           pgtype.Timestamp
			createdAt       time.Time
			updatedAt       time.Time
		)
		if err := rows.Scan(&id, &kind, &title, &notes, &dueAt, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		item := Item{
			ID:            id,
			Kind:          kind,
			State:         kind,
			Title:         title,
			Notes:         textFromPG(notes),
			CreatedAt:     createdAt.UTC(),
			UpdatedAt:     updatedAt.UTC(),
			PublisherID:   pub.ID,
			PublisherName: pub.Name,
			PublisherType: pub.Type,
		}
		if due := timeFromPG(dueAt); due != nil {
			item.DueAt = due
			item.Date = due.UTC()
		} else {
			item.Date = item.UpdatedAt
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

// GetAgenda agrège les articles de la publication, les pensées de l'auteur
// (sur sa publication personnelle), les idées/échéances et les préférences.
func (s *Service) GetAgenda(ctx context.Context, userID, publisherID string) (*Response, error) {
	resolved, err := s.resolvePublisher(ctx, userID, publisherID)
	if err != nil {
		return nil, err
	}
	personalID, err := s.personalPublisherID(ctx, userID)
	if err != nil {
		return nil, err
	}
	pubs, err := s.listPublications(ctx, userID)
	if err != nil {
		return nil, err
	}
	prefs, err := s.readPreferences(ctx, userID, resolved)
	if err != nil {
		return nil, err
	}

	var target *Publication
	for i := range pubs {
		if pubs[i].ID == resolved {
			target = &pubs[i]
			break
		}
	}
	if target == nil {
		name, typ, err := s.publisherInfo(ctx, resolved)
		if err != nil {
			return nil, err
		}
		target = &Publication{ID: resolved, Name: name, Type: typ}
	}

	items := make([]Item, 0)
	articles, err := s.articleItems(ctx, resolved, *target)
	if err != nil {
		return nil, err
	}
	items = append(items, articles...)

	if resolved == personalID {
		thoughts, err := s.thoughtItems(ctx, userID, *target)
		if err != nil {
			return nil, err
		}
		items = append(items, thoughts...)
	}

	entries, err := s.entryItems(ctx, resolved, *target)
	if err != nil {
		return nil, err
	}
	items = append(items, entries...)

	sort.SliceStable(items, func(i, j int) bool {
		if items[i].Date.Equal(items[j].Date) {
			return items[i].ID < items[j].ID
		}
		return items[i].Date.Before(items[j].Date)
	})
	if len(items) > maxAgendaItems {
		items = items[:maxAgendaItems]
	}

	return &Response{Items: items, Publications: pubs, Preferences: prefs}, nil
}

func cleanTitle(raw string) (string, error) {
	title := strings.TrimSpace(collapseWhitespace(raw))
	if title == "" {
		return "", invalid("Le titre est obligatoire.")
	}
	if utf8.RuneCountInString(title) > maxTitleRunes {
		return "", invalid("Le titre ne doit pas dépasser %d caractères.", maxTitleRunes)
	}
	return title, nil
}

func cleanNotes(raw *string) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	notes := strings.TrimSpace(*raw)
	if notes == "" {
		return nil, nil
	}
	if utf8.RuneCountInString(notes) > maxNotesRunes {
		return nil, invalid("Les notes ne doivent pas dépasser %d caractères.", maxNotesRunes)
	}
	return &notes, nil
}

func parseDueAt(raw *string) (*time.Time, error) {
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return nil, nil
	}
	parsed, err := time.Parse(time.RFC3339, strings.TrimSpace(*raw))
	if err != nil {
		return nil, invalid("Date d'échéance invalide (format RFC3339 attendu).")
	}
	utc := parsed.UTC()
	return &utc, nil
}

func (s *Service) getEntry(ctx context.Context, entryID string) (id, publisherID, kind, title string, notes pgtype.Text, dueAt pgtype.Timestamp, createdAt, updatedAt time.Time, err error) {
	err = s.pool.QueryRow(ctx, `
		SELECT id, "publisherId", kind, title, notes, "dueAt", "createdAt", "updatedAt"
		FROM "AgendaEntry" WHERE id = $1`, entryID).
		Scan(&id, &publisherID, &kind, &title, &notes, &dueAt, &createdAt, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", "", "", pgtype.Text{}, pgtype.Timestamp{}, time.Time{}, time.Time{}, ErrNotFound
	}
	return
}

func entryToItem(id, kind, title string, notes pgtype.Text, dueAt *time.Time, createdAt, updatedAt time.Time, pub Publication) Item {
	item := Item{
		ID:            id,
		Kind:          kind,
		State:         kind,
		Title:         title,
		Notes:         textFromPG(notes),
		CreatedAt:     createdAt.UTC(),
		UpdatedAt:     updatedAt.UTC(),
		PublisherID:   pub.ID,
		PublisherName: pub.Name,
		PublisherType: pub.Type,
	}
	if dueAt != nil {
		item.DueAt = utcPtr(*dueAt)
		item.Date = dueAt.UTC()
	} else {
		item.Date = item.UpdatedAt
	}
	return item
}

// CreateEntry crée une idée ou une échéance dans l'agenda de la publication.
func (s *Service) CreateEntry(ctx context.Context, userID string, in EntryInput) (*Item, error) {
	publisherID, err := s.resolvePublisher(ctx, userID, in.PublisherID)
	if err != nil {
		return nil, err
	}
	kind := strings.TrimSpace(in.Kind)
	if kind != "idea" && kind != "deadline" {
		return nil, invalid("Type d'entrée invalide (idea ou deadline).")
	}
	title, err := cleanTitle(in.Title)
	if err != nil {
		return nil, err
	}
	notes, err := cleanNotes(in.Notes)
	if err != nil {
		return nil, err
	}
	dueAt, err := parseDueAt(in.DueAt)
	if err != nil {
		return nil, err
	}
	if kind == "deadline" && dueAt == nil {
		return nil, invalid("Une échéance demande une date.")
	}
	duePG := pgtype.Timestamp{}
	if dueAt != nil {
		duePG = pgtype.Timestamp{Time: dueAt.UTC(), Valid: true}
	}
	var id string
	var createdAt, updatedAt time.Time
	if err := s.pool.QueryRow(ctx, `
		INSERT INTO "AgendaEntry" ("id", "userId", "publisherId", kind, title, notes, "dueAt", "createdAt", "updatedAt")
		VALUES (gen_random_uuid()::text, $1::uuid, $2, $3, $4, $5, $6, now(), now())
		RETURNING id, "createdAt", "updatedAt"`,
		userID, publisherID, kind, title, notes, duePG).Scan(&id, &createdAt, &updatedAt); err != nil {
		return nil, err
	}
	name, typ, err := s.publisherInfo(ctx, publisherID)
	if err != nil {
		return nil, err
	}
	item := entryToItem(id, kind, title, pgtype.Text{String: deref(notes), Valid: notes != nil}, dueAt, createdAt, updatedAt, Publication{ID: publisherID, Name: name, Type: typ})
	return &item, nil
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// UpdateEntry modifie le titre, les notes ou l'échéance d'une entrée.
func (s *Service) UpdateEntry(ctx context.Context, userID, entryID string, in EntryPatch) (*Item, error) {
	id, publisherID, kind, title, notesPG, duePG, createdAt, updatedAt, err := s.getEntry(ctx, entryID)
	if err != nil {
		return nil, err
	}
	ok, err := s.canAccess(ctx, userID, publisherID)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, ErrNotFound
	}
	notes := textFromPG(notesPG)
	dueAt := timeFromPG(duePG)

	if in.Title != nil {
		title, err = cleanTitle(*in.Title)
		if err != nil {
			return nil, err
		}
	}
	if in.Notes != nil {
		notes, err = cleanNotes(in.Notes)
		if err != nil {
			return nil, err
		}
	}
	if in.DueAt != nil {
		dueAt, err = parseDueAt(in.DueAt)
		if err != nil {
			return nil, err
		}
	}
	if kind == "deadline" && dueAt == nil {
		return nil, invalid("Une échéance demande une date.")
	}
	dueWrite := pgtype.Timestamp{}
	if dueAt != nil {
		dueWrite = pgtype.Timestamp{Time: dueAt.UTC(), Valid: true}
	}
	notesWrite := pgtype.Text{}
	if notes != nil {
		notesWrite = pgtype.Text{String: *notes, Valid: true}
	}
	if err := s.pool.QueryRow(ctx, `
		UPDATE "AgendaEntry"
		SET title = $2, notes = $3, "dueAt" = $4, "updatedAt" = now()
		WHERE id = $1
		RETURNING "updatedAt"`, id, title, notesWrite, dueWrite).Scan(&updatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	name, typ, err := s.publisherInfo(ctx, publisherID)
	if err != nil {
		return nil, err
	}
	item := entryToItem(id, kind, title, notesWrite, dueAt, createdAt, updatedAt, Publication{ID: publisherID, Name: name, Type: typ})
	return &item, nil
}

// DeleteEntry supprime une idée ou une échéance de la publication.
func (s *Service) DeleteEntry(ctx context.Context, userID, entryID string) error {
	_, publisherID, _, _, _, _, _, _, err := s.getEntry(ctx, entryID)
	if err != nil {
		return err
	}
	ok, err := s.canAccess(ctx, userID, publisherID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrNotFound
	}
	_, err = s.pool.Exec(ctx, `DELETE FROM "AgendaEntry" WHERE id = $1`, entryID)
	return err
}
