package workers

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"log"

	"github.com/hibiken/asynq"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/comms"
	"github.com/qoefi/api/internal/modules/admin"
	"github.com/qoefi/api/internal/publicurl"
	"github.com/qoefi/api/internal/queue"
)

// StaffCampaignWorker exécute les tranches des campagnes administratives
// (TaskStaffCampaign, file `default` — volumes faibles supervisés, pas de
// quotas à séparer comme pour les listes fraîches). Une exécution traite une
// tranche plafonnée puis rend la main : s'il reste des livraisons, elle
// ré-enfile elle-même la tranche suivante avec un délai.
type StaffCampaignWorker struct {
	pool     *pgxpool.Pool
	svc      *admin.Service
	provider EmailProvider
	from     string
	ac       *asynq.Client
}

func NewStaffCampaignWorker(pool *pgxpool.Pool, svc *admin.Service) *StaffCampaignWorker {
	return &StaffCampaignWorker{pool: pool, svc: svc}
}

// SetEmailProvider branche le fournisseur d'envoi partagé.
func (w *StaffCampaignWorker) SetEmailProvider(p EmailProvider, from string) {
	w.provider = p
	w.from = from
}

// SetAsynqClient branche le client pour ré-enfiler la tranche suivante.
func (w *StaffCampaignWorker) SetAsynqClient(ac *asynq.Client) { w.ac = ac }

// HandleStaffCampaign traite une tranche. Idempotent : rejouer la tâche ne
// réenvoie jamais deux fois à la même adresse (réclamation
// `FOR UPDATE SKIP LOCKED`, livraisons déjà traitées ignorées).
func (w *StaffCampaignWorker) HandleStaffCampaign(ctx context.Context, t *asynq.Task) error {
	var p queue.StaffCampaignPayload
	if err := json.Unmarshal(t.Payload(), &p); err != nil {
		return fmt.Errorf("payload campagne staff: %w", err)
	}
	if p.CampaignID == "" {
		return fmt.Errorf("campaignId manquant")
	}
	if w.provider == nil {
		log.Printf("[staff-campaign] %s : aucun fournisseur email configuré (EMAIL_PROVIDER), tranche ignorée", p.CampaignID)
		return nil
	}
	// Arrêt d'urgence global : mise en pause, pas de clôture abusive.
	if paused, err := w.svc.PauseCampaignForKill(ctx, p.CampaignID); err != nil {
		return err
	} else if paused {
		return nil
	}

	claims, err := w.svc.ClaimCampaignChunk(ctx, p.CampaignID, 100)
	if err != nil {
		return err
	}
	for _, c := range claims {
		msg, buildErr := w.buildCampaignEmail(ctx, p.CampaignID, c)
		if buildErr != nil {
			_ = w.svc.MarkCampaignResult(ctx, p.CampaignID, c.DeliveryID, false, buildErr.Error())
			continue
		}
		if sendErr := w.provider.Send(ctx, msg); sendErr != nil {
			log.Printf("[staff-campaign] %s → %s : %v", p.CampaignID, c.Email, sendErr)
			_ = w.svc.MarkCampaignResult(ctx, p.CampaignID, c.DeliveryID, false, sendErr.Error())
			continue
		}
		_ = w.svc.MarkCampaignResult(ctx, p.CampaignID, c.DeliveryID, true, "")
	}

	finished, err := w.svc.FinishCampaignIfDrained(ctx, p.CampaignID)
	if err != nil {
		return err
	}
	if !finished && w.ac != nil {
		if err := queue.PublishStaffCampaignDelayed(w.ac,
			queue.StaffCampaignPayload{CampaignID: p.CampaignID},
			admin.SendChunkDelay()); err != nil {
			return fmt.Errorf("ré-enfilement campagne %s: %w", p.CampaignID, err)
		}
	}
	return nil
}

