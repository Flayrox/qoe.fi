package settings

// =====================================================================
// 📧 Réglages email transactionnels par publication
// =====================================================================
// Les créateurs personnalisent les emails automatiques envoyés à leurs
// abonnés (confirmation double opt-in, bienvenue) via
//   GET  /v1/settings/email?publisherId=…
//   PATCH /v1/settings/email  { publisherId, settings }
//
// Ce qui se règle : logo d'en-tête + activation du bienvenue (gratuit) ;
// nom d'expéditeur, reply-to, accent, sujets, aperçus, note de pied,
// corps du bienvenue (PRO, version unique — fini le par-langue). La langue
// d'AFFICHAGE suit chaque abonné (Subscriber.locale, captée à l'inscription)
// via les défauts plateforme localisés (gratuits). Palier lu des octrois
// (source unique) : sanitize à la sauvegarde + enforcement au rendu.
//
// La validation est faite par workers.ParseEmailPrefs (source de vérité
// unique, bornes strictes) : toute valeur invalide est ignorée, jamais
// bloquante. Ce qui est stocké est la version assainie.

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/response"
	"github.com/qoefi/api/internal/subscriptions"
	"github.com/qoefi/api/internal/workers"
)

// GetEmailSettings renvoie l'identité par défaut de la publication
// (pré-remplissage du formulaire), les réglages assainis AU PALIER
// (les overrides pro d'une publication gratuite sont déjà retirés ici —
// / le studio verrouille en plus côté UI) et le palier lui-même.
func (s *Service) GetEmailSettings(ctx context.Context, userID, publisherID string) (map[string]any, error) {
	if err := s.authorizeSettings(ctx, userID, publisherID); err != nil {
		return nil, err
	}
	row, err := s.q.GetPublisherEmailDefaults(ctx, publisherID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errNotFound
		}
		return nil, err
	}
	clean := workers.ApplyTier(workers.ParseEmailPrefs(row.EmailSettings),
		subscriptions.HasPro(ctx, s.pool, publisherID, time.Now()))
	out := map[string]any{
		"publisherName": row.Name,
		"emailSettings": clean,
		"emailPro":      subscriptions.HasPro(ctx, s.pool, publisherID, time.Now()),
		// Langues d'emails disponibles (QOE_EMAIL_LOCALES, défaut fr,en) :
		// le panneau studio génère ses onglets de langue depuis cette liste —
		// ajouter une langue côté serveur suffit, zéro front à déployer.
		"locales": workers.EmailLocales(),
	}
	if row.AccentColor.Valid && row.AccentColor.String != "" {
		out["accentColor"] = row.AccentColor.String
	}
	if row.LogoUrl.Valid && row.LogoUrl.String != "" {
		out["logoUrl"] = row.LogoUrl.String
	}
	return out, nil
}

// UpdateEmailSettings valide et enregistre les réglages email d'une
// publication (PATCH partiel : les champs absents retombent sur les
// défauts plateforme localisés). Freemium : les overrides pro d'une
// publication gratuite sont RETIRÉS avant stockage (première barrière —
// le rendu refiltre avec le palier lu en base). Les clés par langue
// (welcomeBodies, confirm.fr…) tombent toujours (plus lues nulle part).
func (s *Service) UpdateEmailSettings(ctx context.Context, userID, publisherID string, raw json.RawMessage) (map[string]any, error) {
	if err := s.authorizeSettings(ctx, userID, publisherID); err != nil {
		return nil, err
	}
	// Un brouillon de réglages reste un petit objet : borner l'entrée évite de
	// parser un JSON arbitrairement gros dans le service avant tout contrôle.
	if len(raw) > 64*1024 {
		return nil, invalid("réglages email trop volumineux")
	}
	// Existence (404 si inconnue) ; le palier est relu à l'instant via les
	// octrois (pas la valeur lue ici — temps réel, même sémantique que le rendu).
	if _, err := s.q.GetPublisherEmailDefaults(ctx, publisherID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errNotFound
		}
		return nil, err
	}
	clean := workers.ApplyTier(workers.ParseEmailPrefs(raw),
		subscriptions.HasPro(ctx, s.pool, publisherID, time.Now()))
	// Reply-To payant : l'adresse doit appartenir au créateur (adresse du
	// compte ou domaine de la publication). Une adresse tierce est refusée.
	if clean.ReplyTo != "" && !s.replyToAllowed(ctx, userID, publisherID, clean.ReplyTo) {
		return nil, invalid("replyTo doit être une adresse du créateur (domaine de votre compte ou de votre publication)")
	}
	b, err := json.Marshal(clean)
	if err != nil {
		return nil, err
	}
	if err := s.q.UpdatePublisherEmailSettings(ctx, db.UpdatePublisherEmailSettingsParams{
		PublisherID:   publisherID,
		EmailSettings: string(b),
	}); err != nil {
		return nil, err
	}
	return map[string]any{"emailSettings": clean}, nil
}

