// Package workers — handlers de tâches asynq (newsletter fanout).
package workers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/hibiken/asynq"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/comms"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/emailguard"
	"github.com/qoefi/api/internal/emailsender"
	"github.com/qoefi/api/internal/emailtrack"
	"github.com/qoefi/api/internal/flags"
	"github.com/qoefi/api/internal/modules/articles"
	"github.com/qoefi/api/internal/notifications"
	"github.com/qoefi/api/internal/publicurl"
	"github.com/qoefi/api/internal/queue"
	"github.com/qoefi/api/internal/subscriptions"
)

const (
	// newsletterDefaultRate est le rythme d'envoi par défaut (emails/minute)
	// quand NEWSLETTER_RATE_PER_MINUTE n'est pas configuré.
	newsletterDefaultRate = 30
	// newsletterBatchMax borne la taille d'un lot même si le rythme est haut.
	newsletterBatchMax = 200
)

// NewsletterWorker distribue un article publié aux abonnés de la publication
// (HandleArticlePublished → HandleArticleRelease) et envoie les newsletters
// créateurs (HandleNewsletterSend). Les deux flux passent par le même
// pipeline par lots : rate-limit configurable (emails/minute), re-enqueue
// asynq (ProcessIn) pour étaler l'envoi, et dédup (issue/email ou
// article/email) pour ne jamais envoyer deux fois le même email.
type NewsletterWorker struct {
	pool *pgxpool.Pool
	q    *db.Queries

	// provider/from sont injectés par le point d'entrée worker (SetEmailProvider)
	// quand un fournisseur email est configuré (EMAIL_PROVIDER).
	provider EmailProvider
	from     string

	// flags lit la table feature_flags partagée (cache TTL) : le flag
	// workers-newsletter-dispatch est le coupe-feu d'envoi automatique.
	flags *flags.Service

	// ac permet au worker de re-enqueuer ses propres lots (batches suivants).
	ac *asynq.Client

	// ratePerMinute est le rythme d'envoi (emails/minute) ; 0 = défaut.
	ratePerMinute int

	// pacer attend le temps requis entre deux envois (injectable en test :
	// un no-op rend les tests déterministes et rapides).
	pacer func()
}

func NewNewsletterWorker(pool *pgxpool.Pool) *NewsletterWorker {
	return &NewsletterWorker{pool: pool, q: db.New(pool)}
}

// SetEmailProvider branche le fournisseur d'envoi (SMTP/Resend) partagé avec
// le drain NotificationDelivery.
func (n *NewsletterWorker) SetEmailProvider(p EmailProvider, from string) {
	n.provider = p
	n.from = from
}

// SetFlags branche le service feature flags (coupe-feu newsletter).
func (n *NewsletterWorker) SetFlags(f *flags.Service) {
	n.flags = f
}

// SetAsynqClient branche le client asynq pour la re-enqueue des lots.
func (n *NewsletterWorker) SetAsynqClient(ac *asynq.Client) {
	n.ac = ac
}

// SetRatePerMinute configure le rythme d'envoi (0 = défaut 30/min). En test,
// un rythme très élevé + un pacer no-op rend l'envoi déterministe.
func (n *NewsletterWorker) SetRatePerMinute(r int) {
	n.ratePerMinute = r
}

// SetPacer remplace l'attente entre deux envois (hook de test).
func (n *NewsletterWorker) SetPacer(p func()) {
	n.pacer = p
}

// rate retourne le rythme effectif (borré 1..newsletterBatchMax*10).
func (n *NewsletterWorker) rate() int {
	if n.ratePerMinute <= 0 {
		return newsletterDefaultRate
	}
	if n.ratePerMinute > 10_000 {
		return 10_000
	}
	return n.ratePerMinute
}

// batchSize est la taille d'un lot : ~une minute d'envoi au rythme configuré
// (jamais plus que newsletterBatchMax pour rester sous le timeout asynq).
func (n *NewsletterWorker) batchSize() int {
	b := n.rate()
	if b > newsletterBatchMax {
		b = newsletterBatchMax
	}
	if b < 1 {
		b = 1
	}
	return b
}

// spacing est l'attente entre deux envois (60s / rythme).
func (n *NewsletterWorker) spacing() time.Duration {
	return time.Duration(60_000_000_000.0 / float64(n.rate())) // ns
}

// waitPace attend le temps requis entre deux envois (no-op si pacer custom).
func (n *NewsletterWorker) waitPace() {
	if n.pacer != nil {
		n.pacer()
		return
	}
	time.Sleep(n.spacing())
}

// dispatchEnabled vérifie le coupe-feu workers-newsletter-dispatch (console
// admin / feature_flags). Flag absent ou service non branché → envoi permis
// (défaut sûr : le flag ne coupe que s'il est explicitement désactivé).
func (n *NewsletterWorker) dispatchEnabled(ctx context.Context) bool {
	return n.flags == nil || n.flags.IsOn(ctx, flags.WorkersNewsletter)
}

// delivery est une ligne d'envoi en attente (campagne ou release d'article).
type delivery struct {
	email string
}

