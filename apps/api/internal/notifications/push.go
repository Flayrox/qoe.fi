// Envoi des notifications push Expo (best-effort) après distribution in-app.
package notifications

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	defaultExpoPushEndpoint = "https://exp.host/--/api/v2/push/send"
	expoPushBatchSize       = 100
)

// ExpoPushMessage est le format minimal attendu par l'API Expo Push.
type ExpoPushMessage struct {
	To        string         `json:"to"`
	Title     string         `json:"title"`
	Body      string         `json:"body"`
	Data      map[string]any `json:"data,omitempty"`
	Sound     string         `json:"sound,omitempty"`
	ChannelID string         `json:"channelId,omitempty"`
}

// PushPreferences ne retient que les interrupteurs push (le canal e-mail a
// ses propres colonnes, un utilisateur peut vouloir l'un sans l'autre).
type PushPreferences struct {
	Likes          bool
	Replies        bool
	Comments       bool
	Mentions       bool
	Follows        bool
	Reposts        bool
	Media          bool
	Collaborations bool
}

func allPushAllowed() PushPreferences {
	return PushPreferences{
		Likes: true, Replies: true, Comments: true, Mentions: true,
		Follows: true, Reposts: true, Media: true, Collaborations: true,
	}
}

// Allows indique si le destinataire accepte le push pour ce type de
// notification. Même ventilation que allowsNotification côté in-app.
func (p PushPreferences) Allows(notifType string) bool {
	switch notifType {
	case "LIKE":
		return p.Likes
	case "REPLY":
		return p.Replies
	case "COMMENT":
		return p.Comments
	case "MENTION":
		return p.Mentions
	case "FOLLOW":
		return p.Follows
	case "REPOST":
		return p.Reposts
	case "MEDIA_INVITE", "MEDIA_MEMBER_JOINED", "MEDIA_ARTICLE_PUBLISHED",
		"MEDIA_ARTICLE_SUBMITTED", "MEDIA_ARTICLE_APPROVED", "MEDIA_ARTICLE_REJECTED":
		return p.Media
	case "ARTICLE_CONTRIBUTOR_INVITED", "ARTICLE_CONTRIBUTOR_ACCEPTED",
		"ARTICLE_CONTRIBUTOR_DECLINED", "ARTICLE_CONTRIBUTOR_REMOVED":
		return p.Collaborations
	case "SYSTEM_ALERT":
		return true
	default:
		return true
	}
}

// PushNotificationPayload retourne le titre et le corps français génériques
// d'une notification push. metaKind affine les notifications FOLLOW
// (demande d'abonnement vs nouvel abonné).
func PushNotificationPayload(notifType, metaKind string) (string, string) {
	const title = "Qoe"
	if metaKind == "FOLLOW_REQUEST" && notifType == "FOLLOW" {
		return title, "Nouvelle demande d'abonnement"
	}
	switch notifType {
	case "LIKE":
		return title, "Nouveau like sur votre contenu"
	case "REPLY":
		return title, "Nouvelle réponse à votre contenu"
	case "COMMENT":
		return title, "Nouveau commentaire"
	case "MENTION":
		return title, "Vous avez été mentionné"
	case "FOLLOW":
		return title, "Nouvel abonné"
	case "REPOST":
		return title, "Votre contenu a été repartagé"
	case "MEDIA_INVITE":
		return title, "Invitation à rejoindre un média"
	case "MEDIA_MEMBER_JOINED":
		return title, "Nouveau membre dans votre média"
	case "MEDIA_ARTICLE_PUBLISHED":
		return title, "Nouvel article publié dans votre média"
	case "MEDIA_ARTICLE_SUBMITTED":
		return title, "Article soumis pour relecture"
	case "MEDIA_ARTICLE_APPROVED":
		return title, "Article approuvé"
	case "MEDIA_ARTICLE_REJECTED":
		return title, "Article refusé"
	case "ARTICLE_CONTRIBUTOR_INVITED":
		return title, "Invitation à co-écrire un article"
	case "ARTICLE_CONTRIBUTOR_ACCEPTED":
		return title, "Invitation à collaborer acceptée"
	case "ARTICLE_CONTRIBUTOR_DECLINED":
		return title, "Invitation à collaborer refusée"
	case "ARTICLE_CONTRIBUTOR_REMOVED":
		return title, "Retiré d'une collaboration"
	case "SYSTEM_ALERT":
		return title, "Alerte système"
	default:
		return title, "Nouvelle notification"
	}
}

// ExpoPushEndpoint lit la surcharge de test, sinon l'API Expo publique.
func ExpoPushEndpoint() string {
	if v := strings.TrimSpace(os.Getenv("EXPO_PUSH_ENDPOINT")); v != "" {
		return v
	}
	return defaultExpoPushEndpoint
}

var pushHTTPClient = &http.Client{Timeout: 5 * time.Second}

