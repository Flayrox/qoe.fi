// Package events expose les endpoints internes d'émission d'événements
// (enqueue asynq) et de télémétrie entrante (bounces/plaintes Stalwart),
// protégés par un secret partagé.
package events

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/hibiken/asynq"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/comms"
	"github.com/qoefi/api/internal/observability"
	"github.com/qoefi/api/internal/queue"
	"github.com/qoefi/api/internal/response"
)

type Handler struct {
	client              *asynq.Client
	secret              string
	pool                *pgxpool.Pool
	resendSecret        string
	recordSuppressionFn func(ctx context.Context, email, scope string, publisherID *string, reason, source string) error
	deliverabilityFn    func(ctx context.Context, ev comms.DeliverabilityEvent) (bool, error)
}

func NewHandler(client *asynq.Client, secret string) *Handler {
	return &Handler{client: client, secret: secret}
}

// SetPool branche le pool Postgres pour enregistrer les bounces/plaintes dans EmailSuppression.
func (h *Handler) SetPool(pool *pgxpool.Pool) *Handler {
	h.pool = pool
	return h
}

// SetResendWebhookSecret fixe le secret Svix du webhook Resend (whsec_...).
// Vide : le handler lit RESEND_WEBHOOK_SECRET dans l'environnement.
func (h *Handler) SetResendWebhookSecret(secret string) *Handler {
	h.resendSecret = strings.TrimSpace(secret)
	return h
}

func (h *Handler) Register(r chi.Router) {
	r.Route("/internal/events", func(r chi.Router) {
		// Webhook Resend : authentifié par la signature Svix de chaque requête,
		// pas par le secret interne (Resend ne le connaît pas).
		r.Post("/resend-webhook", h.resendWebhook)
		r.Group(func(r chi.Router) {
			r.Use(h.requireSecret)
			r.Post("/article-published", h.articlePublished)
			r.Post("/subscriber-created", h.subscriberCreated)
			r.Post("/mail-events", h.mailEvents)
		})
	})
}

