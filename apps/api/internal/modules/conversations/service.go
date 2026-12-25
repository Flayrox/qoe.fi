// Package conversations — messagerie directe (DMs).
//
// Tranche 1 : conversations directes à 2 participants. Le modèle supporte
// les groupes futurs (type sur Conversation, N membres), seule la création
// déterministe (directKey « minId:maxId ») est propre au cas direct.
//
// Lecture : chaque membre a son lastReadAt (ConversationMember) ; un message
// est « non lu » s'il est postérieur. La remontée des nouveaux messages se
// fait par polling (GET messages?after=) — le temps réel (Supabase Realtime
// ou SSE) est une tranche ultérieure.
package conversations

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/url"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	db "github.com/qoefi/api/internal/database"
)

// Erreurs métier (mappées en HTTP par le handler).
var (
	ErrNotFound              = errors.New("conversation introuvable")
	ErrParticipantMissing    = errors.New("participant introuvable")
	ErrSelfDirect            = errors.New("impossible de se messager soi-même")
	ErrBlocked               = errors.New("conversation bloquée")
	ErrConversationRateLimit = errors.New("Limite de création de conversations atteinte (15 max par heure). Veuillez patienter.")
	ErrMessageRateLimit      = errors.New("Vous envoyez des messages trop rapidement. Veuillez patienter un instant.")
	ErrDuplicateMessage      = errors.New("Message identique envoyé récemment.")
	// ErrInvalidAttachment : URL de pièce jointe refusée (schéma, hôte, taille).
	ErrInvalidAttachment = errors.New("pièce jointe invalide")
)

const maxContentRunes = 2000

// Participant est l'autre utilisateur d'une conversation directe.
type Participant struct {
	ID          string  `json:"id"`
	Name        *string `json:"name"`
	Username    *string `json:"username"`
	LogoURL     *string `json:"logoUrl"`
	IsCertified bool    `json:"isCertified"`
}

// LastMessage est le dernier message d'une conversation (aperçu liste).
type LastMessage struct {
	ID        string `json:"id"`
	Content   string `json:"content"`
	SenderID  string `json:"senderId"`
	CreatedAt string `json:"createdAt"`
}

// Conversation est la forme API d'une conversation directe.
type Conversation struct {
	ID          string       `json:"id"`
	Participant Participant  `json:"participant"`
	UnreadCount int          `json:"unreadCount"`
	LastReadAt  *string      `json:"lastReadAt"`
	LastMessage *LastMessage `json:"lastMessage,omitempty"`
	CreatedAt   string       `json:"createdAt"`
}

// Message est la forme API d'un message.
type Message struct {
	ID            string  `json:"id"`
	SenderID      string  `json:"senderId"`
	Content       string  `json:"content"`
	AttachmentURL *string `json:"attachmentUrl,omitempty"`
	CreatedAt     string  `json:"createdAt"`
	// Seq est l'ordre total d'insertion : deux messages de la même
	// milliseconde restent ordonnés de façon stable (L46).
	Seq int64 `json:"seq"`
}

// MessagePage est une page de messages (ascendants) + hasMore pour la
// pagination arrière par curseur.
type MessagePage struct {
	Messages []Message `json:"messages"`
	HasMore  bool      `json:"hasMore"`
	// NextCursor est le curseur total (seq du plus ancien message de la page)
	// à repasser pour obtenir la page suivante, sans doublon ni trou.
	NextCursor *int64 `json:"nextCursor,omitempty"`
}

// Service expose les opérations de messagerie.
type Service struct {
	pool *pgxpool.Pool
	q    *db.Queries
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool, q: db.New(pool)}
}

// directKey construit la clé déterministe d'une conversation directe :
// les deux ids triés, séparés par « : » — UNE conversation par paire.
func directKey(a, b string) string {
	pair := []string{a, b}
	sort.Strings(pair)
	return pair[0] + ":" + pair[1]
}