// replyToAllowed vérifie que l'adresse de réponse appartient au créateur :
// adresse exacte du compte, même domaine que l'adresse du compte, ou domaine
// personnalisé de la publication. Échec de lecture = refus (défaut sûr).
func (s *Service) replyToAllowed(ctx context.Context, userID, publisherID, addr string) bool {
	addr = strings.ToLower(strings.TrimSpace(addr))
	at := strings.LastIndex(addr, "@")
	if at <= 0 || at == len(addr)-1 || s.pool == nil {
		return false
	}
	domain := addr[at+1:]
	var customDomain, ownerEmail string
	var subdomain *string
	err := s.pool.QueryRow(ctx, `
		SELECT COALESCE(p."customDomain", ''), COALESCE(p.subdomain, ''),
		       COALESCE((SELECT u.email FROM "User" u WHERE u."publisherId" = p.id LIMIT 1), '')
		FROM "Publisher" p WHERE p.id = $1`, publisherID).Scan(&customDomain, &subdomain, &ownerEmail)
	if err != nil {
		return false
	}
	if ownerEmail == "" {
		_ = s.pool.QueryRow(ctx, `SELECT COALESCE(email, '') FROM "User" WHERE id = $1`, userID).Scan(&ownerEmail)
	}
	ownerEmail = strings.ToLower(strings.TrimSpace(ownerEmail))
	if ownerEmail == addr {
		return true
	}
	if ownerEmail != "" {
		if i := strings.LastIndex(ownerEmail, "@"); i > 0 && ownerEmail[i+1:] == domain {
			return true
		}
	}
	if cd := strings.ToLower(strings.TrimSpace(customDomain)); cd != "" && cd == domain {
		return true
	}
	if subdomain != nil {
		if sd := strings.ToLower(strings.TrimSpace(*subdomain)); sd != "" && domain == sd+".qoe.fi" {
			return true
		}
	}
	return false
}

// PreviewEmailSettings rend, sans base ni envoi, les deux emails
// transactionnels (confirmation + bienvenue) dans la langue demandée avec
// les réglages fournis (brouillon du panneau) — ou les réglages stockés si
// absents. Même moteur de rendu que les envois réels (BuildSubscriberEmail
// côté workers) : l'aperçu est fidèle à 100 %.
func (s *Service) PreviewEmailSettings(ctx context.Context, userID, publisherID, locale, template string, draft json.RawMessage) (map[string]any, error) {
	if err := s.authorizeSettings(ctx, userID, publisherID); err != nil {
		return nil, err
	}
	if len(draft) > 64*1024 {
		return nil, invalid("réglages email trop volumineux")
	}
	row, err := s.q.GetSubscriberEmailDefaults(ctx, publisherID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errNotFound
		}
		return nil, err
	}

	// Réglages : brouillon du panneau sinon ceux stockés — TOUJOURS filtrés
	// au palier (un brouillon pro sur une publication gratuite s'aperçoit en
	// défauts : l'aperçu est fidèle à 100 %, y compris au gating).
	prefs := workers.ApplyTier(workers.ParseEmailPrefs(row.EmailSettings),
		subscriptions.HasPro(ctx, s.pool, publisherID, time.Now()))
	if len(draft) > 0 {
		prefs = workers.ApplyTier(workers.ParseEmailPrefs(draft),
			subscriptions.HasPro(ctx, s.pool, publisherID, time.Now()))
	}
	loc := workers.NormalizeEmailLocale(locale)
	tpl := template
	if tpl != workers.EmailTemplateWelcome {
		tpl = workers.EmailTemplateConfirm
	}

	msg := workers.PreviewSubscriberEmail(workers.SubscriberEmailSpec{
		Template: tpl,
		Locale:   loc,
		Email:    "exemple@exemple.fr",
		PubID:    publisherID,
		PubName:  row.PublisherName,
		PubURL:   workers.PublisherPublicURL(row.Subdomain, row.CustomDomain),
		Accent:   workers.PubAccentColor(row.AccentColor),
		LogoURL:  workers.PubLogoURL(row.LogoUrl),
	}, prefs)

	return map[string]any{
		"locale":   loc,
		"template": tpl,
		"subject":  msg.Subject,
		"from":     msg.From,
		"html":     msg.HTML,
		"text":     msg.Text,
	}, nil
}

// ── Handlers HTTP ──────────────────────────────────────────────

func (h *Handler) getEmailSettings(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserID(r.Context())
	if !ok || userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	publisherID := r.URL.Query().Get("publisherId")
	if publisherID == "" {
		response.BadRequest(w, "publisherId requis")
		return
	}
	out, err := h.svc.GetEmailSettings(r.Context(), userID, publisherID)
	if err != nil {
		writeSettingsError(w, err, "getEmailSettings")
		return
	}
	response.OK(w, out)
}

func (h *Handler) updateEmailSettings(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserID(r.Context())
	if !ok || userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	var body struct {
		PublisherID string          `json:"publisherId"`
		Settings    json.RawMessage `json:"settings"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	if body.PublisherID == "" {
		response.BadRequest(w, "publisherId requis")
		return
	}
	out, err := h.svc.UpdateEmailSettings(r.Context(), userID, body.PublisherID, body.Settings)
	if err != nil {
		writeSettingsError(w, err, "updateEmailSettings")
		return
	}
	response.OK(w, out)
}

// previewEmailSettings rend un email transactionnel (confirm|welcome) en
// fr|en avec les réglages en brouillon — même moteur que les envois réels.
func (h *Handler) previewEmailSettings(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserID(r.Context())
	if !ok || userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	var body struct {
		PublisherID string          `json:"publisherId"`
		Locale      string          `json:"locale"`
		Template    string          `json:"template"`
		Settings    json.RawMessage `json:"settings"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	if body.PublisherID == "" {
		response.BadRequest(w, "publisherId requis")
		return
	}
	out, err := h.svc.PreviewEmailSettings(r.Context(), userID, body.PublisherID, body.Locale, body.Template, body.Settings)
	if err != nil {
		writeSettingsError(w, err, "previewEmailSettings")
		return
	}
	response.OK(w, out)
}
