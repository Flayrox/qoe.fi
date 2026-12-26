// Package queue — client asynq (enqueue) et helpers de connexion.
package queue

import (
	"encoding/json"
	"log"
	"time"

	"github.com/hibiken/asynq"
)

// NewClient crée un client asynq pour enqueuer des tâches. Une URL invalide
// rend nil (files désactivées) mais laisse une trace : sans elle, une faute de
// configuration ressemble à une installation sans Redis et toutes les tâches
// asynchrones disparaissent sans le moindre signal.
func NewClient(redisURL string) *asynq.Client {
	opt, err := asynq.ParseRedisURI(redisURL)
	if err != nil {
		// L'erreur brute peut contenir l'URL Redis (mot de passe compris).
		log.Printf("[queue] REDIS_URL invalide (%T) — files asynchrones désactivées", err)
		return nil
	}
	return asynq.NewClient(opt)
}

// NewServer crée un serveur asynq (worker) avec une configuration VPS.
func NewServer(redisURL string, concurrency int) *asynq.Server {
	opt, err := asynq.ParseRedisURI(redisURL)
	if err != nil {
		log.Printf("[queue] REDIS_URL invalide (%T) — serveur de workers non démarré", err)
		return nil
	}
	if concurrency <= 0 {
		concurrency = 10
	}
	return asynq.NewServer(opt, asynq.Config{
		Concurrency: concurrency,
		Queues: map[string]int{
			// account : mails de compte (confirmation, bienvenue, sécurité)
			// toujours servis avant la masse ; newsletter : envois de masse,
			// préemptés par le transactionnel en cas de saturation.
			"account":     10,
			"critical":    6,
			"default":     3,
			"newsletter":  2,
			"reconfirm":   2,
			"import_send": 1,
			"low":         1,
		},
	})
}

// NewArticlePublishedTask construit la tâche asynq article.published.
func NewArticlePublishedTask(p ArticlePublishedPayload) (*asynq.Task, error) {
	payload, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	return asynq.NewTask(TaskArticlePublished, payload, asynq.MaxRetry(3), asynq.Timeout(30*time.Second)), nil
}

// NewSubscriberCreatedTask construit la tâche asynq subscriber.created.
func NewSubscriberCreatedTask(p SubscriberCreatedPayload) (*asynq.Task, error) {
	payload, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	return asynq.NewTask(TaskSubscriberCreated, payload, asynq.MaxRetry(3), asynq.Timeout(30*time.Second)), nil
}

// NewNewsletterSendTask construit la tâche asynq newsletter.send.
func NewNewsletterSendTask(p NewsletterSendPayload) (*asynq.Task, error) {
	payload, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	return asynq.NewTask(TaskNewsletterSend, payload, asynq.MaxRetry(2), asynq.Timeout(10*time.Minute)), nil
}

// PublishNewsletterSend enqueue l'envoi d'une newsletter (fire-and-forget).
func PublishNewsletterSend(c *asynq.Client, p NewsletterSendPayload) error {
	if c == nil {
		return nil
	}
	task, err := NewNewsletterSendTask(p)
	if err != nil {
		return err
	}
	_, err = c.Enqueue(task, asynq.Queue("newsletter"))
	return err
}

// PublishNewsletterSendAfter enfile un lot de newsletter avec un délai
// (reprise après plafond quotidien ou panne passagère).
func PublishNewsletterSendAfter(c *asynq.Client, p NewsletterSendPayload, delay time.Duration) error {
	if c == nil {
		return nil
	}
	task, err := NewNewsletterSendTask(p)
	if err != nil {
		return err
	}
	_, err = c.Enqueue(task, asynq.Queue("newsletter"), asynq.ProcessIn(delay))
	return err
}

// NewNewsletterScheduledSendTask construit la tâche différée de réveil d'un
// brouillon programmé (newsletter.send_scheduled).
func NewNewsletterScheduledSendTask(p NewsletterScheduledSendPayload) (*asynq.Task, error) {
	payload, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	return asynq.NewTask(TaskNewsletterScheduledSend, payload, asynq.MaxRetry(2), asynq.Timeout(10*time.Minute)), nil
}