// deliverySender construit le message email d'une livraison.
type deliverySender func(email string) EmailMessage

// deliveryMarker marque une livraison SENT/FAILED (best-effort : une erreur
// de marquage n'arrête pas le lot).
type deliveryMarker func(ctx context.Context, email, status string, sendErr error)

// sendBatch envoie un lot en respectant le rythme configuré (attente entre
// chaque envoi). Une erreur passagère (réseau, timeout, SMTP 4xx) est marquée
// QUEUED pour reprise, jamais FAILED définitif. Retourne sent/failed/retry.
func (n *NewsletterWorker) sendBatch(ctx context.Context, deliveries []delivery, build deliverySender, mark deliveryMarker) (sent, failed, retry int) {
	for _, d := range deliveries {
		msg := build(d.email)
		if err := n.provider.Send(ctx, msg); err != nil {
			if isTransientSendError(err) {
				retry++
				mark(ctx, d.email, "QUEUED", err)
				log.Printf("[newsletter] → %s : panne passagère, reprise : %v", d.email, err)
				continue
			}
			failed++
			mark(ctx, d.email, "FAILED", err)
			log.Printf("[newsletter] → %s : %v", d.email, err)
			continue
		}
		sent++
		mark(ctx, d.email, "SENT", nil)
		n.waitPace()
	}
	return sent, failed, retry
}

// HandleArticlePublished traite TaskArticlePublished : webhooks (délégué),
// notification fanout, puis enqueue la synchro release (TaskNewsletterArticleRel)
// qui matérialise et envoie les emails par lots rate-limités.
func (n *NewsletterWorker) HandleArticlePublished(ctx context.Context, t *asynq.Task) error {
	var p queue.ArticlePublishedPayload
	if err := json.Unmarshal(t.Payload(), &p); err != nil {
		return err
	}

	log.Printf("[newsletter] article %s (%s) — fanout pour publication %s", p.ArticleID, p.Visibility, p.PublisherID)

	// 🔔 Notification MEDIA_ARTICLE_PUBLISHED (fan-out ≤500, 4 gardes, no-op hors MEDIA) — best-effort.
	if err := notifications.DispatchMediaArticlePublishedFanout(ctx, n.pool, p.PublisherID, p.ArticleID, p.AuthorID); err != nil {
		log.Printf("[newsletter] notif MEDIA_ARTICLE_PUBLISHED fanout: %v", err)
	}

	// Si l'auteur n'a pas demandé d'envoi newsletter (Web uniquement), pas d'email.
	if !p.SendEmail {
		log.Printf("[newsletter] article %s : publication Web uniquement (sendEmail=false)", p.ArticleID)
		return nil
	}

	// 🛡️ Verrouillage d'envoi & Anti-doublons (idempotence) :
	subject := p.EmailSubject
	if subject == "" {
		subject = p.Title
	}
	// Seule l'absence de ligne (déjà envoyé / article absent) vaut « rien à
	// faire » : une panne de base doit remonter pour que la tâche soit rejouée.
	if _, err := n.q.TryLockArticleForEmailRelease(ctx, db.TryLockArticleForEmailReleaseParams{
		ID:          p.ArticleID,
		Subject:     subject,
		PreviewText: p.EmailPreviewText,
	}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			log.Printf("[newsletter] release %s : envoi ignoré (déjà envoyé ou article absent)", p.ArticleID)
			return nil
		}
		return fmt.Errorf("verrou d'envoi de la release %s: %w", p.ArticleID, err)
	}

	// Coupe-feu : pas d'email si le flag coupe l'envoi (la matérialisation se
	// fera au prochain événement, la dédup article/email protège des doublons).
	if !n.dispatchEnabled(ctx) {
		log.Printf("[newsletter] release %s : envoi coupé (flag workers-newsletter-dispatch OFF)", p.ArticleID)
		return nil
	}
	// Arrêt d'urgence global : distinct du coupe-feu campagnes (log séparé
	// pour savoir lequel a coupé). Pas de matérialisation ici : au redémarrage
	// manuel, le prochain événement repart proprement.
	if comms.EmailKillEngaged(ctx, n.pool) {
		log.Printf("[newsletter] release %s : arrêt d'urgence global (workers-email-kill), rien d'enfilé", p.ArticleID)
		return nil
	}
	if n.ac != nil {
		_ = queue.PublishArticleRelease(n.ac, queue.ArticleReleasePayload{ArticleID: p.ArticleID}, 0)
	} else {
		log.Printf("[newsletter] release %s : enqueue impossible (client asynq absent)", p.ArticleID)
	}
	return nil
}

