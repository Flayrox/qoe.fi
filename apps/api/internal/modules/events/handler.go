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
	"net/mail"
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
	From        string `json:"from"`
	PublisherID string `json:"publisherId"`
	Source      string `json:"source"`
	Diagnostic  string `json:"diagnostic"`
}

// POST /internal/events/mail-events — ingestion des retours SMTP Stalwart
// (hard bounces, plaintes FBL, désinscriptions) → EmailSuppression idempotente.
// Accepte l'objet plat historique {"event":"...","email":"..."} ET le lot
// Stalwart {"events":[{"type":"delivery.failed","data":{...}}]}.
func (h *Handler) mailEvents(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		response.BadRequest(w, "corps illisible")
		return
	}
	var probe struct {
		Event  string            `json:"event"`
		Events []json.RawMessage `json:"events"`
	}
	if err := json.Unmarshal(body, &probe); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	if probe.Event == "" && len(probe.Events) > 0 {
		accepted, suppressed, ignored := 0, 0, 0
		for _, raw := range probe.Events {
			ev, ok := mapStalwartMailEvent(raw)
			if !ok {
				ignored++
				continue
			}
			code, out := h.applyMailEvent(r.Context(), ev)
			if code >= 400 {
				log.Printf("[events] mail-events lot : événement %q rejeté (%d)", ev.Event, code)
				ignored++
				continue
			}
			accepted++
			if s, _ := out["suppressed"].(bool); s {
				suppressed++
			}
		}
		response.OK(w, map[string]any{"accepted": true, "events": accepted, "suppressed": suppressed, "ignored": ignored})
		return
	}
	var p mailEventPayload
	if err := json.Unmarshal(body, &p); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	code, out := h.applyMailEvent(r.Context(), p)
	if code >= 400 {
		msg, _ := out["error"].(string)
		if msg == "" {
			msg = "requête invalide"
		}
		response.Error(w, code, msg)
		return
	}
	response.OK(w, out)
}

// stalwartMailEvent est le format natif d'un événement Stalwart (lot
// {"events":[{type, data}]}). Les champs utiles varient selon la version :
// on lit les noms courants et on retombe sur le JSON brut pour les tableaux.
type stalwartMailEvent struct {
	Type string `json:"type"`
	Data struct {
		Email       string `json:"email"`
		Recipient   string `json:"recipient"`
		Rcpt        string `json:"rcpt"`
		PublisherID string `json:"publisherId"`
		Source      string `json:"source"`
		Diagnostic  string `json:"diagnostic"`
		Response    string `json:"response"`
		Permanent   bool   `json:"permanent"`
		Status      int    `json:"status"`
		Code        int    `json:"code"`
	} `json:"data"`
}