// PublishNewsletterScheduledSend planifie le réveil différé d'une newsletter.
// La tâche est persistée dans Redis et exécutée à l'heure dite ; le worker
// relit scheduledAt en base avant d'envoyer (reprogrammation/annulation = no-op).
func PublishNewsletterScheduledSend(c *asynq.Client, issueID string, scheduledAt time.Time) error {
	if c == nil {
		return nil
	}
	task, err := NewNewsletterScheduledSendTask(NewsletterScheduledSendPayload{
		IssueID:     issueID,
		ScheduledAt: scheduledAt.UTC().Format(time.RFC3339),
	})
	if err != nil {
		return err
	}
	_, err = c.Enqueue(task, asynq.Queue("default"), asynq.ProcessAt(scheduledAt.UTC()))
	return err
}

// NewArticleReleaseTask construit la tâche asynq newsletter.article_release
// (batch d'envoi automatique à la publication d'un article).
func NewArticleReleaseTask(p ArticleReleasePayload) (*asynq.Task, error) {
	payload, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	return asynq.NewTask(TaskNewsletterArticleRel, payload, asynq.MaxRetry(2), asynq.Timeout(10*time.Minute)), nil
}

// PublishArticleRelease enqueue un batch d'envoi de release d'article, avec
// un délai (ProcessIn) pour espacer les lots (rate-limit côté worker).
func PublishArticleRelease(c *asynq.Client, p ArticleReleasePayload, delay time.Duration) error {
	if c == nil {
		return nil
	}
	task, err := NewArticleReleaseTask(p)
	if err != nil {
		return err
	}
	_, err = c.Enqueue(task, asynq.Queue("newsletter"), asynq.ProcessIn(delay))
	return err
}

// PublishArticlePublished enqueue l'événement article.published.
func PublishArticlePublished(c *asynq.Client, p ArticlePublishedPayload) error {
	if c == nil {
		return nil
	}
	task, err := NewArticlePublishedTask(p)
	if err != nil {
		return err
	}
	_, err = c.Enqueue(task, asynq.Queue("default"), asynq.ProcessIn(1*time.Second))
	return err
}

// NewArticleLifecycleTask construit une tâche asynq article.{updated,deleted}.
func NewArticleLifecycleTask(taskType string, p ArticlePublishedPayload) (*asynq.Task, error) {
	payload, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	return asynq.NewTask(taskType, payload, asynq.MaxRetry(3), asynq.Timeout(30*time.Second)), nil
}

// PublishArticleLifecycle enqueue un événement article.updated / article.deleted
// (même payload que published — notifie les webhooks abonnés).
func PublishArticleLifecycle(c *asynq.Client, taskType string, p ArticlePublishedPayload) error {
	if c == nil {
		return nil
	}
	task, err := NewArticleLifecycleTask(taskType, p)
	if err != nil {
		return err
	}
	_, err = c.Enqueue(task, asynq.Queue("default"), asynq.ProcessIn(1*time.Second))
	return err
}

// PublishSearchSync enqueue un job de sync Meilisearch.
func PublishSearchSync(c *asynq.Client, p SearchSyncPayload) error {
	if c == nil {
		return nil
	}
	payload, err := json.Marshal(p)
	if err != nil {
		return err
	}
	task := asynq.NewTask(TaskSearchSync, payload, asynq.MaxRetry(3), asynq.Timeout(30*time.Second))
	_, err = c.Enqueue(task, asynq.Queue("low"))
	return err
}

// PublishStripeEvent enqueue un événement Stripe à traiter (worker billing).
func PublishStripeEvent(c *asynq.Client, p StripeEventPayload) error {
	if c == nil {
		return nil
	}
	payload, err := json.Marshal(p)
	if err != nil {
		return err
	}
	task := asynq.NewTask(TaskStripeEvent, payload, asynq.MaxRetry(5), asynq.Timeout(60*time.Second))
	_, err = c.Enqueue(task, asynq.Queue("critical"))
	return err
}

