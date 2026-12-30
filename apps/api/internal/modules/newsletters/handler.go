package newsletters

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/qoefi/api/internal/abuse"
	"github.com/qoefi/api/internal/authz"
	"github.com/qoefi/api/internal/emailtrack"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/modules/articles"
	"github.com/qoefi/api/internal/publicurl"
	"github.com/qoefi/api/internal/response"
	"github.com/qoefi/api/internal/secguard"
	"github.com/qoefi/api/internal/workers"
	"github.com/redis/go-redis/v9"
)

// Handler expose les routes newsletters (créateur + désabonnement public).
type Handler struct {
	svc *Service

	// sendLimiter (optionnel) est le limiteur Redis de l'envoi : anti-spam
	// « brouillon/publier » — un créateur ne peut déclencher qu'un nombre
	// limité d'envois par fenêtre (défaut si non branché : aucun).
	rc     *redis.Client
	window time.Duration
	max    int
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

// SetSendRateLimit branche le limiteur d'envoi (anti-spam brouillon/publier).
func (h *Handler) SetSendRateLimit(rc *redis.Client, window time.Duration, max int) {
	h.rc = rc
	h.window = window
	h.max = max
}

// Register monte les routes dans le groupe protégé (JWT/API key créateur).
//
// L'envoi d'une campagne traverse le garde d'autorisation : N2 (step-up) et
// permission média résolue par la chaîne édition → publication → média, sans
// jamais faire confiance au seul identifiant fourni. Mode d'application piloté
// par le flag `authz-enforce` (observation par défaut).
func (h *Handler) Register(r chi.Router) {
	r.Get("/v1/newsletters", h.list)
	// Statistiques de clics des e-mails de la publication (newsletters et
	// parutions d'articles) : le créateur ne voit que sa publication.
	r.Get("/v1/newsletters/stats", h.clickStats)
	// Adresse d'envoi fixe de la publication (<pseudo>@send.qoe.fi).
	r.Get("/v1/newsletters/sender", h.senderIdentity)
	// Abonnement du compte connecté, sans ressaisir d'adresse (fiche 01 §2).
	// JWT Supabase exigé : une clé API n'a pas d'adresse vérifiée et ne peut
	// pas s'abonner « comme » un compte (vérifié via les claims, absents pour
	// les clés qui posent un Principal à la place).
	r.Get("/v1/me/subscriptions", h.listMySubscriptions)
	r.Get("/v1/me/subscriptions/status", h.getMySubscriptionStatus)
	r.Post("/v1/me/subscriptions", h.subscribeSelf)
	r.Patch("/v1/me/subscriptions/{id}", h.updateMySubscription)
	r.Delete("/v1/me/subscriptions/{id}", h.deleteMySubscription)
	r.Post("/v1/newsletters", h.create)
	r.Post("/v1/newsletters/digest", h.createDigest)
	// Articles publiés de la publication, pour rattacher une newsletter à un
	// article depuis le studio. Déclaré avant /{id} (routes statiques d'abord).
	r.Get("/v1/newsletters/articles", h.listArticles)
	r.Patch("/v1/newsletters/{id}", h.update)
	r.Delete("/v1/newsletters/{id}", h.delete)

	guard := middleware.RequireAction(authz.ActionBulkCampaignSend,
		middleware.WithAuthzResource(middleware.AuthzResourceNewsletter, "id"))
	// Programmation et annulation d'envoi différé : mêmes gardes que l'envoi
	// immédiat (l'envoi programmé déclenchera la même campagne).
	r.With(guard).Post("/v1/newsletters/{id}/schedule", h.schedule)
	r.With(guard).Delete("/v1/newsletters/{id}/schedule", h.cancelSchedule)
	if h.rc != nil {
		r.With(middleware.RateLimit("newsletter-send", h.rc, h.window, h.max, true), guard).
			Post("/v1/newsletters/{id}/send", h.send)
		return
	}
	r.With(guard).Post("/v1/newsletters/{id}/send", h.send)
}

// RegisterPublic monte le désabonnement (GET pour lien web et POST pour RFC 8058 one-click)
// et la confirmation double opt-in (GET lien email, POST re-soumission).
func (h *Handler) RegisterPublic(r chi.Router) {
	// Redirecteur interne des liens suivis : jeton opaque, destination lue en
	// base uniquement (302). Aucun pixel d'ouverture n'est utilisé.
	r.Get("/v1/email/click/{token}", h.trackClick)
	r.Get("/v1/newsletters/unsubscribe", h.unsubscribe)
	r.Post("/v1/newsletters/unsubscribe", h.unsubscribe)
	r.Get("/v1/newsletters/confirm", h.confirm)
	r.Post("/v1/newsletters/confirm", h.confirm)
	// Lien « Rester abonné » du rappel d'inactivité (politique des abonnés
	// inactifs) : signé, sans authentification, GET pour le navigateur et POST
	// pour un éventuel client mail.
	r.Get("/v1/newsletters/keep", h.keep)
	r.Post("/v1/newsletters/keep", h.keep)
}

func (h *Handler) userID(w http.ResponseWriter, r *http.Request) (string, bool) {
	uid, ok := middleware.UserID(r.Context())
	if !ok || uid == "" {
		response.Unauthorized(w, "Authentification requise")
		return "", false
	}
	return uid, true
}

func (h *Handler) handleErr(w http.ResponseWriter, err error) {
	// Refus de contenu (anti-spam, taille, caractères interdits) : le statut
	// et le message viennent du refus lui-même — jamais une 500 pour une
	// saisie invalide.
	if secguard.WriteRejection(w, err) {
		return
	}
	switch {
	case errors.Is(err, errForbidden):
		response.Forbidden(w, err.Error())
	case errors.Is(err, errProRequired):
		response.ErrorCode(w, http.StatusForbidden, "pro_required", err.Error())
	case errors.Is(err, errReviewRequired):
		response.ErrorCode(w, http.StatusConflict, "review_required", err.Error())
	case errors.Is(err, errReviewRejected):
		response.ErrorCode(w, http.StatusConflict, "review_rejected", err.Error())
	case errors.Is(err, errBulkDisabled):
		response.ErrorCode(w, http.StatusForbidden, "email_bulk_disabled", err.Error())
	case errors.Is(err, errForbiddenName):
		response.ErrorCode(w, http.StatusBadRequest, "forbidden_name", err.Error())
	case errors.Is(err, errCampaignCap):
		response.ErrorCode(w, http.StatusConflict, "campaign_cap", err.Error())
	case errors.Is(err, errMFARequired):
		response.ErrorCode(w, http.StatusForbidden, "mfa_required", err.Error())
	case errors.Is(err, errNotFound):
		response.NotFound(w, "Newsletter introuvable.")
	case errors.Is(err, errArticleNotFound):
		response.NotFound(w, "Article introuvable.")
	case errors.Is(err, errArticleForbidden), errors.Is(err, errArticleHidden):
		response.Forbidden(w, err.Error())
	case errors.Is(err, errSubscriptionNotFound):
		response.NotFound(w, "Abonnement introuvable.")
	case errors.Is(err, errNotDraft), errors.Is(err, errDigestEmpty), errors.Is(err, errInvalidSchedule):
		response.BadRequest(w, err.Error())
	case errors.Is(err, abuse.ErrSignupSuspended):
		w.Header().Set("Retry-After", "300")
		response.Error(w, http.StatusServiceUnavailable, err.Error())
	case errors.Is(err, pgx.ErrNoRows):
		response.NotFound(w, "Newsletter introuvable.")
	default:
		log.Printf("[newsletters] %v", err)
		response.Internal(w)
	}
}

func (h *Handler) requireSession(w http.ResponseWriter, r *http.Request) (string, string, bool) {
	uid, ok := h.userID(w, r)
	if !ok {
		return "", "", false
	}
	claims := middleware.Claims(r.Context())
	if claims == nil {
		response.Unauthorized(w, "Session de compte requise")
		return "", "", false
	}
	email, _ := claims["email"].(string)
	return uid, strings.ToLower(strings.TrimSpace(email)), true
}

// GET /v1/me/subscriptions — liste centralisée des abonnements newsletters du lecteur connecté.
func (h *Handler) listMySubscriptions(w http.ResponseWriter, r *http.Request) {
	uid, email, ok := h.requireSession(w, r)
	if !ok {
		return
	}
	items, err := h.svc.ListReaderSubscriptions(r.Context(), uid, email)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]any{"subscriptions": items})
}