// IsFollower indique si followerID suit la publication personnelle de publisherOwnerID.
func (s *Service) IsFollower(ctx context.Context, followerID, publisherOwnerID string) bool {
	if s == nil || s.pool == nil || followerID == "" || publisherOwnerID == "" {
		return false
	}
	var exists bool
	err := s.pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1
			FROM "Follows" f
			JOIN "User" u ON u."publisherId" = f."publisherId"
			WHERE f."readerId" = $1 AND u.id = $2
		)
	`, toUUID(followerID), toUUID(publisherOwnerID)).Scan(&exists)
	return err == nil && exists
}

// CreateDirect crée (ou récupère) la conversation directe entre l'utilisateur
// et le participant. Vérifie l'existence du participant et les blocages
// mutuels. Idempotent : deux appels concurrents ne créent qu'une ligne.
func (s *Service) CreateDirect(ctx context.Context, userID, participantID string) (*Conversation, error) {
	if participantID == "" {
		return nil, ErrParticipantMissing
	}
	if participantID == userID {
		return nil, ErrSelfDirect
	}
	if s == nil || s.pool == nil {
		return nil, ErrNotFound
	}

	key := directKey(userID, participantID)

	// Conversation déjà existante : la rouvrir ne crée rien, le plafond
	// anti-spam de création ne s'y applique donc pas (il bloquait sinon tout
	// fil existant dès 15 conversations rejointes dans l'heure).
	existing, err := s.q.GetConversationByDirectKey(ctx, pgtype.Text{String: key, Valid: true})
	if err == nil {
		if err := s.ensureMembers(ctx, existing, userID, participantID); err != nil {
			return nil, err
		}
		return s.Get(ctx, userID, existing)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}

	// Anti-spam : limitation du nombre de nouvelles conversations directes initiées (15 max par heure)
	var recentConvsCount int
	if err := s.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM "ConversationMember" cm
		JOIN "Conversation" c ON c.id = cm."conversationId"
		WHERE cm."userId" = $1 AND c."createdAt" > now() - INTERVAL '1 hour'
	`, toUUID(userID)).Scan(&recentConvsCount); err != nil {
		return nil, fmt.Errorf("compteur de conversations: %w", err)
	}
	if recentConvsCount >= 15 {
		return nil, ErrConversationRateLimit
	}

	exists, err := s.q.UserExists(ctx, participantID)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, ErrParticipantMissing
	}
	blocked, err := s.q.AreUsersBlocked(ctx, db.AreUsersBlockedParams{
		CreatorId: toUUID(userID),
		ReaderId:  toUUID(participantID),
	})
	if err != nil {
		return nil, err
	}
	if blocked {
		return nil, ErrBlocked
	}

	var convID string

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback(ctx) //nolint:errcheck // rollback silencieux après commit

	tq := db.New(tx)

	// ON CONFLICT DO NOTHING : une conversation déjà existante ne renvoie
	// AUCUNE ligne (ErrNoRows) — on retombe alors sur la recherche par clé.
	id, err := tq.InsertDirectConversation(ctx, pgtype.Text{String: key, Valid: true})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	if errors.Is(err, pgx.ErrNoRows) {
		id, err = tq.GetConversationByDirectKey(ctx, pgtype.Text{String: key, Valid: true})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, ErrNotFound
			}
			return nil, err
		}
	}
	convID = id

	// Membres (idempotent : un membre manquant est ré-ajouté).
	if err := tq.UpsertConversationMember(ctx, db.UpsertConversationMemberParams{
		ConversationId: convID,
		UserId:         toUUID(userID),
	}); err != nil {
		return nil, err
	}
	if err := tq.UpsertConversationMember(ctx, db.UpsertConversationMemberParams{
		ConversationId: convID,
		UserId:         toUUID(participantID),
	}); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit: %w", err)
	}

	return s.Get(ctx, userID, convID)
}

// ensureMembers garantit la présence des deux participants (conversation
// existante : réparation idempotente, hors transaction).
func (s *Service) ensureMembers(ctx context.Context, convID, userID, participantID string) error {
	for _, uid := range []string{userID, participantID} {
		if err := s.q.UpsertConversationMember(ctx, db.UpsertConversationMemberParams{
			ConversationId: convID,
			UserId:         toUUID(uid),
		}); err != nil {
			return err
		}
	}
	return nil
}

// List retourne les conversations de l'utilisateur, triées par activité.
func (s *Service) List(ctx context.Context, userID string, limit int) ([]Conversation, error) {
	if s == nil || s.pool == nil {
		return []Conversation{}, nil
	}
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	rows, err := s.q.ListConversationsForUser(ctx, db.ListConversationsForUserParams{
		UserId: toUUID(userID),
		Limit:  int32(limit),
	})
	if err != nil {
		return nil, err
	}
	out := make([]Conversation, 0, len(rows))
	for i := range rows {
		out = append(out, conversationFromRow(&rows[i]))
	}
	return out, nil
}