// SendExpoPush envoie les messages à l'API Expo par lots de 100 maximum.
func SendExpoPush(ctx context.Context, endpoint string, messages []ExpoPushMessage) error {
	if len(messages) == 0 {
		return nil
	}
	if strings.TrimSpace(endpoint) == "" {
		return errors.New("endpoint push vide")
	}
	var firstErr error
	for start := 0; start < len(messages); start += expoPushBatchSize {
		end := start + expoPushBatchSize
		if end > len(messages) {
			end = len(messages)
		}
		body, err := json.Marshal(messages[start:end])
		if err != nil {
			if firstErr == nil {
				firstErr = err
			}
			continue
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
		if err != nil {
			if firstErr == nil {
				firstErr = err
			}
			continue
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json")
		res, err := pushHTTPClient.Do(req)
		if err != nil {
			if firstErr == nil {
				firstErr = err
			}
			continue
		}
		// Le corps est drainé puis fermé pour permettre la réutilisation de
		// la connexion ; le détail des tickets n'est pas exploité ici.
		_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 64<<10))
		_ = res.Body.Close()
		if res.StatusCode < 200 || res.StatusCode >= 300 {
			if firstErr == nil {
				firstErr = fmt.Errorf("expo push: HTTP %d", res.StatusCode)
			}
		}
	}
	return firstErr
}

// pushPreferencesFor lit uniquement les colonnes push*. Sans ligne de
// préférences, tout est activé (même défaut que l'in-app). En cas d'erreur
// SQL, le push est abandonné (best-effort, jamais bloquant).
func pushPreferencesFor(ctx context.Context, db DB, recipientID uuid.UUID) (PushPreferences, bool) {
	var p PushPreferences
	err := db.QueryRow(ctx, `
		SELECT "pushLikes", "pushReplies", "pushComments", "pushMentions",
		       "pushFollows", "pushReposts", "pushMedia", "pushCollaborations"
		FROM "NotificationPreference"
		WHERE "userId" = $1
	`, recipientID).Scan(
		&p.Likes, &p.Replies, &p.Comments, &p.Mentions,
		&p.Follows, &p.Reposts, &p.Media, &p.Collaborations,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return allPushAllowed(), true
	}
	if err != nil {
		log.Printf("[push] préférences illisibles: %v", err)
		return PushPreferences{}, false
	}
	return p, true
}

// pushTokensFor charge les jetons d'appareil du destinataire. Une erreur est
// avalée : l'absence de push ne doit jamais faire échouer la notification.
func pushTokensFor(ctx context.Context, db DB, recipientID uuid.UUID) []string {
	rows, err := db.Query(ctx, `SELECT "token" FROM "PushToken" WHERE "userId" = $1`, recipientID)
	if err != nil {
		log.Printf("[push] jetons illisibles: %v", err)
		return nil
	}
	if rows == nil {
		return nil
	}
	defer rows.Close()
	var tokens []string
	for rows.Next() {
		var token string
		if err := rows.Scan(&token); err != nil {
			continue
		}
		if token != "" {
			tokens = append(tokens, token)
		}
	}
	if err := rows.Err(); err != nil {
		log.Printf("[push] lecture jetons: %v", err)
	}
	return tokens
}

// enqueuePush prépare puis envoie le push sans bloquer la requête : les
// lectures DB se font dans la transaction courante (visibilité correcte),
// l'appel HTTP part dans une goroutine avec timeout court.
func enqueuePush(ctx context.Context, db DB, in DispatchInput, recipientID uuid.UUID, notifID string) {
	if db == nil {
		return
	}
	prefs, ok := pushPreferencesFor(ctx, db, recipientID)
	if !ok || !prefs.Allows(in.Type) {
		return
	}
	tokens := pushTokensFor(ctx, db, recipientID)
	if len(tokens) == 0 {
		return
	}
	metaKind := ""
	if in.Metadata != nil {
		if k, ok := in.Metadata["kind"].(string); ok {
			metaKind = k
		}
	}
	title, body := PushNotificationPayload(in.Type, metaKind)
	data := map[string]any{
		"type":           in.Type,
		"notificationId": notifID,
	}
	if in.ArticleID != nil && *in.ArticleID != "" {
		data["articleId"] = *in.ArticleID
	}
	if in.ThoughtID != nil && *in.ThoughtID != "" {
		data["thoughtId"] = *in.ThoughtID
	}
	if in.CommentID != nil && *in.CommentID != "" {
		data["commentId"] = *in.CommentID
	}
	if in.PublisherID != nil && *in.PublisherID != "" {
		data["publisherId"] = *in.PublisherID
	}

	messages := make([]ExpoPushMessage, 0, len(tokens))
	for _, token := range tokens {
		messages = append(messages, ExpoPushMessage{
			To:        token,
			Title:     title,
			Body:      body,
			Data:      data,
			Sound:     "default",
			ChannelID: "default",
		})
	}
	endpoint := ExpoPushEndpoint()
	go func() {
		defer func() {
			if rec := recover(); rec != nil {
				log.Printf("[push] panique récupérée: %v", rec)
			}
		}()
		sendCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := SendExpoPush(sendCtx, endpoint, messages); err != nil {
			log.Printf("[push] envoi échoué: %v", err)
		}
	}()
}