// GET /v1/me/subscriptions/status?publisherId= — état d'abonnement du lecteur pour une publication.
func (h *Handler) getMySubscriptionStatus(w http.ResponseWriter, r *http.Request) {
	uid, email, ok := h.requireSession(w, r)
	if !ok {
		return
	}
	publisherID := strings.TrimSpace(r.URL.Query().Get("publisherId"))
	if publisherID == "" {
		response.BadRequest(w, "publisherId requis")
		return
	}
	status, err := h.svc.GetReaderSubscriptionStatus(r.Context(), uid, email, publisherID)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, status)
}

// PATCH /v1/me/subscriptions/{id} — bascule receiveArticles ou réactive un abonnement lecteur.
func (h *Handler) updateMySubscription(w http.ResponseWriter, r *http.Request) {
	uid, email, ok := h.requireSession(w, r)
	if !ok {
		return
	}
	var in UpdateReaderSubscriptionInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	res, err := h.svc.UpdateReaderSubscription(r.Context(), uid, email, chi.URLParam(r, "id"), in)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, res)
}

// DELETE /v1/me/subscriptions/{id} — désabonne le lecteur sans casser un abonnement payant.
func (h *Handler) deleteMySubscription(w http.ResponseWriter, r *http.Request) {
	uid, email, ok := h.requireSession(w, r)
	if !ok {
		return
	}
	if err := h.svc.DeleteReaderSubscription(r.Context(), uid, email, chi.URLParam(r, "id")); err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]bool{"success": true})
}