// HandleArticleRelease traite TaskNewsletterArticleRel : matérialise les
// livraisons de la release (abonnés actifs receiveArticles=true, dédup
// article/email), envoie un lot rate-limité, puis re-enqueue le lot suivant
// s'il reste des destinataires.
func (n *NewsletterWorker) HandleArticleRelease(ctx context.Context, t *asynq.Task) error {
	var p queue.ArticleReleasePayload
	if err := json.Unmarshal(t.Payload(), &p); err != nil {
		return err
	}

	if !n.dispatchEnabled(ctx) {
		log.Printf("[newsletter] release %s : envoi coupé (flag workers-newsletter-dispatch OFF)", p.ArticleID)
		return nil
	}
	if comms.EmailKillEngaged(ctx, n.pool) {
		log.Printf("[newsletter] release %s : arrêt d'urgence global (workers-email-kill)", p.ArticleID)
		return nil
	}
	if n.provider == nil {
		log.Printf("[newsletter] release %s : aucun fournisseur email configuré (EMAIL_PROVIDER)", p.ArticleID)
		return nil
	}

	info, err := n.q.GetArticleReleaseInfo(ctx, p.ArticleID)
	if err != nil {
		// Article plus publié (dépublié entre-temps) → rien à envoyer. Toute
		// autre erreur (panne de base) est rendue à asynq pour rejeu.
		if errors.Is(err, pgx.ErrNoRows) {
			log.Printf("[newsletter] release %s : article non publié, skip", p.ArticleID)
			return nil
		}
		return fmt.Errorf("release %s: lecture de l'article: %w", p.ArticleID, err)
	}

	// Adresse d'envoi propre à la publication (<pseudo>@send.qoe.fi) :
	// attribuée une seule fois, elle ne dépend pas du nom de la publication.
	if local, err := emailsender.EnsureForPublisher(ctx, n.q, info.PublisherId); err == nil && local != "" {
		info.SenderLocalPart = local
	} else if err != nil {
		log.Printf("[newsletter] release %s : identité d'envoi indisponible, repli %s : %v", p.ArticleID, n.from, err)
	}

	if err := n.q.InsertArticleReleaseDeliveries(ctx, db.InsertArticleReleaseDeliveriesParams{
		ArticleId: p.ArticleID, PublisherId: info.PublisherId,
	}); err != nil {
		return err
	}

	rows, err := n.q.ListQueuedArticleReleaseDeliveries(ctx, db.ListQueuedArticleReleaseDeliveriesParams{
		ArticleId: p.ArticleID, Limit: int32(n.batchSize()),
	})
	if err != nil {
		return err
	}
	if len(rows) == 0 {
		return nil // tout est envoyé
	}

	deliveries := make([]delivery, 0, len(rows))
	for _, r := range rows {
		deliveries = append(deliveries, delivery{email: r.Email})
	}

	link := articlePublicURL(info.Subdomain, info.CustomDomain, info.Slug)
	prefs := n.resolvePublicationEmailPrefs(ctx, info.PublisherId, info.PublisherEmailSettings)
	sent, failed, retry := n.sendBatch(ctx, deliveries,
		func(email string) EmailMessage {
			return n.buildArticleReleaseEmailTrackedWithPrefs(ctx, info, link, email, prefs)
		},
		func(ctx context.Context, email, status string, sendErr error) {
			if status == "QUEUED" && sendErr != nil {
				n.advanceArticleAttempts(ctx, p.ArticleID, email, sendErr.Error())
				return
			}
			errText := pgtype.Text{}
			if sendErr != nil {
				errText = pgtype.Text{String: sendErr.Error(), Valid: true}
			}
			_ = n.q.MarkArticleReleaseDelivery(ctx, db.MarkArticleReleaseDeliveryParams{
				ArticleId: p.ArticleID, Email: email, Status: status, Error: errText,
			})
		})
	if retry > 0 {
		// Panne passagère : on reprend le même lot plus tard (les livraisons
		// restent QUEUED), sans clôturer la release en échec.
		if n.ac != nil {
			_ = queue.PublishArticleRelease(n.ac, queue.ArticleReleasePayload{ArticleID: p.ArticleID}, 5*time.Minute)
		}
		log.Printf("[newsletter] release %s : %d échec(s) passager(s), reprise différée", p.ArticleID, retry)
		return nil
	}

	// Re-enqueue le lot suivant s'il reste potentiellement des destinataires
	// (on a rempli un lot complet) — espacé du rythme configuré.
	if len(rows) >= n.batchSize() && n.ac != nil {
		_ = queue.PublishArticleRelease(n.ac, queue.ArticleReleasePayload{ArticleID: p.ArticleID}, n.spacing()*time.Duration(len(rows)))
	}

	stats, err := n.q.CountArticleReleaseDeliveries(ctx, p.ArticleID)
	if err == nil {
		log.Printf("[newsletter] release %s : lot %d envoyés / %d échecs (total sent=%d failed=%d)",
			p.ArticleID, sent, failed, stats.Sent, stats.Failed)
		if len(rows) < n.batchSize() {
			status := "SENT"
			if stats.Sent == 0 && stats.Failed > 0 {
				status = "FAILED"
			}
			_ = n.q.FinishArticleRelease(ctx, db.FinishArticleReleaseParams{
				ID:                   p.ArticleID,
				EmailStatus:          status,
				EmailSentCount:       int32(stats.Sent),
				EmailFailedCount:     int32(stats.Failed),
				EmailTotalRecipients: int32(stats.Total),
			})
		}
	}
	return nil
}