// Get retourne une conversation si l'utilisateur en est membre.
func (s *Service) Get(ctx context.Context, userID, convID string) (*Conversation, error) {
	if s == nil || s.pool == nil {
		return nil, ErrNotFound
	}
	row, err := s.q.GetConversationForUser(ctx, db.GetConversationForUserParams{
		UserId: toUUID(userID),
		ID:     convID,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	conv := conversationDetailFromRow(&row)
	return &conv, nil
}

// UnreadCount retourne le nombre de conversations avec des non-lus (badge).
func (s *Service) UnreadCount(ctx context.Context, userID string) (int, error) {
	if s == nil || s.pool == nil {
		return 0, nil
	}
	n, err := s.q.CountUnreadConversations(ctx, toUUID(userID))
	return int(n), err
}

// ListMessages retourne la page de messages (ascendants) strictement
// antérieurs au curseur `before` (RFC3339, exclusif ; nil = depuis le début).
func (s *Service) ListMessages(ctx context.Context, userID, convID string, before *time.Time, limit int) (MessagePage, error) {
	if _, err := s.Get(ctx, userID, convID); err != nil {
		return MessagePage{}, err
	}
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	// Curseur hérité (timestamp) : on le traduit en curseur total avant la
	// lecture, sinon deux messages de la même milliseconde pourraient être
	// perdus ou dupliqués entre deux pages.
	cursor := int64(math.MaxInt64)
	if before != nil {
		seq, err := s.q.CursorSeqBeforeTimestamp(ctx, db.CursorSeqBeforeTimestampParams{
			Conversationid: convID,
			Before:         timeToTimestamp(before),
		})
		if err != nil {
			return MessagePage{}, err
		}
		cursor = seq
	}
	return s.ListMessagesFromCursor(ctx, userID, convID, &cursor, limit)
}

// ListMessagesFromCursor retourne la page de messages (ascendants) strictement
// antérieurs au curseur `beforeSeq` (nil = depuis le début). L'ordre est total
// (`seq`) : la pagination ne duplique ni ne perd de message, même quand
// plusieurs messages partagent la même milliseconde.
func (s *Service) ListMessagesFromCursor(ctx context.Context, userID, convID string, beforeSeq *int64, limit int) (MessagePage, error) {
	if _, err := s.Get(ctx, userID, convID); err != nil {
		return MessagePage{}, err
	}
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	cursor := int64(math.MaxInt64)
	if beforeSeq != nil {
		cursor = *beforeSeq
	}
	rows, err := s.q.ListMessagesBefore(ctx, db.ListMessagesBeforeParams{
		Conversationid: convID,
		Beforeseq:      cursor,
		Lim:            int32(limit + 1), // +1 pour détecter hasMore
	})
	if err != nil {
		return MessagePage{}, err
	}

	hasMore := len(rows) > limit
	if hasMore {
		rows = rows[:limit]
	}
	// Le SQL renvoie les plus récents d'abord → on inverse pour l'affichage.
	msgs := make([]Message, 0, len(rows))
	for i := len(rows) - 1; i >= 0; i-- {
		msgs = append(msgs, messageFromRow(&rows[i]))
	}
	var next *int64
	if hasMore && len(msgs) > 0 {
		c := msgs[0].Seq // plus ancien de la page affichée
		next = &c
	}
	return MessagePage{Messages: msgs, HasMore: hasMore, NextCursor: next}, nil
}

// validateAttachmentURL n'accepte qu'une URL http(s) absolue bornée (pas de
// javascript:/data:, pas d'identifiants embarqués).
func validateAttachmentURL(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", nil
	}
	if len(raw) > 2048 {
		return "", ErrInvalidAttachment
	}
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || u.User != nil {
		return "", ErrInvalidAttachment
	}
	if u.Scheme != "https" && u.Scheme != "http" {
		return "", ErrInvalidAttachment
	}
	return raw, nil
}

// SendMessage envoie un message texte (l'utilisateur doit être membre).
func (s *Service) SendMessage(ctx context.Context, userID, convID, content string) (*Message, error) {
	return s.SendMessageWithAttachment(ctx, userID, convID, content, "")
}

// SendMessageWithAttachment envoie un message avec texte et/ou pièce jointe
// (URL d'image uploadée). Le contenu est trimé ; vide avec pièce jointe est
// autorisé, vide sans pièce jointe refusé, > 2000 runes refusé.
func (s *Service) SendMessageWithAttachment(ctx context.Context, userID, convID, content, attachmentURL string) (*Message, error) {
	if _, err := s.Get(ctx, userID, convID); err != nil {
		return nil, err
	}
	content = strings.TrimSpace(content)
	attachment, err := validateAttachmentURL(attachmentURL)
	if err != nil {
		return nil, err
	}
	if content == "" && attachment == "" {
		return nil, errors.New("message vide")
	}
	if utf8.RuneCountInString(content) > maxContentRunes {
		return nil, errors.New("message trop long")
	}

	// Anti-spam débit : max 30 messages par minute
	var recentMsgsCount int
	if err := s.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM "Message"
		WHERE "senderId" = $1 AND "createdAt" > now() - INTERVAL '1 minute'
	`, toUUID(userID)).Scan(&recentMsgsCount); err != nil {
		return nil, fmt.Errorf("compteur de messages: %w", err)
	}
	if recentMsgsCount >= 30 {
		return nil, ErrMessageRateLimit
	}

	// Anti-spam doublon : message identique (texte + pièce jointe) dans les 5
	// dernières secondes. Sans la pièce jointe, deux images distinctes avec
	// texte vide seraient vues comme des doublons.
	var hasDuplicate bool
	if err := s.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM "Message"
			WHERE "conversationId" = $1 AND "senderId" = $2 AND "content" = $3
			  AND COALESCE("attachmentUrl", '') = $4
			  AND "createdAt" > now() - INTERVAL '5 seconds'
		)
	`, convID, toUUID(userID), content, attachment).Scan(&hasDuplicate); err != nil {
		return nil, fmt.Errorf("détection de doublon: %w", err)
	}
	if hasDuplicate {
		return nil, ErrDuplicateMessage
	}
	row, err := s.q.InsertMessage(ctx, db.InsertMessageParams{
		ConversationId: convID,
		SenderId:       toUUID(userID),
		Content:        content,
		AttachmentUrl:  pgtype.Text{String: attachment, Valid: attachment != ""},
	})
	if err != nil {
		return nil, err
	}
	msg := messageFromInsert(&row)
	return &msg, nil
}