// POST /v1/me/subscriptions — abonne le compte connecté à une publication,
// sans ressaisir d'adresse (fiche 01 §2). Corps : { email, publisherId }.
// L'adresse demandée doit être exactement celle du compte ; si elle est
// confirmée côté fournisseur, activation directe, sinon parcours invité.
// Réponse neutre : { success, active } — `active: false` signifie « vérifiez
// votre boîte mail », sans révéler l'existence d'un compte.
func (h *Handler) subscribeSelf(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.userID(w, r)
	if !ok {
		return
	}
	if middleware.Claims(r.Context()) == nil {
		response.Unauthorized(w, "Session de compte requise")
		return
	}
	var in struct {
		Email       string `json:"email"`
		PublisherID string `json:"publisherId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	meta := ConsentMeta{
		Source:      "account_verified",
		IPHash:      hashSubscribeIP(r),
		UserAgent:   r.Header.Get("User-Agent"),
		TextVersion: ConsentTextVersion,
	}
	res, err := h.svc.SubscribeSelfWithMeta(r.Context(), uid, in.Email, in.PublisherID, meta)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]any{"success": true, "active": res.Active})
}

// hashSubscribeIP hache l'IP cliente avec un sel (jamais l'IP en clair).
func hashSubscribeIP(r *http.Request) string {
	ip := strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-For"), ",")[0])
	if ip == "" {
		ip = strings.TrimSpace(r.Header.Get("X-Real-IP"))
	}
	if ip == "" {
		if host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr)); err == nil {
			ip = host
		} else {
			ip = strings.TrimSpace(r.RemoteAddr)
		}
	}
	if ip == "" {
		return ""
	}
	salt := strings.TrimSpace(os.Getenv("NEWSLETTER_UNSUB_SECRET"))
	if salt == "" {
		salt = "qoe-consent-v1"
	}
	sum := sha256.Sum256([]byte(salt + "|" + ip))
	return hex.EncodeToString(sum[:])
}

// GET /v1/newsletters?publisherId= — liste des newsletters du créateur.
func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.userID(w, r)
	if !ok {
		return
	}
	items, err := h.svc.ListIssues(r.Context(), uid, r.URL.Query().Get("publisherId"))
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]any{"items": items})
}

// GET /v1/newsletters/articles?publisherId= — articles publiés rattachables
// à une newsletter (sélecteur du studio).
func (h *Handler) listArticles(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.userID(w, r)
	if !ok {
		return
	}
	items, err := h.svc.ListLinkableArticles(r.Context(), uid, r.URL.Query().Get("publisherId"))
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]any{"items": items})
}

// POST /v1/newsletters — crée un brouillon.
func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.userID(w, r)
	if !ok {
		return
	}
	var in CreateInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	issue, err := h.svc.CreateDraft(r.Context(), uid, in)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, issue)
}

// POST /v1/newsletters/digest — génère un brouillon depuis les articles
// récents. Aucun envoi : le créateur relit puis passe par /send.
func (h *Handler) createDigest(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.userID(w, r)
	if !ok {
		return
	}
	var in DigestInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	issue, err := h.svc.CreateDigestDraft(r.Context(), uid, in)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, issue)
}

// PATCH /v1/newsletters/{id} — met à jour un brouillon.
func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.userID(w, r)
	if !ok {
		return
	}
	var in CreateInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	issue, err := h.svc.UpdateDraft(r.Context(), uid, chi.URLParam(r, "id"), in)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, issue)
}

// DELETE /v1/newsletters/{id} — supprime un brouillon.
func (h *Handler) delete(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.userID(w, r)
	if !ok {
		return
	}
	if err := h.svc.DeleteDraft(r.Context(), uid, chi.URLParam(r, "id")); err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]bool{"success": true})
}

// POST /v1/newsletters/{id}/schedule — programme l'envoi d'un brouillon.
func (h *Handler) schedule(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.userID(w, r)
	if !ok {
		return
	}
	var in struct {
		ScheduledAt string `json:"scheduledAt"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	scheduledAt, err := time.Parse(time.RFC3339, strings.TrimSpace(in.ScheduledAt))
	if err != nil {
		response.BadRequest(w, errInvalidSchedule.Error())
		return
	}
	issue, err := h.svc.Schedule(r.Context(), uid, chi.URLParam(r, "id"), scheduledAt)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, issue)
}