// HandleNewsletterSend traite TaskNewsletterSend : matérialise les livraisons
// (abonnés actifs receiveArticles=true), envoie un lot rate-limité puis
// re-enqueue le lot suivant s'il reste des destinataires ; quand tout est
// envoyé, clôt l'issue avec les compteurs.
func (n *NewsletterWorker) HandleNewsletterSend(ctx context.Context, t *asynq.Task) error {
	var p queue.NewsletterSendPayload
	if err := json.Unmarshal(t.Payload(), &p); err != nil {
		return err
	}
	issueWithPub, err := n.q.GetNewsletterIssueWithPublisher(ctx, p.IssueID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			log.Printf("[newsletter] issue %s : introuvable, envoi abandonné", p.IssueID)
			return nil
		}
		return err
	}
	if issueWithPub.Status != "SENDING" {
		return nil // déjà traité (retry) ou non déclenché
	}

	// Adresse d'envoi propre à la publication : le pseudo est fixe, le nom
	// affiché reste celui de la publication (modifiable sans changer l'adresse).
	if local, err := emailsender.EnsureForPublisher(ctx, n.q, issueWithPub.PublisherId); err == nil && local != "" {
		issueWithPub.SenderLocalPart = local
	} else if err != nil {
		log.Printf("[newsletter] issue %s : identité d'envoi indisponible, repli %s : %v", issueWithPub.ID, n.from, err)
	}

	// Coupe-feu serveur : le flag workers-newsletter-dispatch (console admin /
	// feature_flags) coupe l'envoi sans redéploiement. L'issue repasse en
	// DRAFT pour repartir proprement à la réactivation : les livraisons déjà
	// SENT restent marquées (dédup), seules les QUEUED seront reprises.
	if !n.dispatchEnabled(ctx) {
		if err := n.q.ResetNewsletterIssueToDraft(ctx, issueWithPub.ID); err != nil {
			return err
		}
		log.Printf("[newsletter] issue %s : envoi coupé (flag workers-newsletter-dispatch OFF), retour DRAFT", issueWithPub.ID)
		return nil
	}
	// Arrêt d'urgence global : même repli que le coupe-feu campagnes (retour
	// DRAFT, livraisons SENT conservées) pour une reprise propre et manuelle.
	if comms.EmailKillEngaged(ctx, n.pool) {
		if err := n.q.ResetNewsletterIssueToDraft(ctx, issueWithPub.ID); err != nil {
			return err
		}
		log.Printf("[newsletter] issue %s : arrêt d'urgence global (workers-email-kill), retour DRAFT", issueWithPub.ID)
		return nil
	}

	if n.provider == nil {
		_, _ = n.q.FinishNewsletterIssue(ctx, db.FinishNewsletterIssueParams{
			ID: issueWithPub.ID, Status: "FAILED",
		})
		log.Printf("[newsletter] issue %s : aucun fournisseur email configuré (EMAIL_PROVIDER)", issueWithPub.ID)
		return nil
	}

	// Garde-fous par publication (revue première newsletter, coupe-feu,
	// suspension, noms interdits) relus en base au moment de l'envoi.
	guard, err := n.loadEmailGuard(ctx, issueWithPub.PublisherId, issueWithPub.ID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	}
	if reason := guard.blockReason(); reason != "" {
		if err := n.q.ResetNewsletterIssueToDraft(ctx, issueWithPub.ID); err != nil {
			return err
		}
		log.Printf("[newsletter] issue %s : envoi bloqué — %s", issueWithPub.ID, reason)
		return nil
	}
	// Plafond quotidien par publication : le surplus est différé, jamais perdu.
	if today, err := n.sentToday(ctx, issueWithPub.PublisherId); err == nil && today >= guard.DailyCap {
		if n.ac != nil {
			_ = queue.PublishNewsletterSendAfter(n.ac, queue.NewsletterSendPayload{IssueID: issueWithPub.ID}, 15*time.Minute)
		}
		log.Printf("[newsletter] issue %s : plafond quotidien atteint (%d/%d), reprise différée", issueWithPub.ID, today, guard.DailyCap)
		return nil
	}

	// Matérialise les destinataires (idempotent : ON CONFLICT DO NOTHING).
	if err := n.q.InsertNewsletterDeliveries(ctx, db.InsertNewsletterDeliveriesParams{
		IssueId: issueWithPub.ID, PublisherId: issueWithPub.PublisherId,
	}); err != nil {
		return err
	}

	rows, err := n.q.ListNewsletterDeliveriesByIssue(ctx, db.ListNewsletterDeliveriesByIssueParams{
		IssueId: issueWithPub.ID, Limit: int32(n.batchSize()),
	})
	if err != nil {
		return err
	}
	if len(rows) == 0 {
		// Tout est envoyé → clôture avec les compteurs réels.
		return n.finishNewsletterIssue(ctx, issueWithPub.ID)
	}

	// Plafond par campagne : on n'envoie pas plus que le plafond pour cette
	// issue (le reste attend une hausse par l'admin ou une reprise).
	if already, err := n.campaignSent(ctx, issueWithPub.ID); err == nil {
		remaining := guard.CampaignCap - already
		if remaining <= 0 {
			log.Printf("[newsletter] issue %s : plafond de campagne atteint (%d), envoi arrêté", issueWithPub.ID, guard.CampaignCap)
			return nil
		}
		if len(rows) > remaining {
			rows = rows[:remaining]
		}
	}

	deliveries := make([]delivery, 0, len(rows))
	for _, r := range rows {
		deliveries = append(deliveries, delivery{email: r.Email})
	}

	prefs := n.resolvePublicationEmailPrefs(ctx, issueWithPub.PublisherId, issueWithPub.PublisherEmailSettings)
	sent, failed, retry := n.sendBatch(ctx, deliveries,
		func(email string) EmailMessage {
			return n.buildNewsletterEmailTrackedWithPrefs(ctx, issueWithPub, email, prefs)
		},
		func(ctx context.Context, email, status string, sendErr error) {
			if status == "QUEUED" && sendErr != nil {
				n.advanceNewsletterAttempts(ctx, issueWithPub.ID, email, sendErr.Error())
				return
			}
			errText := pgtype.Text{}
			if sendErr != nil {
				errText = pgtype.Text{String: sendErr.Error(), Valid: true}
			}
			_ = n.q.MarkNewsletterDelivery(ctx, db.MarkNewsletterDeliveryParams{
				IssueId: issueWithPub.ID, Email: email, Status: status, Error: errText,
			})
		})

	// Panne passagère : les livraisons restent QUEUED et le lot est repris
	// plus tard ; l'issue n'est pas clôturée en échec.
	if retry > 0 {
		if n.ac != nil {
			_ = queue.PublishNewsletterSendAfter(n.ac, queue.NewsletterSendPayload{IssueID: issueWithPub.ID}, 5*time.Minute)
		}
		log.Printf("[newsletter] issue %s : %d échec(s) passager(s), reprise différée", issueWithPub.ID, retry)
		return nil
	}

	// Lot plein : il reste potentiellement des destinataires → re-enqueue le
	// lot suivant (ou laisse l'issue en SENDING si aucun client asynq n'est
	// branché — un appel suivant reprendra les QUEUED). Jamais de clôture ici.
	if len(rows) >= n.batchSize() {
		if n.ac != nil {
			_ = queue.PublishNewsletterSend(n.ac, queue.NewsletterSendPayload{IssueID: issueWithPub.ID})
			log.Printf("[newsletter] issue %s : lot %d envoyés / %d échecs (re-enqueue)", issueWithPub.ID, sent, failed)
		} else {
			log.Printf("[newsletter] issue %s : lot %d envoyés / %d échecs, reste SENDING (reprise possible)", issueWithPub.ID, sent, failed)
		}
		return nil
	}
	// Lot partiel = dernier lot → clôture l'issue avec les compteurs réels.
	log.Printf("[newsletter] issue %s : lot final %d envoyés / %d échecs", issueWithPub.ID, sent, failed)
	return n.finishNewsletterIssue(ctx, issueWithPub.ID)
}