// PublishArticleEmbedding enqueue un job de génération d'embedding article.
func PublishArticleEmbedding(c *asynq.Client, p EmbeddingPayload) error {
	if c == nil {
		return nil
	}
	payload, err := json.Marshal(p)
	if err != nil {
		return err
	}
	task := asynq.NewTask(TaskArticleEmbedding, payload, asynq.MaxRetry(5), asynq.Timeout(120*time.Second))
	_, err = c.Enqueue(task, asynq.Queue("low"))
	return err
}

// PublishUserEmbedding enqueue un job de génération d'embedding user.
func PublishUserEmbedding(c *asynq.Client, p EmbeddingPayload) error {
	if c == nil {
		return nil
	}
	payload, err := json.Marshal(p)
	if err != nil {
		return err
	}
	task := asynq.NewTask(TaskUserEmbedding, payload, asynq.MaxRetry(5), asynq.Timeout(120*time.Second))
	_, err = c.Enqueue(task, asynq.Queue("low"))
	return err
}

// PublishPostEmbedding enqueue un job de génération d'embedding de pensée (post).
func PublishPostEmbedding(c *asynq.Client, p EmbeddingPayload) error {
	if c == nil {
		return nil
	}
	payload, err := json.Marshal(p)
	if err != nil {
		return err
	}
	task := asynq.NewTask(TaskPostEmbedding, payload, asynq.MaxRetry(5), asynq.Timeout(120*time.Second))
	_, err = c.Enqueue(task, asynq.Queue("low"))
	return err
}

// NewBulkImportTask construit la tâche asynq article.bulk_import. Timeout
// généreux : un lot peut contenir des milliers d'articles.
func NewBulkImportTask(p BulkImportPayload) (*asynq.Task, error) {
	payload, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	return asynq.NewTask(TaskBulkImport, payload, asynq.MaxRetry(3), asynq.Timeout(30*time.Minute)), nil
}

// PublishBulkImport enqueue un job d'import bulk d'articles (queue low :
// gros lots, priorité moindre que les événements temps réel).
func PublishBulkImport(c *asynq.Client, p BulkImportPayload) error {
	if c == nil {
		return nil
	}
	task, err := NewBulkImportTask(p)
	if err != nil {
		return err
	}
	_, err = c.Enqueue(task, asynq.Queue("low"))
	return err
}

// PublishSubscriberCreated enqueue l'événement subscriber.created.
func PublishSubscriberCreated(c *asynq.Client, p SubscriberCreatedPayload) error {
	if c == nil {
		return nil
	}
	task, err := NewSubscriberCreatedTask(p)
	if err != nil {
		return err
	}
	_, err = c.Enqueue(task, asynq.Queue("default"))
	return err
}

// PublishSubscriberConfirm enqueue l'envoi de l'email de confirmation double
// opt-in (tâche asynq TaskSubscriberConfirm).
func PublishSubscriberConfirm(c *asynq.Client, p SubscriberConfirmPayload) error {
	if c == nil {
		return nil
	}
	payload, err := json.Marshal(p)
	if err != nil {
		return err
	}
	task := asynq.NewTask(TaskSubscriberConfirm, payload, asynq.MaxRetry(3), asynq.Timeout(30*time.Second))
	_, err = c.Enqueue(task, asynq.Queue("account"))
	return err
}

// NewImportReconfirmWaveTask construit la tâche asynq subscriber.import_reconfirm.
func NewImportReconfirmWaveTask(p SubscriberImportReconfirmPayload) (*asynq.Task, error) {
	payload, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	return asynq.NewTask(TaskSubscriberImportReconfirm, payload, asynq.MaxRetry(5), asynq.Timeout(5*time.Second*60)), nil
}