// DELETE /v1/newsletters/{id}/schedule — annule la programmation d'envoi.
func (h *Handler) cancelSchedule(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.userID(w, r)
	if !ok {
		return
	}
	issue, err := h.svc.CancelSchedule(r.Context(), uid, chi.URLParam(r, "id"))
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, issue)
}

// POST /v1/newsletters/{id}/send — déclenche l'envoi (asynq).
func (h *Handler) send(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.userID(w, r)
	if !ok {
		return
	}
	if err := h.svc.Send(r.Context(), uid, chi.URLParam(r, "id")); err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]bool{"success": true})
}

// GET /v1/newsletters/stats?publisherId= — clics agrégés des e-mails de la
// publication (totaux, liens, messages).
func (h *Handler) clickStats(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.userID(w, r)
	if !ok {
		return
	}
	stats, err := h.svc.EmailClickStats(r.Context(), uid, r.URL.Query().Get("publisherId"))
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, stats)
}

// GET /v1/newsletters/sender — adresse d'envoi fixe de la publication.
func (h *Handler) senderIdentity(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.userID(w, r)
	if !ok {
		return
	}
	id, err := h.svc.SenderIdentity(r.Context(), uid, r.URL.Query().Get("publisherId"))
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, id)
}

// GET /v1/email/click/{token} — redirecteur interne des liens e-mail suivis.
// Le jeton est opaque ; la destination est stockée en base (aucun paramètre
// d'URL accepté, pas d'open redirect). Le compteur est incrémenté avant le
// 302, sans jamais bloquer la redirection si l'écriture échoue.
func (h *Handler) trackClick(w http.ResponseWriter, r *http.Request) {
	destination, err := h.svc.RecordEmailClick(r.Context(), chi.URLParam(r, "token"))
	if err != nil {
		if errors.Is(err, emailtrack.ErrLinkNotFound) {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte("Lien inconnu ou expiré."))
			return
		}
		h.handleErr(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Location", destination)
	w.WriteHeader(http.StatusFound)
}

// GET & POST /v1/newsletters/unsubscribe?pub=&email=&sig= — désabonnement
// one-click (RFC 8058) : désactive receiveArticles après vérification HMAC timing-safe.
func (h *Handler) unsubscribe(w http.ResponseWriter, r *http.Request) {
	pubID := r.URL.Query().Get("pub")
	if pubID == "" {
		pubID = r.URL.Query().Get("publisherId")
	}
	email := r.URL.Query().Get("email")
	sig := r.URL.Query().Get("sig")

	if pubID == "" || email == "" {
		response.BadRequest(w, "pub et email requis")
		return
	}

	// 🛡️ Vérification cryptographique HMAC timing-safe (RFC 8058 anti-IDOR)
	if !workers.VerifyUnsubscribe(pubID, email, sig) {
		response.Forbidden(w, "Signature de désabonnement invalide ou expirée")
		return
	}

	if err := h.svc.Unsubscribe(r.Context(), pubID, email); err != nil {
		h.handleErr(w, err)
		return
	}

	if r.Method == http.MethodPost {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("Unsubscribed successfully"))
		return
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write([]byte(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Désabonnement réussi</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,sans-serif;background:#f9fafb;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;-webkit-font-smoothing:antialiased;">
<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;box-shadow:0 4px 20px rgba(0,0,0,0.04);padding:40px 32px;max-width:440px;width:100%;text-align:center;">
<div style="width:48px;height:48px;background:#f0fdf4;border:1px solid #dcfce7;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 16px;font-size:22px;color:#16a34a;">✓</div>
<h1 style="font-size:20px;font-weight:600;color:#111827;margin:0 0 8px;letter-spacing:-0.01em;">Vous êtes désabonné(e)</h1>
<p style="font-size:14px;line-height:1.6;color:#6b7280;margin:0 0 24px;">Vous ne recevrez plus les e-mails ni les newsletters de cette publication. Vous pouvez vous réabonner à tout moment depuis le site.</p>
<a href="https://qoe.fi" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-size:13px;font-weight:500;padding:10px 24px;border-radius:9999px;transition:background 0.2s;">Retourner à l'accueil</a>
</div></body></html>`))
}

// keep traite le lien « Rester abonné » du rappel d'inactivité. La signature
// HMAC est vérifiée en temps constant avant toute lecture/écriture ; un clic
// sur un abonnement désabonné ou supprimé ne réactive rien.
func (h *Handler) keep(w http.ResponseWriter, r *http.Request) {
	pubID := r.URL.Query().Get("pub")
	if pubID == "" {
		pubID = r.URL.Query().Get("publisherId")
	}
	email := r.URL.Query().Get("email")
	sig := r.URL.Query().Get("sig")
	if pubID == "" || email == "" || sig == "" {
		response.BadRequest(w, "pub, email et sig requis")
		return
	}
	if !articles.VerifyKeep(pubID, email, sig) {
		response.Forbidden(w, "Signature de maintien d'abonnement invalide")
		return
	}
	res, err := h.svc.KeepSubscription(r.Context(), pubID, email)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	if r.Method == http.MethodPost {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		switch res.Outcome {
		case KeepReactivated:
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte("Subscription kept"))
		case KeepAlreadyUnsubscribed:
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte("Already unsubscribed"))
		default:
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte("Subscription not found"))
		}
		return
	}
	renderKeepPage(w, res.Locale, res.Outcome, publicurl.Reader())
}

// renderKeepPage affiche une page HTML autonome et localisée pour le clic
// « Rester abonné » (même coquille inline que la confirmation/désinscription).
func renderKeepPage(w http.ResponseWriter, locale string, outcome KeepOutcome, homeURL string) {
	en := strings.HasPrefix(strings.ToLower(strings.TrimSpace(locale)), "en")
	status := http.StatusOK
	icon, iconBg, iconColor := "✓", "#f0fdf4", "#16a34a"
	var title, body, home string
	switch outcome {
	case KeepReactivated:
		if en {
			title = "You're still subscribed"
			body = "Your subscription to this publication remains active: you will keep receiving its emails. You can unsubscribe at any time using the link in every email."
			home = "Back to home"
		} else {
			title = "Vous restez abonné(e)"
			body = "Votre abonnement à cette publication reste actif : vous continuerez à recevoir ses e-mails. Vous pouvez vous désabonner à tout moment grâce au lien présent dans chaque e-mail."
			home = "Retourner à l'accueil"
		}
	case KeepAlreadyUnsubscribed:
		icon, iconBg, iconColor = "i", "#f4f4f5", "#52525b"
		if en {
			title = "Subscription not reactivated"
			body = "This subscription is unsubscribed or your address is blocked: we will not email you again for this publication. Nothing was changed."
			home = "Back to home"
		} else {
			title = "Abonnement non réactivé"
			body = "Cet abonnement est désabonné ou votre adresse est bloquée : nous ne vous enverrons plus d'e-mails pour cette publication. Aucun changement n'a été effectué."
			home = "Retourner à l'accueil"
		}
	default:
		status = http.StatusNotFound
		icon, iconBg, iconColor = "?", "#fef2f2", "#b91c1c"
		if en {
			title = "Subscription not found"
			body = "No subscription matching this link was found. The link may be incomplete or out of date."
			home = "Back to home"
		} else {
			title = "Abonnement introuvable"
			body = "Aucun abonnement correspondant à ce lien n'a été trouvé. Le lien est peut-être incomplet ou obsolète."
			home = "Retourner à l'accueil"
		}
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	_, _ = fmt.Fprintf(w, `<!DOCTYPE html><html lang="%s"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>%s</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,sans-serif;background:#f9fafb;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;-webkit-font-smoothing:antialiased;">
<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;box-shadow:0 4px 20px rgba(0,0,0,0.04);padding:40px 32px;max-width:440px;width:100%%;text-align:center;">
<div style="width:48px;height:48px;background:%s;border-radius:50%%;display:flex;align-items:center;justify-content:center;margin:0 auto 16px;font-size:22px;color:%s;">%s</div>
<h1 style="font-size:20px;font-weight:600;color:#111827;margin:0 0 8px;letter-spacing:-0.01em;">%s</h1>
<p style="font-size:14px;line-height:1.6;color:#6b7280;margin:0 0 24px;">%s</p>
<a href="%s" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-size:13px;font-weight:500;padding:10px 24px;border-radius:9999px;">%s</a>
</div></body></html>`, map[bool]string{true: "en", false: "fr"}[en], html.EscapeString(title), iconBg, iconColor, icon, html.EscapeString(title), html.EscapeString(body), html.EscapeString(homeURL), html.EscapeString(home))
}

// confirmTexts localise une page de confirmation (succès comme erreur) : la
// langue de l'abonné quand on la connaît, "fr" sinon. Les pages sont lues
// par un humain qui clique depuis son email — jamais de JSON brut dans un
// navigateur (le POST, lui, reste JSON pour les clients API).
func confirmTexts(locale string) (title, body, resend, resent, home string) {
	if strings.HasPrefix(strings.ToLower(locale), "en") {
		return "This link has expired",
			"Confirmation links are single-use and expire. If your subscription is still pending, get a fresh link below — otherwise you're already subscribed.",
			"Send me a new link",
			"If your subscription is pending, a new link was just sent. Otherwise you're already subscribed — check your inbox.",
			"Back to home"
	}
	return "Ce lien a expiré",
		"Les liens de confirmation sont à usage unique et expirent. Si votre inscription est en attente, recevez un nouveau lien ci-dessous — sinon, vous êtes déjà abonné.",
		"Recevoir un nouveau lien",
		"Si votre inscription est en attente, un nouveau lien vient de vous être envoyé. Sinon, vous êtes déjà abonné — vérifiez votre boîte mail.",
		"Retourner à l'accueil"
}

// renderConfirmErrorPage rend une page HTML d'échec de confirmation (même
// coquille inline que le succès — pas de dépendance au front). resend=true
// affiche le bouton de renvoi (params fiables : signature vérifiée) qui
// re-POSTe vers /v1/home/subscribe en même origine (rate-limit anti-abus
// conservé) puis un message neutre (ne révèle ni l'existence ni l'état).
func renderConfirmErrorPage(w http.ResponseWriter, locale, heading, body string, resend bool) {
	title, text, resendLabel, resentMsg, homeLabel := confirmTexts(locale)
	if heading != "" {
		title = heading
	}
	if body != "" {
		text = body
	}
	button := ""
	script := ""
	if resend {
		button = `<button id="resend" style="display:inline-block;background:#111827;color:#ffffff;border:0;cursor:pointer;font-size:13px;font-weight:500;padding:10px 24px;border-radius:9999px;">` + resendLabel + `</button>
<p id="resend-msg" style="font-size:13px;line-height:1.6;color:#6b7280;margin:12px 0 0;min-height:20px;"></p>`
		script = `<script>
document.getElementById('resend').onclick = async (e) => {
  const btn = e.target;
  btn.disabled = true;
  try {
    const q = new URLSearchParams(location.search);
    const r = await fetch('/v1/home/subscribe', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email: q.get('email'), publisherId: q.get('pub') || q.get('publisherId')})
    });
    document.getElementById('resend-msg').textContent = ` + "`" + resentMsg + "`" + `;
  } catch (_) {
    document.getElementById('resend-msg').textContent = ` + "`" + resentMsg + "`" + `;
  }
};
</script>`
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write([]byte(`<!DOCTYPE html><html lang="` + html.EscapeString(locale) + `"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>` + html.EscapeString(title) + `</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,sans-serif;background:#f9fafb;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;-webkit-font-smoothing:antialiased;">
<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;box-shadow:0 4px 20px rgba(0,0,0,0.04);padding:40px 32px;max-width:440px;width:100%;text-align:center;">
<div style="width:48px;height:48px;background:#fef3c7;border:1px solid #fde68a;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 16px;font-size:22px;color:#d97706;">!</div>
<h1 style="font-size:20px;font-weight:600;color:#111827;margin:0 0 8px;letter-spacing:-0.01em;">` + html.EscapeString(title) + `</h1>
<p style="font-size:14px;line-height:1.6;color:#6b7280;margin:0 0 24px;">` + html.EscapeString(text) + `</p>
` + button + `
<div style="margin-top:16px;"><a href="https://qoe.fi" style="display:inline-block;color:#6b7280;text-decoration:underline;font-size:13px;">` + html.EscapeString(homeLabel) + `</a></div>
</div>` + script + `</body></html>`))
}

// GET & POST /v1/newsletters/confirm?pub=&email=&token=&sig= — confirmation
// double opt-in : le lien signé (HMAC timing-safe) envoyé par email valide la
// possession de la boîte et active receiveArticles. Token à usage unique : un
// lien rejoué (déjà consommé) répond 409 « déjà utilisé » — jamais une 500.
// En GET (navigateur), TOUS les échecs rendent une page HTML lisible (jamais
// de JSON brut) ; le 409 propose le renvoi d'un lien frais. En POST (clients
// API), les erreurs restent JSON.
func (h *Handler) confirm(w http.ResponseWriter, r *http.Request) {
	pubID := r.URL.Query().Get("pub")
	if pubID == "" {
		pubID = r.URL.Query().Get("publisherId")
	}
	email := r.URL.Query().Get("email")
	token := r.URL.Query().Get("token")
	sig := r.URL.Query().Get("sig")
	isBrowser := r.Method == http.MethodGet

	// Langue best-effort (même en échec : un abonné inconnu qui clique un
	// vieux lien reçoit quand même une page propre, en français par défaut).
	locale := "fr"
	if pubID != "" && email != "" {
		if raw := h.svc.ConfirmLocaleRaw(r.Context(), pubID, email); raw != "" {
			locale = workers.NormalizeEmailLocale(raw)
		}
	}

	if pubID == "" || email == "" || token == "" {
		if isBrowser {
			// Lien tronqué/inutilisable : même page (le message « expiré »
			// couvre les liens morts — pas de jargon technique).
			w.WriteHeader(http.StatusBadRequest)
			renderConfirmErrorPage(w, locale, "", "", false)
			return
		}
		response.BadRequest(w, "pub, email et token requis")
		return
	}

	// 🛡️ Signature HMAC timing-safe (miroir de l'unsubscribe RFC 8058) : le
	// token (hash md5 non secret, jamais réutilisé) est blindé par la sig.
	// Params non fiables ici : page d'erreur SANS renvoi (on ne re-POSTe
	// jamais des paramètres forgés).
	if !workers.VerifyConfirm(pubID, email, sig) {
		if isBrowser {
			w.WriteHeader(http.StatusForbidden)
			renderConfirmErrorPage(w, locale, "", "", false)
			return
		}
		response.Forbidden(w, "Lien de confirmation invalide")
		return
	}

	if err := h.svc.ConfirmSubscriber(r.Context(), pubID, email, token); err != nil {
		if isBrowser {
			w.WriteHeader(http.StatusConflict)
			renderConfirmErrorPage(w, locale, "", "", true)
			return
		}
		h.handleConfirmErr(w, err)
		return
	}

	if r.Method == http.MethodPost {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("Subscription confirmed"))
		return
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write([]byte(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Abonnement confirmé</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,sans-serif;background:#f9fafb;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;-webkit-font-smoothing:antialiased;">
<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;box-shadow:0 4px 20px rgba(0,0,0,0.04);padding:40px 32px;max-width:440px;width:100%;text-align:center;">
<div style="width:48px;height:48px;background:#f0fdf4;border:1px solid #dcfce7;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 16px;font-size:22px;color:#16a34a;">✓</div>
<h1 style="font-size:20px;font-weight:600;color:#111827;margin:0 0 8px;letter-spacing:-0.01em;">Abonnement confirmé !</h1>
<p style="font-size:14px;line-height:1.6;color:#6b7280;margin:0 0 24px;">Votre adresse email est validée : vous recevrez désormais les nouvelles publications. Chaque email contiendra un lien de désabonnement en un clic.</p>
<a href="https://qoe.fi" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-size:13px;font-weight:500;padding:10px 24px;border-radius:9999px;">Retourner à l'accueil</a>
</div></body></html>`))
}

// handleConfirmErr mappe les erreurs de confirmation — un token inconnu ou
// expiré est un 409 (le lien ne peut plus rien confirmer), pas une 500.
func (h *Handler) handleConfirmErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, errConfirmInvalid):
		response.Error(w, http.StatusConflict, "Lien de confirmation invalide ou déjà utilisé")
	case errors.Is(err, pgx.ErrNoRows):
		response.Error(w, http.StatusConflict, "Lien de confirmation invalide ou déjà utilisé")
	default:
		log.Printf("[newsletters] confirm: %v", err)
		response.Internal(w)
	}
}