// buildCampaignEmail construit le message : langue résolue (FR par défaut
// documenté, EN si connue et fournie), variables substituées avec échappement,
// désinscription en un clic quand il y a une publication — sinon mention des
// préférences du compte, jamais de lien inventé.
func (w *StaffCampaignWorker) buildCampaignEmail(ctx context.Context, campaignID string, c admin.CampaignClaim) (EmailMessage, error) {
	info, err := w.svc.CampaignSendContext(ctx, campaignID, c.Email)
	if err != nil {
		return EmailMessage{}, err
	}
	// Lien de désinscription : seulement s'il mène à une vraie désinscription
	// en un clic (abonnés d'une publication, promesse de lancement). Sans
	// publication, pas d'en-tête mensonger : le corps renvoie vers les
	// préférences de notification du compte.
	unsub := ""
	switch {
	case info.InterestID != "":
		// Lancement de feature : retrait de la promesse, pas de la newsletter.
		unsub, err = w.svc.FeatureUnsubscribeURL(info.InterestID)
		if err != nil {
			return EmailMessage{}, err
		}
	case info.PublisherID != "":
		unsub = buildUnsubURL(info.PublisherID, c.Email)
	}
	return composeStaffCampaignEmail(info, c.Email, w.from, unsub), nil
}

// composeStaffCampaignEmail construit le message à partir du contexte résolu
// (fonction pure, testable sans base) : slogan/objet dans la langue de
// l'abonné, HTML échappé par la coquille commune, alternative texte dérivée
// du HTML et pied de page légal (raison de réception + désinscription ou
// préférences).
func composeStaffCampaignEmail(info admin.CampaignSendContext, email, from, unsub string) EmailMessage {
	subject, body := info.SubjectFR, info.BodyFR
	locale := "fr"
	if info.Locale == "en" && info.SubjectEN != "" && info.BodyEN != "" {
		subject, body = info.SubjectEN, info.BodyEN
		locale = "en"
	}
	consent := ""
	switch {
	case info.InterestID != "":
		consent = T(locale,
			"Vous recevez cet e-mail car vous avez demandé à être informé(e) de ce lancement.",
			"You receive this email because you asked to be notified about this launch.")
	case info.PublisherID != "":
		consent = T(locale,
			"Vous recevez cet e-mail car vous êtes abonné(e) à "+info.PublisherName+".",
			"You receive this email because you subscribed to "+info.PublisherName+".")
	default:
		prefsURL := html.EscapeString(publicurl.Reader() + "/settings/notifications")
		if locale == "en" {
			body += fmt.Sprintf(`<p>You receive this email because you have a qoe.fi account. <a href="%s">Manage your notification preferences</a>.</p>`, prefsURL)
			consent = "You receive this email because you have a qoe.fi account."
		} else {
			body += fmt.Sprintf(`<p>Vous recevez cet e-mail car vous avez un compte sur qoe.fi. <a href="%s">Gérer mes préférences de notification</a>.</p>`, prefsURL)
			consent = "Vous recevez cet e-mail car vous avez un compte sur qoe.fi."
		}
	}
	body = admin.RenderCampaignVars(body, info.PublisherName, unsub)
	htmlBody := renderEmailLayoutFor(locale, consent, info.PublisherName, "", "", subject, subject, body, unsub, "")
	msg := EmailMessage{
		From:    from,
		To:      email,
		Subject: subject,
		HTML:    htmlBody,
		// Le stockage ne fournit que le corps HTML : on dérive une vraie
		// alternative texte (sans balises) pour les filtres anti-spam.
		Text:        comms.HTMLToText(htmlBody),
		IsBulk:      true,
		MessageType: "staff.campaign",
		PublisherID: info.PublisherID,
	}
	if info.PublisherName != "" {
		msg.From = fmt.Sprintf("%s <%s>", info.PublisherName, from)
	}
	if unsub != "" {
		msg.ListUnsubscribe = unsub
	}
	return msg
}