// HandleScheduledNewsletterSend réveille un brouillon programmé à l'heure dite.
// La base fait foi : une annulation, un envoi immédiat ou une reprogrammation
// plus tardive transforment cette tâche en no-op (la nouvelle tâche fera foi).
func (n *NewsletterWorker) HandleScheduledNewsletterSend(ctx context.Context, t *asynq.Task) error {
	var p queue.NewsletterScheduledSendPayload
	if err := json.Unmarshal(t.Payload(), &p); err != nil {
		return err
	}
	if p.IssueID == "" {
		return nil
	}
	issue, err := n.q.GetNewsletterIssue(ctx, p.IssueID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			log.Printf("[newsletter] issue programmée %s : introuvable, ignorée", p.IssueID)
			return nil
		}
		return err
	}
	if issue.Status != "DRAFT" && issue.Status != "FAILED" {
		return nil
	}
	if !issue.ScheduledAt.Valid {
		return nil
	}
	now := time.Now().UTC()
	stored := issue.ScheduledAt.Time.UTC()
	// Date déplacée plus tard : une autre tâche est déjà en file pour la
	// nouvelle échéance, celle-ci ne doit pas envoyer maintenant.
	if stored.After(now.Add(2 * time.Second)) {
		return nil
	}
	if payloadAt, parseErr := time.Parse(time.RFC3339, p.ScheduledAt); parseErr == nil {
		if now.Add(2 * time.Second).Before(payloadAt) {
			return nil
		}
	}
	if issue.Status == "FAILED" {
		if err := n.q.ResetFailedNewsletterDeliveries(ctx, issue.ID); err != nil {
			return err
		}
	}
	if _, err := n.q.SetNewsletterIssueSending(ctx, issue.ID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	}
	sendTask, err := queue.NewNewsletterSendTask(queue.NewsletterSendPayload{IssueID: issue.ID})
	if err != nil {
		n.restoreScheduledDraft(ctx, issue.ID, issue.ScheduledAt)
		return err
	}
	if n.ac != nil {
		if err := queue.PublishNewsletterSend(n.ac, queue.NewsletterSendPayload{IssueID: issue.ID}); err != nil {
			n.restoreScheduledDraft(ctx, issue.ID, issue.ScheduledAt)
			return err
		}
		return nil
	}
	if err := n.HandleNewsletterSend(ctx, sendTask); err != nil {
		n.restoreScheduledDraft(ctx, issue.ID, issue.ScheduledAt)
		return err
	}
	return nil
}

