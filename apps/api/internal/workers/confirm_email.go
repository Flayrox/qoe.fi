package workers

// =====================================================================
// ✅ SubscriberMailer — socle commun des emails d'abonnés (double opt-in)
// =====================================================================
// Un seul cœur au service des deux emails transactionnels d'abonné :
//   - TaskSubscriberConfirm : l'email de confirmation double opt-in,
//     envoyé après une inscription publique (POST /v1/home/subscribe) ;
//   - TaskSubscriberWelcome : l'email de bienvenue, envoyé après le clic
//     sur le lien de confirmation (voir welcome_email.go).
//
// Le lien de confirmation est signé HMAC-SHA256 (miroir de l'unsubscribe
// RFC 8058 : SignUnsubscribe/VerifyUnsubscribe) et pointe vers
// GET|POST /v1/newsletters/confirm, qui confirme l'abonnement.
//
// Le contenu est rendu par le moteur email_content.go : langue de
// l'abonné (Subscriber.locale), personnalisation par publication
// (Publication.emailSettings), coquille multipart texte+HTML orientée
// délivrabilité.
//
// Idempotence : si l'abonné a déjà confirmé (token effacé), l'email de
// confirmation est ignoré (pas de spam à la re-inscription, pas d'erreur
// asynq). Inactif sans fournisseur email configuré (EMAIL_PROVIDER).

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"log"
	"net/url"
	"strings"
	"time"

	"github.com/hibiken/asynq"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/qoefi/api/internal/comms"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/publicurl"
	"github.com/qoefi/api/internal/queue"
	"github.com/qoefi/api/internal/subscriptions"
)

// subscriberMailer porte le pool + le fournisseur email partagés par les
// workers d'emails d'abonnés.
type subscriberMailer struct {
	pool     *pgxpool.Pool
	provider EmailProvider
	from     string
}

// SetEmailProvider branche le fournisseur email partagé (nil → worker inactif).
func (m *subscriberMailer) SetEmailProvider(p EmailProvider, from string) {
	m.provider = p
	m.from = from
}

// fromAddress retourne l'expéditeur par défaut (fallback noreply@qoe.fi).
func (m *subscriberMailer) fromAddress() string {
	if m.from != "" {
		return m.from
	}
	return "noreply@qoe.fi"
}

// ── Signature HMAC des liens de confirmation ─────────────────────────

// SignConfirm génère la signature HMAC-SHA256 d'un lien de confirmation
// (pub + email) — miroir exact de SignUnsubscribe.
func SignConfirm(pubID, email string) string {
	return SignUnsubscribe("confirm:"+pubID, email)
}

// VerifyConfirm valide la signature d'un lien de confirmation de manière
// timing-safe (crypto/subtle côté VerifyUnsubscribe).
func VerifyConfirm(pubID, email, sig string) bool {
	return VerifyUnsubscribe("confirm:"+pubID, email, sig)
}

// buildConfirmURL construit le lien de confirmation signé (HMAC).
func buildConfirmURL(base, pubID, email, token string) string {
	sig := SignConfirm(pubID, email)
	return fmt.Sprintf("%s/v1/newsletters/confirm?pub=%s&email=%s&token=%s&sig=%s",
		base,
		url.QueryEscape(pubID), url.QueryEscape(email),
		url.QueryEscape(token), sig)
}

// injectConfirmLink remplace le placeholder « TOKEN » de la coquille par le
// vrai lien signé. Dans le HTML, la coquille a échappé l'URL (&amp;) : on
// remplace la forme échappée par la forme échappée du vrai lien, sinon le
// placeholder token=TOKEN resterait dans l'e-mail envoyé.
func injectConfirmLink(htmlPart, textPart, base, pubID, email, token string) (string, string) {
	link := buildConfirmURL(base, pubID, email, token)
	placeholder := buildConfirmURL(base, pubID, email, "TOKEN")
	htmlPart = strings.ReplaceAll(htmlPart, html.EscapeString(placeholder), html.EscapeString(link))
	textPart = strings.ReplaceAll(textPart, placeholder, link)
	return htmlPart, textPart
}