func mapStalwartMailEvent(raw json.RawMessage) (mailEventPayload, bool) {
	var ev stalwartMailEvent
	if err := json.Unmarshal(raw, &ev); err != nil {
		return mailEventPayload{}, false
	}
	t := strings.ToLower(strings.TrimSpace(ev.Type))
	email := firstNonEmpty(ev.Data.Email, ev.Data.Recipient, ev.Data.Rcpt)
	fromAddr := ""
	// `to` peut être une chaîne ou un tableau selon Stalwart : lecture souple.
	var loose map[string]any
	if json.Unmarshal(raw, &loose) == nil {
		if data, ok := loose["data"].(map[string]any); ok {
			if email == "" {
				email = firstNonEmpty(stringField(data, "email"), stringField(data, "recipient"),
					stringField(data, "rcpt"), stringField(data, "to"),
					firstStringArray(data, "to"), firstStringArray(data, "recipients"))
			}
			fromAddr = firstNonEmpty(stringField(data, "from"), stringField(data, "sender"),
				stringField(data, "envelopeFrom"), stringField(data, "mailFrom"))
			if ev.Data.Diagnostic == "" && ev.Data.Response == "" {
				ev.Data.Diagnostic = firstNonEmpty(stringField(data, "diagnostic"), stringField(data, "details"),
					stringField(data, "response"))
			}
		}
	}
	p := mailEventPayload{
		Email: email, From: fromAddr, PublisherID: ev.Data.PublisherID, Source: ev.Data.Source,
		Diagnostic: firstNonEmpty(ev.Data.Diagnostic, ev.Data.Response),
	}
	switch {
	case strings.Contains(t, "complain") || strings.Contains(t, "spam") || strings.Contains(t, "fbl"):
		p.Event = "complaint"
	case strings.Contains(t, "unsubscrib"):
		p.Event = "unsubscribe"
	case strings.Contains(t, "delivered") || strings.Contains(t, "delivery.success"):
		p.Event = "delivered"
	case strings.Contains(t, "bounc"):
		p.Event = "hard_bounce"
		if strings.Contains(t, "soft") || strings.Contains(t, "transient") {
			p.Event = "soft_bounce"
		}
	case strings.Contains(t, "fail") || strings.Contains(t, "reject") || strings.Contains(t, "error"):
		// Stalwart nomme le rejet définitif « delivery.dsn-perm-fail » ; un
		// « delivery.failed » sans marqueur permanent est une panne passagère.
		if ev.Data.Permanent || ev.Data.Status >= 500 || ev.Data.Code >= 500 ||
			strings.Contains(t, "permanent") || strings.Contains(t, "perm-fail") ||
			strings.Contains(t, "perm_fail") || strings.Contains(t, "dsn-perm") {
			p.Event = "hard_bounce"
		} else {
			p.Event = "soft_bounce"
		}
	case strings.Contains(t, "defer") || strings.Contains(t, "delay"):
		p.Event = "soft_bounce"
	default:
		return p, false
	}
	return p, true
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func stringField(m map[string]any, key string) string {
	if v, ok := m[key].(string); ok {
		return strings.TrimSpace(v)
	}
	return ""
}

func firstStringArray(m map[string]any, key string) string {
	arr, ok := m[key].([]any)
	if !ok {
		return ""
	}
	for _, v := range arr {
		if s, ok := v.(string); ok && strings.TrimSpace(s) != "" {
			return strings.TrimSpace(s)
		}
	}
	return ""
}

// resolveEventPublisherID rattache un événement de délivrabilité à la
// publication émettrice : identifiant explicite, puis expéditeur fixe
// (EmailSenderIdentity.localPart), puis dernière livraison SENT connue sur
// 14 jours. Best-effort : une absence ou erreur retourne "".
func (h *Handler) resolveEventPublisherID(ctx context.Context, email, explicitPubID, fromAddr string) string {
	if pub := strings.TrimSpace(explicitPubID); pub != "" {
		return pub
	}
	if h.pool == nil {
		return ""
	}
	if from := strings.TrimSpace(fromAddr); from != "" {
		addr := from
		if parsed, err := mail.ParseAddress(from); err == nil && parsed.Address != "" {
			addr = parsed.Address
		}
		if at := strings.IndexByte(addr, '@'); at > 0 {
			local := strings.ToLower(strings.TrimSpace(addr[:at]))
			var pubID string
			if err := h.pool.QueryRow(ctx, `
				SELECT COALESCE("publisherId", '')
				FROM "EmailSenderIdentity"
				WHERE "localPart" = $1
				LIMIT 1`, local).Scan(&pubID); err == nil && strings.TrimSpace(pubID) != "" {
				return strings.TrimSpace(pubID)
			}
		}
	}
	cleanEmail := strings.ToLower(strings.TrimSpace(email))
	if cleanEmail == "" {
		return ""
	}
	var pubID string
	if err := h.pool.QueryRow(ctx, `
		SELECT "publisherId" FROM (
			SELECT i."publisherId", COALESCE(d."sentAt", d."createdAt") AS sent_at
			FROM "NewsletterDelivery" d
			JOIN "NewsletterIssue" i ON i.id = d."issueId"
			WHERE LOWER(d.email) = $1 AND d.status = 'SENT'
			  AND COALESCE(d."sentAt", d."createdAt") >= now() - interval '14 days'
			UNION ALL
			SELECT a."publisherId", COALESCE(d."sentAt", d."createdAt") AS sent_at
			FROM "ArticleReleaseDelivery" d
			JOIN "Article" a ON a.id = d."articleId"
			WHERE LOWER(d.email) = $1 AND d.status = 'SENT'
			  AND COALESCE(d."sentAt", d."createdAt") >= now() - interval '14 days'
		) recent
		ORDER BY sent_at DESC
		LIMIT 1`, cleanEmail).Scan(&pubID); err == nil && strings.TrimSpace(pubID) != "" {
		return strings.TrimSpace(pubID)
	}
	return ""
}

// applyMailEvent applique un événement unitaire et retourne (code HTTP, corps).
func (h *Handler) applyMailEvent(ctx context.Context, p mailEventPayload) (int, map[string]any) {
	email := strings.TrimSpace(p.Email)
	if email == "" {
		email = strings.TrimSpace(p.Recipient)
	}
	if email == "" || !strings.Contains(email, "@") {
		return http.StatusBadRequest, map[string]any{"error": "email invalide"}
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
		if h.deliverabilityFn == nil && h.pool == nil {
			return http.StatusOK, map[string]any{"accepted": true, "suppressed": false}
		}
		evType := "soft_bounce"
		if ev == "delivered" {
			evType = "delivered"
		}
		provider := "stalwart"
		if src := strings.TrimSpace(p.Source); src != "" {
			provider = src
		}
		pubID := h.resolveEventPublisherID(ctx, email, p.PublisherID, p.From)
		suppressed, err := h.recordDeliverability(ctx, comms.DeliverabilityEvent{
			Email:       email,
			EventType:   evType,
			Provider:    provider,
			Diagnostic:  p.Diagnostic,
			PublisherID: pubID,
		})
		if err != nil {
			log.Printf("[events] mail-events deliverability (%s): %v", evType, err)
			return http.StatusInternalServerError, map[string]any{"error": "enregistrement impossible"}
		}
		observability.Default().IncEmailDispatch("webhook.mail_event", "stalwart", evType)
		out := map[string]any{"accepted": true, "suppressed": suppressed}
		if suppressed {
			out["reason"] = "soft_bounce"
		}
		return http.StatusOK, out
	case "deferred":
		return http.StatusOK, map[string]any{"accepted": true, "suppressed": false}
	default:
		return http.StatusBadRequest, map[string]any{"error": "event mail invalide"}
	}

	source := strings.TrimSpace(p.Source)
	if source == "" {
		source = "stalwart_webhook"
	}
	if h.recordSuppressionFn == nil && h.deliverabilityFn == nil && h.pool == nil {
		return http.StatusServiceUnavailable, map[string]any{"error": "base indisponible"}
	}

	if (reason == "hard_bounce" || reason == "complaint") && (h.deliverabilityFn != nil || h.pool != nil) {
		provider := "stalwart"
		if src := strings.TrimSpace(p.Source); src != "" {
			provider = src
		}
		pubID := h.resolveEventPublisherID(ctx, email, p.PublisherID, p.From)
		suppressed, err := h.recordDeliverability(ctx, comms.DeliverabilityEvent{
			Email:       email,
			EventType:   reason,
			Provider:    provider,
			Diagnostic:  p.Diagnostic,
			PublisherID: pubID,
		})
		if err != nil {
			log.Printf("[events] mail-events record deliverability (%s): %v", reason, err)
			return http.StatusInternalServerError, map[string]any{"error": "enregistrement impossible"}
		}
		observability.Default().IncEmailDispatch("webhook.mail_event", "stalwart", outcome)
		return http.StatusOK, map[string]any{"accepted": true, "suppressed": suppressed, "reason": reason}
	}

	var err error
	if h.recordSuppressionFn != nil {
		err = h.recordSuppressionFn(ctx, email, scope, pubPtr, reason, source)
	} else {
		err = comms.RecordSuppression(ctx, h.pool, email, scope, pubPtr, reason, source)
	}
	if err != nil {
		log.Printf("[events] mail-events record suppression (%s): %v", reason, err)
		return http.StatusInternalServerError, map[string]any{"error": "enregistrement impossible"}
	}
	observability.Default().IncEmailDispatch("webhook.mail_event", "stalwart", outcome)
	return http.StatusOK, map[string]any{"accepted": true, "suppressed": true, "reason": reason}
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

	pubID := h.resolveEventPublisherID(r.Context(), recipient, "", "")
	suppressed, err := h.recordDeliverability(r.Context(), comms.DeliverabilityEvent{
		Email:           recipient,
		EventType:       eventType,
		Provider:        "resend",
		ProviderEventID: providerEventID,
		Diagnostic:      diagnostic,
		PublisherID:     pubID,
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