// restoreScheduledDraft remet une issue en brouillon avec sa date programmée
// quand la mise en file échoue, afin que le retry asynq reparte proprement.
func (n *NewsletterWorker) restoreScheduledDraft(ctx context.Context, issueID string, scheduledAt pgtype.Timestamp) {
	if err := n.q.ResetNewsletterIssueToDraft(ctx, issueID); err != nil {
		log.Printf("[newsletter] issue programmée %s : retour DRAFT impossible: %v", issueID, err)
	}
	if _, err := n.q.ScheduleNewsletterIssue(ctx, db.ScheduleNewsletterIssueParams{
		ID: issueID, ScheduledAt: scheduledAt,
	}); err != nil {
		log.Printf("[newsletter] issue programmée %s : restauration de scheduledAt impossible: %v", issueID, err)
	}
}

// finishNewsletterIssue clôt une issue SENDING avec les compteurs réels
// (SENT si au moins un envoi réussi, FAILED si tout a échoué).
func (n *NewsletterWorker) finishNewsletterIssue(ctx context.Context, issueID string) error {
	stats, err := n.q.CountNewsletterDeliveriesByIssue(ctx, issueID)
	if err != nil {
		return err
	}
	status := "SENT"
	if stats.Sent == 0 && stats.Failed > 0 {
		status = "FAILED"
	}
	if _, err := n.q.FinishNewsletterIssue(ctx, db.FinishNewsletterIssueParams{
		ID:              issueID,
		Status:          status,
		SentCount:       int32(stats.Sent),
		FailedCount:     int32(stats.Failed),
		TotalRecipients: int32(stats.Total),
	}); err != nil {
		return err
	}
	log.Printf("[newsletter] issue %s clôturée : %d envoyés / %d échecs / %d destinataires",
		issueID, stats.Sent, stats.Failed, stats.Total)
	return nil
}

// SignUnsubscribe signe la désinscription RFC 8058 — délégué au module
// articles : une seule implémentation (et donc un seul secret, exigé, sans
// repli public forgeable).
func SignUnsubscribe(pubID, email string) string {
	return articles.SignUnsubscribe(pubID, email)
}

// VerifyUnsubscribe valide de manière timing-safe la signature de désinscription.
func VerifyUnsubscribe(pubID, email, sig string) bool {
	return articles.VerifyUnsubscribe(pubID, email, sig)
}

// buildUnsubURL construit le lien de désinscription RFC 8058 One-Click.
// Délégué au module articles : une seule construction de lien (et la même
// surcharge QOE_CONFIRM_BASE_URL pour le self-host / staging).
func buildUnsubURL(pubID, email string) string {
	return articles.BuildUnsubURL(pubID, email)
}

// publicationPublicURL calcule l'URL racine d'un média (délègue au module
// articles : une seule règle de domaine/sous-domaine/repli plateforme).
func publicationPublicURL(subdomain, customDomain pgtype.Text) string {
	return articles.PublisherPublicURL(subdomain, customDomain)
}

// renderEmailLayout est conservé comme raccourci historique vers la coquille
// commune brandée (articles.RenderEmailLayoutWithOptions).
func renderEmailLayout(pubName, pubLogoURL, pubURL, preheader, subject, bodyHTML, unsubURL, webLink string) string {
	return articles.RenderEmailLayout(pubName, pubLogoURL, pubURL, preheader, subject, bodyHTML, unsubURL, webLink)
}

// renderEmailLayoutWithOptions permet aux campagnes et imports de préciser la
// langue et la raison de réception sans dupliquer le gabarit.
func renderEmailLayoutWithOptions(opts articles.EmailLayoutOptions, pubName, pubLogoURL, pubURL, preheader, subject, bodyHTML, unsubURL, webLink string) string {
	return articles.RenderEmailLayoutWithOptions(opts, pubName, pubLogoURL, pubURL, preheader, subject, bodyHTML, unsubURL, webLink)
}

// renderEmailLayoutFor est le raccourci texte (langue + raison) utilisé par
// les campagnes staff et les envois d'import.
func renderEmailLayoutFor(lang, consentText, pubName, pubLogoURL, pubURL, preheader, subject, bodyHTML, unsubURL, webLink string) string {
	return renderEmailLayoutWithOptions(articles.EmailLayoutOptions{Lang: lang, ConsentText: consentText},
		pubName, pubLogoURL, pubURL, preheader, subject, bodyHTML, unsubURL, webLink)
}

// buildNewsletterEmail enveloppe le contenu HTML du créateur dans une coquille
// email brandée avec preheader + lien de désabonnement RFC 8058 et token HMAC.
// Version pure (sans base) utilisée par l'aperçu local.
func (n *NewsletterWorker) buildNewsletterEmail(issue db.GetNewsletterIssueWithPublisherRow, email string) EmailMessage {
	return n.composeNewsletterEmail(issue, issue.Html, email, EmailPrefs{})
}