// MarkRead marque tous les messages de la conversation comme lus.
func (s *Service) MarkRead(ctx context.Context, userID, convID string) error {
	if _, err := s.Get(ctx, userID, convID); err != nil {
		return err
	}
	return s.q.MarkConversationRead(ctx, db.MarkConversationReadParams{
		ConversationId: convID,
		UserId:         toUUID(userID),
	})
}

// ─── Mappers ────────────────────────────────────────────────────────────

func conversationFromRow(r *db.ListConversationsForUserRow) Conversation {
	c := Conversation{
		ID: r.ID,
		Participant: Participant{
			ID:          r.ParticipantID,
			Name:        textPtr(r.ParticipantName),
			Username:    textPtr(r.ParticipantUsername),
			LogoURL:     textPtr(r.ParticipantLogo),
			IsCertified: r.ParticipantCertified,
		},
		UnreadCount: int(r.UnreadCount),
		LastReadAt:  timestampPtr(r.LastReadAt),
		CreatedAt:   r.CreatedAt.Time.Format(time.RFC3339),
	}
	if r.LastMessageID != "" && r.LastMessageAt.Valid {
		c.LastMessage = &LastMessage{
			ID:        r.LastMessageID,
			Content:   r.LastMessageContent,
			SenderID:  r.LastMessageSenderID,
			CreatedAt: r.LastMessageAt.Time.Format(time.RFC3339),
		}
	}
	return c
}

func conversationDetailFromRow(r *db.GetConversationForUserRow) Conversation {
	return Conversation{
		ID: r.ID,
		Participant: Participant{
			ID:          r.ParticipantID,
			Name:        textPtr(r.ParticipantName),
			Username:    textPtr(r.ParticipantUsername),
			LogoURL:     textPtr(r.ParticipantLogo),
			IsCertified: r.ParticipantCertified,
		},
		LastReadAt: timestampPtr(r.LastReadAt),
		CreatedAt:  r.CreatedAt.Time.Format(time.RFC3339),
	}
}

func messageFromRow(r *db.ListMessagesBeforeRow) Message {
	return Message{
		ID:            r.ID,
		SenderID:      r.SenderID,
		Content:       r.Content,
		AttachmentURL: textPtr(r.AttachmentUrl),
		CreatedAt:     r.CreatedAt.Time.Format(time.RFC3339),
		Seq:           r.Seq,
	}
}

func messageFromInsert(r *db.InsertMessageRow) Message {
	return Message{
		ID:            r.ID,
		SenderID:      r.SenderID,
		Content:       r.Content,
		AttachmentURL: textPtr(r.AttachmentUrl),
		CreatedAt:     r.CreatedAt.Time.Format(time.RFC3339),
		Seq:           r.Seq,
	}
}

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	v := t.String
	return &v
}

func timestampPtr(t pgtype.Timestamp) *string {
	if !t.Valid {
		return nil
	}
	v := t.Time.Format(time.RFC3339)
	return &v
}

func timeToTimestamp(t *time.Time) pgtype.Timestamp {
	if t == nil {
		return pgtype.Timestamp{}
	}
	return pgtype.Timestamp{Time: *t, Valid: true}
}

func toUUID(id string) pgtype.UUID {
	u := pgtype.UUID{}
	_ = u.Scan(id)
	return u
}
