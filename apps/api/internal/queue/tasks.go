// Package queue définit les tâches asynq et leurs payloads (domaine d'événements).
package queue

// Types de tâches (miroir des événements de domaine TS).
const (
	TaskArticlePublished        = "article.published"
	TaskArticleUpdated          = "article.updated"
	TaskArticleDeleted          = "article.deleted"
	TaskSubscriberCreated       = "subscriber.created"
	TaskPostLiked               = "post.liked"
	TaskStripeEvent             = "stripe.event"
	TaskSearchSync              = "search.sync"
	TaskArticleEmbedding        = "embedding.article"
	TaskUserEmbedding           = "embedding.user"
	TaskPostEmbedding           = "embedding.post"
	TaskNewsletterSend          = "newsletter.send"
	TaskNewsletterScheduledSend = "newsletter.send_scheduled"
	TaskNewsletterArticleRel    = "newsletter.article_release"
	TaskBulkImport              = "article.bulk_import"
	TaskSubscriberConfirm       = "subscriber.confirm"
	TaskSubscriberWelcome       = "subscriber.welcome"
	// TaskSubscriberImportReconfirm porte une tranche d'envoi de demandes de
	// reconfirmation pour un lot d'import approuvé (file dédiée `reconfirm`,
	// vagues plafonnées) : jamais mélangée aux envois bulk/newsletter.
	TaskSubscriberImportReconfirm = "subscriber.import_reconfirm"
	// TaskSubscriberImportSend porte une tranche d'envoi encadré
	// (approved_direct) pour un lot d'import (file dédiée `import_send`,
	// budget atomique) : jamais mélangée aux campagnes créateur normales ni
	// aux reconfirmations — les quotas d'une liste fraîche restent séparés.
	TaskSubscriberImportSend = "subscriber.import_send"
	// TaskStaffCampaign porte une tranche d'une campagne administrative
	// (file `default` : volumes faibles supervisés, pas de quotas à séparer).
	TaskStaffCampaign = "staff.campaign"
	// TaskSecurityAlertEmail envoie une alerte de sécurité par email à un
	// utilisateur (nouvelle connexion, changement de mot de passe/email/MFA,
	// gestion de clé API, mise en quarantaine).
	TaskSecurityAlertEmail = "security.alert_email"
	// TaskWebhookDeliver exécute la livraison HTTP d'un webhook individuel avec
	// retries indépendants et compteur de pannes consécutives.
	TaskWebhookDeliver = "webhook.deliver"
	// TaskModerationScreen exécute le dépistage IA asynchrone (omni-moderation-latest).
	TaskModerationScreen = "moderation.screen"
)

// BulkImportPayload est le payload de TaskBulkImport (import bulk asynchrone).
type BulkImportPayload struct {
	JobID string `json:"jobId"`
}

// SearchSyncPayload est un job de sync Meilisearch (upsert/delete).
type SearchSyncPayload struct {
	ArticleID string `json:"articleId"`
	Action    string `json:"action"` // "upsert" | "delete"
}

// StripeEventPayload est le payload d'un événement Stripe à traiter.
type StripeEventPayload struct {
	EventID   string         `json:"eventId"`
	EventType string         `json:"eventType"`
	Data      map[string]any `json:"data"`
}

// ArticlePublishedPayload est le payload de TaskArticlePublished.
type ArticlePublishedPayload struct {
	EventID          string `json:"eventId"`
	PublisherID      string `json:"publisherId"`
	ArticleID        string `json:"articleId"`
	AuthorID         string `json:"authorId"`
	Title            string `json:"title"`
	Slug             string `json:"slug"`
	Visibility       string `json:"visibility"`
	PublishedAt      string `json:"publishedAt"`
	SendEmail        bool   `json:"sendEmail"`
	EmailSubject     string `json:"emailSubject,omitempty"`
	EmailPreviewText string `json:"emailPreviewText,omitempty"`
}

// SubscriberCreatedPayload est le payload de TaskSubscriberCreated.
type SubscriberCreatedPayload struct {
	EventID      string `json:"eventId"`
	SubscriberID string `json:"subscriberId"`
	PublisherID  string `json:"publisherId"`
	CreatorID    string `json:"creatorId"`
	Email        string `json:"email"`
	IsPremium    bool   `json:"isPremium"`
	CreatedAt    string `json:"createdAt"`
}