// buildNewsletterEmailTracked réécrit les liens du corps de la newsletter vers
// le redirecteur interne (/v1/email/click/{token}) avant l'envoi réel. Seul le
// corps du créateur est concerné : le pied de page (désinscription, support)
// reste direct.
func (n *NewsletterWorker) buildNewsletterEmailTracked(ctx context.Context, issue db.GetNewsletterIssueWithPublisherRow, email string) EmailMessage {
	return n.buildNewsletterEmailTrackedWithPrefs(ctx, issue, email, EmailPrefs{})
}

func (n *NewsletterWorker) buildNewsletterEmailTrackedWithPrefs(ctx context.Context, issue db.GetNewsletterIssueWithPublisherRow, email string, prefs EmailPrefs) EmailMessage {
	// Défense en profondeur : le HTML est ré-assaini juste avant l'envoi
	// (le stockage l'a déjà nettoyé ; une ligne ancienne ou modifiée hors
	// API ne doit jamais partir avec un script ou un pixel espion).
	body, _ := emailguard.SanitizeHTML(issue.Html)
	if n.pool != nil {
		body, _ = emailtrack.TrackHTMLText(ctx, n.pool,
			emailtrack.MessageRef{Type: emailtrack.TypeNewsletterIssue, ID: issue.ID, PublisherID: issue.PublisherId},
			email, publicurl.Base(), body, "", nil)
	}
	return n.composeNewsletterEmail(issue, body, email, prefs)
}

func (n *NewsletterWorker) composeNewsletterEmail(issue db.GetNewsletterIssueWithPublisherRow, bodyHTML, email string, prefs EmailPrefs) EmailMessage {
	pubName := strings.TrimSpace(prefs.FromName)
	if pubName == "" {
		pubName = issue.PublisherName
	}
	logoURL := strings.TrimSpace(prefs.LogoURL)
	if logoURL == "" && issue.PublisherLogoUrl.Valid {
		logoURL = issue.PublisherLogoUrl.String
	}
	pubURL := publicationPublicURL(issue.PublisherSubdomain, issue.PublisherCustomDomain)
	unsub := buildUnsubURL(issue.PublisherId, email)

	preview := ""
	if issue.PreviewText.Valid {
		preview = issue.PreviewText.String
	}
	if preview == "" {
		preview = articles.TruncateRunes(stripHTML(bodyHTML), 140)
	}

	html := renderEmailLayoutWithOptions(
		articles.EmailLayoutOptions{
			FooterNote:  prefs.FooterNote,
			AccentColor: prefs.AccentColor,
		},
		pubName, logoURL, pubURL, preview, issue.Subject, bodyHTML, unsub, pubURL,
	)

	senderEmail := strings.TrimSpace(n.from)
	listID := listIDFor(pubName)
	if local := strings.TrimSpace(issue.SenderLocalPart); local != "" {
		senderEmail = emailsender.Address(local)
		listID = listIDForSender(local)
	}
	if senderEmail == "" {
		senderEmail = "noreply@qoe.fi"
	}
	from := fmt.Sprintf("%s <%s>", pubName, senderEmail)
	return EmailMessage{
		From:            from,
		ReplyTo:         prefs.ReplyTo,
		To:              email,
		Subject:         issue.Subject,
		HTML:            html,
		Text:            comms.HTMLToText(html),
		ListID:          listID,
		ListUnsubscribe: unsub,
		IsBulk:          true,
		MessageType:     "creator.newsletter",
		PublisherID:     issue.PublisherId,
	}
}

func (n *NewsletterWorker) buildArticleReleaseEmail(info db.GetArticleReleaseInfoRow, link, email string) EmailMessage {
	return n.buildArticleReleaseEmailWithPrefs(info, link, email, EmailPrefs{})
}

func (n *NewsletterWorker) buildArticleReleaseEmailWithPrefs(info db.GetArticleReleaseInfoRow, link, email string, prefs EmailPrefs) EmailMessage {
	rendered := articles.BuildArticleReleaseEmailWithOptions(info, link, email, articles.ArticleReleaseStyle{
		FromName:    prefs.FromName,
		LogoURL:     prefs.LogoURL,
		AccentColor: prefs.AccentColor,
		FooterNote:  prefs.FooterNote,
	})
	senderEmail := strings.TrimSpace(n.from)
	listID := listIDFor(info.PublisherName)
	if local := strings.TrimSpace(info.SenderLocalPart); local != "" {
		senderEmail = emailsender.Address(local)
		listID = listIDForSender(local)
	}
	if senderEmail == "" {
		senderEmail = "noreply@qoe.fi"
	}
	from := fmt.Sprintf("%s <%s>", rendered.FromName, senderEmail)
	return EmailMessage{
		From:            from,
		ReplyTo:         prefs.ReplyTo,
		To:              email,
		Subject:         rendered.Subject,
		HTML:            rendered.HTML,
		Text:            rendered.Text,
		ListID:          listID,
		ListUnsubscribe: rendered.ListUnsubscribe,
		IsBulk:          true,
		MessageType:     "newsletter.article_published",
		PublisherID:     info.PublisherId,
	}
}