// ── Worker de confirmation ───────────────────────────────────────────

// ConfirmEmailWorker envoie les emails de confirmation (TaskSubscriberConfirm).
type ConfirmEmailWorker struct {
	subscriberMailer
}

// NewConfirmEmailWorker construit le worker. Inactif tant que
// SetEmailProvider n'a pas été appelé (les tâches sont alors ignorées).
func NewConfirmEmailWorker(pool *pgxpool.Pool) *ConfirmEmailWorker {
	return &ConfirmEmailWorker{subscriberMailer{pool: pool}}
}

// HandleSubscriberConfirm traite TaskSubscriberConfirm.
func (w *ConfirmEmailWorker) HandleSubscriberConfirm(ctx context.Context, t *asynq.Task) error {
	var p queue.SubscriberConfirmPayload
	if err := json.Unmarshal(t.Payload(), &p); err != nil {
		return err
	}
	if p.Email == "" || p.PublisherID == "" {
		log.Printf("[confirm] payload incomplet : %v", p)
		return nil
	}
	if w.provider == nil {
		log.Printf("[confirm] aucun fournisseur email configuré (EMAIL_PROVIDER), email %s ignoré", p.Email)
		return nil
	}
	// Arrêt d'urgence global (workers-email-kill) : la tâche est consommée
	// sans envoi. La demande reste en attente en base (token intact) : le
	// destinataire peut redemander un lien, qui invalidera celui-ci.
	if comms.EmailKillEngaged(ctx, w.pool) {
		log.Printf("[confirm] arrêt d'urgence actif, email %s non envoyé (demande conservée)", p.Email)
		return nil
	}

	q := db.New(w.pool)
	info, err := q.GetPendingConfirmation(ctx, db.GetPendingConfirmationParams{
		Email:       p.Email,
		PublisherId: p.PublisherID,
	})
	if err != nil {
		// Déjà confirmé (ou abonné inexistant) → rien à faire, pas d'erreur :
		// une re-inscription ne doit jamais re-déclencher un envoi.
		log.Printf("[confirm] %s / %s : déjà confirmé ou absent (%v)", p.Email, p.PublisherID, err)
		return nil
	}

	locale := NormalizeEmailLocale(info.Locale)
	// Freemium (décision produit) : les overrides pro sans droit effectif
	// sont ignorés ici (seconde barrière — la première est à la sauvegarde).
	// Droit lu des octrois (source unique), jamais du JSON (forgeable).
	prefs := ApplyTier(ParseEmailPrefs(info.EmailSettings),
		subscriptions.HasPro(ctx, w.pool, p.PublisherID, time.Now()))
	pubURL := publicationPublicURL(info.Subdomain, info.CustomDomain)
	base := publicurl.Base()
	msg := BuildSubscriberEmail(&w.subscriberMailer, SubscriberEmailSpec{
		Template: EmailTemplateConfirm,
		Locale:   locale,
		Email:    p.Email,
		PubID:    p.PublisherID,
		PubName:  info.PublisherName,
		PubURL:   pubURL,
		Accent:   PubAccentColor(info.AccentColor),
		LogoURL:  PubLogoURL(info.LogoUrl),
	}, prefs)
	// Le vrai lien signé remplace le placeholder de la coquille confirm.
	msg.HTML, msg.Text = injectConfirmLink(msg.HTML, msg.Text, base, p.PublisherID, p.Email, info.ConfirmationToken.String)

	if err := w.provider.Send(ctx, msg); err != nil {
		return fmt.Errorf("confirm: envoi à %s: %w", p.Email, err)
	}
	log.Printf("[confirm] email de confirmation envoyé à %s (%s) [%s]", p.Email, p.PublisherID, locale)
	return nil
}