// SubscriberConfirmPayload est le payload de TaskSubscriberConfirm : envoi de
// l'email de confirmation double opt-in après une inscription publique.
type SubscriberConfirmPayload struct {
	Email       string `json:"email"`
	PublisherID string `json:"publisherId"`
}

// SubscriberWelcomePayload est le payload de TaskSubscriberWelcome : envoi de
// l'email de bienvenue après confirmation du double opt-in.
type SubscriberWelcomePayload struct {
	Email       string `json:"email"`
	PublisherID string `json:"publisherId"`
}

// SubscriberImportReconfirmPayload est le payload de
// TaskSubscriberImportReconfirm : traiter une tranche de la vague (chunk
// plafonné), puis ré-enfiler la suite avec un délai si la vague continue.
type SubscriberImportReconfirmPayload struct {
	WaveID string `json:"waveId"`
}

// SubscriberImportSendPayload est le payload de TaskSubscriberImportSend :
// traiter une tranche de la vague d'envoi encadré, puis ré-enfiler la suite
// avec un délai si la vague continue et que le budget le permet.
type SubscriberImportSendPayload struct {
	WaveID string `json:"waveId"`
}

// StaffCampaignPayload est le payload de TaskStaffCampaign : traiter une
// tranche d'une campagne administrative, puis ré-enfiler la suite avec un
// délai s'il reste des livraisons.
type StaffCampaignPayload struct {
	CampaignID string `json:"campaignId"`
}

// EmbeddingPayload est un job de génération d'embedding (article, user ou post).
type EmbeddingPayload struct {
	ArticleID string `json:"articleId,omitempty"`
	UserID    string `json:"userId,omitempty"`
	PostID    string `json:"postId,omitempty"`
}

// NewsletterSendPayload est le payload de TaskNewsletterSend (envoi d'une
// NewsletterIssue aux abonnés receiveArticles de la publication).
type NewsletterSendPayload struct {
	IssueID string `json:"issueId"`
}

// NewsletterScheduledSendPayload est le payload de TaskNewsletterScheduledSend :
// réveil différé d'un brouillon programmé. Le worker relit scheduledAt en base
// avant d'envoyer (une reprogrammation ou une annulation rend la tâche no-op).
type NewsletterScheduledSendPayload struct {
	IssueID     string `json:"issueId"`
	ScheduledAt string `json:"scheduledAt"`
}

// ArticleReleasePayload est le payload de TaskNewsletterArticleRel : envoi
// automatique d'un email à la publication d'un article (synchro release).
type ArticleReleasePayload struct {
	ArticleID string `json:"articleId"`
}

// PostLikedPayload est le payload de TaskPostLiked.
type PostLikedPayload struct {
	EventID     string `json:"eventId"`
	PostID      string `json:"postId"`
	UserID      string `json:"userId"`
	AuthorID    string `json:"authorId"`
	PublisherID string `json:"publisherId"`
	CreatedAt   string `json:"createdAt"`
}

// SecurityAlertEmailPayload est le payload de TaskSecurityAlertEmail.
type SecurityAlertEmailPayload struct {
	UserID    string `json:"userId"`
	Email     string `json:"email"`
	EventType string `json:"eventType"`
	IPSubnet  string `json:"ipSubnet,omitempty"`
	UserAgent string `json:"userAgent,omitempty"`
	Reason    string `json:"reason,omitempty"`
	Actor     string `json:"actor,omitempty"`
	Occurred  string `json:"occurredAt"`
}

// WebhookDeliverPayload est le payload d'une livraison unitaire TaskWebhookDeliver.
type WebhookDeliverPayload struct {
	WebhookID   string         `json:"webhookId"`
	PublisherID string         `json:"publisherId"`
	URL         string         `json:"url"`
	Secret      string         `json:"secret"`
	Event       string         `json:"event"`
	EventID     string         `json:"eventId,omitempty"`
	Payload     map[string]any `json:"payload"`
}

// ModerationScreenPayload est le payload de TaskModerationScreen.
type ModerationScreenPayload struct {
	Surface   string   `json:"surface"`
	SubjectID string   `json:"subjectId,omitempty"`
	UserID    string   `json:"userId,omitempty"`
	Text      string   `json:"text"`
	MediaURLs []string `json:"mediaUrls,omitempty"`
}