// buildArticleReleaseEmailTracked réécrit les liens de la parution (article,
// contenu, « Afficher dans le navigateur ») vers le redirecteur interne. Le
// pied de page (désinscription, support, racine de la publication) reste
// direct : ces destinations ne sont jamais suivies.
func (n *NewsletterWorker) buildArticleReleaseEmailTracked(ctx context.Context, info db.GetArticleReleaseInfoRow, link, email string) EmailMessage {
	return n.buildArticleReleaseEmailTrackedWithPrefs(ctx, info, link, email, EmailPrefs{})
}

func (n *NewsletterWorker) buildArticleReleaseEmailTrackedWithPrefs(ctx context.Context, info db.GetArticleReleaseInfoRow, link, email string, prefs EmailPrefs) EmailMessage {
	msg := n.buildArticleReleaseEmailWithPrefs(info, link, email, prefs)
	if n.pool == nil {
		return msg
	}
	pubURL := publicationPublicURL(info.Subdomain, info.CustomDomain)
	readerBase := publicurl.Reader()
	skip := func(dest string) bool {
		u, err := url.Parse(dest)
		if err != nil {
			return true
		}
		trimmed := strings.TrimRight(dest, "/")
		root := u.Scheme + "://" + u.Host
		if trimmed == strings.TrimRight(pubURL, "/") || root == strings.TrimRight(readerBase, "/") {
			return true
		}
		if trimmed == strings.TrimRight(readerBase, "/")+"/support" {
			return true
		}
		return false
	}
	msg.HTML, msg.Text = emailtrack.TrackHTMLText(ctx, n.pool,
		emailtrack.MessageRef{Type: emailtrack.TypeArticleRelease, ID: info.ID, PublisherID: info.PublisherId},
		email, publicurl.Base(), msg.HTML, msg.Text, skip)
	return msg
}

// resolveNewsletterPrefsForTier parse les réglages e-mail d'une publication
// en appliquant la barrière Pro (ApplyTier) : les champs gratuits (LogoURL)
// restent toujours disponibles, les champs Pro sont retirés hors abonnement.
func resolveNewsletterPrefsForTier(rawSettings []byte, pro bool) EmailPrefs {
	if len(rawSettings) == 0 {
		return EmailPrefs{}
	}
	return ApplyTier(ParseEmailPrefs(rawSettings), pro)
}

// resolvePublicationEmailPrefs résout les réglages e-mail d'une publication
// une seule fois avant l'envoi d'un lot. Évite l'aller-retour SQL HasPro si
// aucun champ Pro n'est renseigné dans emailSettings.
func (n *NewsletterWorker) resolvePublicationEmailPrefs(ctx context.Context, publisherID string, rawSettings []byte) EmailPrefs {
	raw := ParseEmailPrefs(rawSettings)
	hasProField := raw.FromName != "" || raw.ReplyTo != "" || raw.AccentColor != "" || raw.FooterNote != ""
	if !hasProField {
		return ApplyTier(raw, false)
	}
	pro := n.pool != nil && subscriptions.HasPro(ctx, n.pool, publisherID, time.Now())
	return ApplyTier(raw, pro)
}

// resolveReplyToForTier extrait le Reply-To configuré pour la publication en
// appliquant la barrière Pro (ApplyTier) et le nettoyage safeEmailReplyTo.
// Une chaîne vide laisse le transport poser EMAIL_REPLY_TO (défaut support@qoe.fi).
func resolveReplyToForTier(rawSettings []byte, pro bool) string {
	return resolveNewsletterPrefsForTier(rawSettings, pro).ReplyTo
}

// listIDForSender aligne le List-Id sur le domaine d'envoi et le pseudo de la
// publication, ex. « p-1a2b3c4d.send.qoe.fi ».
func listIDForSender(local string) string {
	return strings.ToLower(strings.TrimSpace(local)) + "." + emailsender.Domain()
}

// articlePublicURL construit l'URL publique d'un article (délègue à articles).
func articlePublicURL(subdomain, customDomain pgtype.Text, slug string) string {
	return articles.ArticlePublicURL(subdomain, customDomain, slug)
}

// HandlePostLiked est un placeholder (futur usage : analytics temps réel).
func (n *NewsletterWorker) HandlePostLiked(ctx context.Context, t *asynq.Task) error {
	var p queue.PostLikedPayload
	if err := json.Unmarshal(t.Payload(), &p); err != nil {
		return err
	}
	_ = p
	return nil
}

// stripHTML enlève les balises et compresse les espaces pour une preview
// texte propre (ex. aperçu de newsletter).
func stripHTML(html string) string {
	re := regexp.MustCompile(`<[^>]*>`)
	text := re.ReplaceAllString(html, " ")
	// Remplace les suites d'espaces (y compris \n\t) par un seul espace.
	spaces := regexp.MustCompile(`\s+`)
	return strings.TrimSpace(spaces.ReplaceAllString(text, " "))
}