func (h *Handler) requireSecret(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if h.secret == "" {
			response.Forbidden(w, "secret interne non configuré")
			return
		}
		got := r.Header.Get("x-qoe-internal-secret")
		if subtle.ConstantTimeCompare([]byte(got), []byte(h.secret)) != 1 {
			response.Forbidden(w, "secret interne invalide")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// queueUnavailable : sans client asynq (Redis non configuré), les Publish*
// sont des no-op. Répondre « queued: true » ferait croire à l'appelant que
// l'événement est parti alors qu'il est perdu.
func (h *Handler) queueUnavailable(w http.ResponseWriter) bool {
	if h.client != nil {
		return false
	}
	response.Error(w, http.StatusServiceUnavailable, "file d'attente indisponible")
	return true
}

func (h *Handler) articlePublished(w http.ResponseWriter, r *http.Request) {
	var p queue.ArticlePublishedPayload
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	if p.ArticleID == "" || p.PublisherID == "" {
		response.BadRequest(w, "articleId et publisherId requis")
		return
	}
	if h.queueUnavailable(w) {
		return
	}
	if err := queue.PublishArticlePublished(h.client, p); err != nil {
		log.Printf("[events] enqueue article.published: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, map[string]bool{"queued": true})
}

func (h *Handler) subscriberCreated(w http.ResponseWriter, r *http.Request) {
	var p queue.SubscriberCreatedPayload
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	if p.Email == "" || p.PublisherID == "" {
		response.BadRequest(w, "email et publisherId requis")
		return
	}
	if h.queueUnavailable(w) {
		return
	}
	if err := queue.PublishSubscriberCreated(h.client, p); err != nil {
		log.Printf("[events] enqueue subscriber.created: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, map[string]bool{"queued": true})
}

type mailEventPayload struct {
	Event       string `json:"event"`
	Email       string `json:"email"`
	Recipient   string `json:"recipient"`
	PublisherID string `json:"publisherId"`
	Source      string `json:"source"`
	Diagnostic  string `json:"diagnostic"`
}

// POST /internal/events/mail-events — ingestion des retours SMTP Stalwart
// (hard bounces, plaintes FBL, désinscriptions) → EmailSuppression idempotente.
func (h *Handler) mailEvents(w http.ResponseWriter, r *http.Request) {
	var p mailEventPayload
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	email := strings.TrimSpace(p.Email)
	if email == "" {
		email = strings.TrimSpace(p.Recipient)
	}
	if email == "" || !strings.Contains(email, "@") {
		response.BadRequest(w, "email invalide")
		return
	}

	ev := strings.ToLower(strings.TrimSpace(p.Event))
	var reason, scope, outcome string
	var pubPtr *string

	switch ev {
	case "hard_bounce", "bounce", "permanent_bounce":
		reason = "hard_bounce"
		scope = "global"
		outcome = "bounced"
	case "complaint", "spam_complaint", "fbl":
		reason = "complaint"
		scope = "global"
		outcome = "complained"
	case "unsubscribe":
		reason = "unsubscribe"
		pubID := strings.TrimSpace(p.PublisherID)
		if pubID != "" {
			scope = "publisher"
			pubPtr = &pubID
		} else {
			scope = "global"
		}
		outcome = "suppressed"
	case "soft_bounce", "delivered":
		// Rebond mou et livraison : journalisés et agrégés (5 rebonds mous
		// sur 14 jours sans livraison → suppression globale). Sans base ni
		// hook (tests), on acquitte sans rien enregistrer.
		if h.deliverabilityFn == nil && h.pool == nil {
			response.OK(w, map[string]any{"accepted": true, "suppressed": false})
			return
		}
		evType := "soft_bounce"
		if ev == "delivered" {
			evType = "delivered"
		}
		provider := "stalwart"
		if src := strings.TrimSpace(p.Source); src != "" {
			provider = src
		}
		suppressed, err := h.recordDeliverability(r.Context(), comms.DeliverabilityEvent{
			Email:      email,
			EventType:  evType,
			Provider:   provider,
			Diagnostic: p.Diagnostic,
		})
		if err != nil {
			log.Printf("[events] mail-events deliverability (%s): %v", evType, err)
			response.Internal(w)
			return
		}
		observability.Default().IncEmailDispatch("webhook.mail_event", "stalwart", evType)
		out := map[string]any{"accepted": true, "suppressed": suppressed}
		if suppressed {
			out["reason"] = "soft_bounce"
		}
		response.OK(w, out)
		return
	case "deferred":
		response.OK(w, map[string]any{"accepted": true, "suppressed": false})
		return
	default:
		response.BadRequest(w, "event mail invalide")
		return
	}

	source := strings.TrimSpace(p.Source)
	if source == "" {
		source = "stalwart_webhook"
	}

	if h.recordSuppressionFn == nil && h.pool == nil {
		response.Error(w, http.StatusServiceUnavailable, "base indisponible")
		return
	}

	var err error
	if h.recordSuppressionFn != nil {
		err = h.recordSuppressionFn(r.Context(), email, scope, pubPtr, reason, source)
	} else {
		err = comms.RecordSuppression(r.Context(), h.pool, email, scope, pubPtr, reason, source)
	}
	if err != nil {
		log.Printf("[events] mail-events record suppression (%s): %v", reason, err)
		response.Internal(w)
		return
	}

	observability.Default().IncEmailDispatch("webhook.mail_event", "stalwart", outcome)
	response.OK(w, map[string]any{
		"accepted":   true,
		"suppressed": true,
		"reason":     reason,
	})
}

// recordDeliverability délègue au hook de test ou à la base réelle.
func (h *Handler) recordDeliverability(ctx context.Context, ev comms.DeliverabilityEvent) (bool, error) {
	if h.deliverabilityFn != nil {
		return h.deliverabilityFn(ctx, ev)
	}
	return comms.RecordDeliverabilityEvent(ctx, h.pool, ev)
}

// resendWebhookPayload est le sous-ensemble utile des événements Resend.
type resendWebhookPayload struct {
	Type      string `json:"type"`
	CreatedAt string `json:"created_at"`
	Data      struct {
		EmailID   string   `json:"email_id"`
		To        []string `json:"to"`
		CreatedAt string   `json:"created_at"`
		Bounce    *struct {
			Type    string `json:"type"`
			SubType string `json:"sub_type"`
			Message string `json:"message"`
		} `json:"bounce"`
		Response string `json:"response"`
	} `json:"data"`
}

// POST /internal/events/resend-webhook — événements de délivrabilité Resend
// authentifiés par la signature Svix (svix-id, svix-timestamp, svix-signature).
func (h *Handler) resendWebhook(w http.ResponseWriter, r *http.Request) {
	secret := strings.TrimSpace(h.resendSecret)
	if secret == "" {
		secret = strings.TrimSpace(os.Getenv("RESEND_WEBHOOK_SECRET"))
	}
	if secret == "" {
		response.Error(w, http.StatusServiceUnavailable, "webhook Resend non configuré")
		return
	}

	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		response.BadRequest(w, "corps illisible")
		return
	}
	if err := verifySvixSignature(secret,
		r.Header.Get("svix-id"),
		r.Header.Get("svix-timestamp"),
		r.Header.Get("svix-signature"),
		body, time.Now()); err != nil {
		response.Error(w, http.StatusUnauthorized, "signature Svix invalide")
		return
	}

	var payload resendWebhookPayload
	if err := json.Unmarshal(body, &payload); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}

	// Resend attend un 2xx pour tout événement bien signé, y compris ceux
	// qu'on ignore : on ne provoque pas de réessais inutiles.
	if len(payload.Data.To) == 0 || !strings.Contains(payload.Data.To[0], "@") {
		response.OK(w, map[string]any{"accepted": true, "ignored": true})
		return
	}
	recipient := strings.TrimSpace(payload.Data.To[0])

	var eventType, diagnostic string
	switch strings.ToLower(strings.TrimSpace(payload.Type)) {
	case "email.bounced":
		eventType = "hard_bounce"
		if payload.Data.Bounce != nil {
			if strings.EqualFold(strings.TrimSpace(payload.Data.Bounce.Type), "Transient") {
				eventType = "soft_bounce"
			}
			diagnostic = strings.TrimSpace(strings.Join([]string{
				payload.Data.Bounce.Type, payload.Data.Bounce.SubType, payload.Data.Bounce.Message,
			}, " "))
		}
	case "email.delivery_delayed":
		eventType = "soft_bounce"
		diagnostic = strings.TrimSpace(payload.Data.Response)
	case "email.complained":
		eventType = "complaint"
	case "email.delivered":
		eventType = "delivered"
	default:
		response.OK(w, map[string]any{"accepted": true, "ignored": true})
		return
	}

	if h.deliverabilityFn == nil && h.pool == nil {
		response.Error(w, http.StatusServiceUnavailable, "base indisponible")
		return
	}

	occurredAt := time.Now().UTC()
	for _, raw := range []string{payload.Data.CreatedAt, payload.CreatedAt} {
		if t, err := time.Parse(time.RFC3339Nano, raw); err == nil {
			occurredAt = t.UTC()
			break
		}
	}
	providerEventID := strings.TrimSpace(r.Header.Get("svix-id"))
	if providerEventID != "" {
		providerEventID += ":" + payload.Type
	}

	suppressed, err := h.recordDeliverability(r.Context(), comms.DeliverabilityEvent{
		Email:           recipient,
		EventType:       eventType,
		Provider:        "resend",
		ProviderEventID: providerEventID,
		Diagnostic:      diagnostic,
		OccurredAt:      occurredAt,
	})
	if err != nil {
		log.Printf("[events] resend-webhook (%s): %v", eventType, err)
		response.Internal(w)
		return
	}
	observability.Default().IncEmailDispatch("webhook.resend", "resend", eventType)
	out := map[string]any{"accepted": true, "suppressed": suppressed}
	if suppressed {
		out["reason"] = eventType
	}
	response.OK(w, out)
}

// verifySvixSignature vérifie une signature Svix (format Resend) : HMAC-SHA256
// sur « id.timestamp.corps » avec la clé base64 du secret whsec_..., tolérance
// d'horodatage de 5 minutes pour limiter le rejeu.
func verifySvixSignature(secret, id, timestamp, signature string, body []byte, now time.Time) error {
	id = strings.TrimSpace(id)
	timestamp = strings.TrimSpace(timestamp)
	signature = strings.TrimSpace(signature)
	if id == "" || timestamp == "" || signature == "" {
		return errors.New("en-têtes Svix manquants")
	}
	ts, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil {
		return errors.New("horodatage Svix invalide")
	}
	if delta := now.Sub(time.Unix(ts, 0)); delta > 5*time.Minute || delta < -5*time.Minute {
		return errors.New("horodatage Svix hors tolérance")
	}
	key := strings.TrimPrefix(strings.TrimSpace(secret), "whsec_")
	keyBytes, err := base64.StdEncoding.DecodeString(key)
	if err != nil || len(keyBytes) == 0 {
		return errors.New("secret Svix invalide")
	}
	mac := hmac.New(sha256.New, keyBytes)
	mac.Write([]byte(id + "." + timestamp + "."))
	mac.Write(body)
	expected := base64.StdEncoding.EncodeToString(mac.Sum(nil))
	for _, candidate := range strings.Fields(signature) {
		parts := strings.SplitN(candidate, ",", 2)
		if len(parts) != 2 || parts[0] != "v1" {
			continue
		}
		if subtle.ConstantTimeCompare([]byte(parts[1]), []byte(expected)) == 1 {
			return nil
		}
	}
	return errors.New("signature Svix invalide")
}