// PublishImportReconfirmWave enfile une tranche de vague sur la file dédiée
// `reconfirm` (jamais `default` : les reconfirmations ne doivent ni affamer ni
// être affamées par les envois bulk). `delay` espace les tranches d'une même
// vague — c'est le plafonnement côté file, en plus du plafond de taille.
func PublishImportReconfirmWave(c *asynq.Client, p SubscriberImportReconfirmPayload, delay time.Duration) error {
	if c == nil {
		return nil
	}
	task, err := NewImportReconfirmWaveTask(p)
	if err != nil {
		return err
	}
	_, err = c.Enqueue(task, asynq.Queue("reconfirm"), asynq.ProcessIn(delay))
	return err
}

// NewImportSendWaveTask construit la tâche asynq subscriber.import_send.
func NewImportSendWaveTask(p SubscriberImportSendPayload) (*asynq.Task, error) {
	payload, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	return asynq.NewTask(TaskSubscriberImportSend, payload, asynq.MaxRetry(5), asynq.Timeout(5*time.Second*60)), nil
}

// PublishImportSendWave enfile une tranche de vague d'envoi encadré sur la
// file dédiée `import_send` (jamais `default` : les envois d'une liste fraîche
// ne partagent ni le rythme ni les quotas des campagnes normales).
// `delay` espace les tranches d'une même vague — plafonnement côté file, en
// plus du budget atomique et de la taille de tranche.
func PublishImportSendWave(c *asynq.Client, p SubscriberImportSendPayload, delay time.Duration) error {
	if c == nil {
		return nil
	}
	task, err := NewImportSendWaveTask(p)
	if err != nil {
		return err
	}
	_, err = c.Enqueue(task, asynq.Queue("import_send"), asynq.ProcessIn(delay))
	return err
}

// NewStaffCampaignTask construit la tâche asynq staff.campaign.
func NewStaffCampaignTask(p StaffCampaignPayload) (*asynq.Task, error) {
	payload, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	return asynq.NewTask(TaskStaffCampaign, payload, asynq.MaxRetry(5), asynq.Timeout(5*time.Second*60)), nil
}

// PublishStaffCampaign enfile une tranche de campagne administrative (file
// `default`, avec délai pour étaler les tranches).
func PublishStaffCampaign(c *asynq.Client, p StaffCampaignPayload) error {
	return PublishStaffCampaignDelayed(c, p, 0)
}

// PublishStaffCampaignDelayed enfile avec un délai (tranches suivantes).
func PublishStaffCampaignDelayed(c *asynq.Client, p StaffCampaignPayload, delay time.Duration) error {
	if c == nil {
		return nil
	}
	task, err := NewStaffCampaignTask(p)
	if err != nil {
		return err
	}
	_, err = c.Enqueue(task, asynq.Queue("default"), asynq.ProcessIn(delay))
	return err
}

// PublishSubscriberWelcome enqueue l'envoi de l'email de bienvenue après
// confirmation du double opt-in (tâche asynq TaskSubscriberWelcome).
func PublishSubscriberWelcome(c *asynq.Client, p SubscriberWelcomePayload) error {
	if c == nil {
		return nil
	}
	payload, err := json.Marshal(p)
	if err != nil {
		return err
	}
	task := asynq.NewTask(TaskSubscriberWelcome, payload, asynq.MaxRetry(3), asynq.Timeout(30*time.Second))
	_, err = c.Enqueue(task, asynq.Queue("account"))
	return err
}

// PublishSecurityAlertEmail enfile l'envoi d'une alerte de sécurité sur la
// file `critical` (no-op si le client asynq est nil).
func PublishSecurityAlertEmail(c *asynq.Client, p SecurityAlertEmailPayload) error {
	if c == nil {
		return nil
	}
	payload, err := json.Marshal(p)
	if err != nil {
		return err
	}
	task := asynq.NewTask(TaskSecurityAlertEmail, payload, asynq.MaxRetry(3), asynq.Timeout(30*time.Second))
	_, err = c.Enqueue(task, asynq.Queue("account"))
	return err
}
