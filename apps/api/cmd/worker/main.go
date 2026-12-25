// cmd/worker — point d'entrée des workers asynq (qoe.fi).
package main

import (
	"context"
	"log"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/hibiken/asynq"
	"github.com/joho/godotenv"

	"github.com/qoefi/api/internal/cache"
	"github.com/qoefi/api/internal/comms"
	"github.com/qoefi/api/internal/config"
	"github.com/qoefi/api/internal/dbpool"
	"github.com/qoefi/api/internal/flags"
	"github.com/qoefi/api/internal/logging"
	"github.com/qoefi/api/internal/modules/admin"
	"github.com/qoefi/api/internal/modules/billing"
	"github.com/qoefi/api/internal/modules/imports"
	"github.com/qoefi/api/internal/modules/legal"
	"github.com/qoefi/api/internal/modules/mediaassets"
	"github.com/qoefi/api/internal/queue"
	"github.com/qoefi/api/internal/supastorage"
	"github.com/qoefi/api/internal/umami"
	"github.com/qoefi/api/internal/workers"
)

func main() {
	_ = godotenv.Load("../../../.env")
	_ = godotenv.Load()
	// `log` stdlib est utilisé par les workers : sans writer rédigé, les emails
	// et jetons passés en query y seraient écrits en clair.
	logging.InitDefault()

	cfg := config.Load()
	// Même fail-fast que l'API : un worker qui envoie des e-mails sans secret
	// de désinscription produirait des liens non signés.
	if cfg.EmailProvider != "" && strings.TrimSpace(cfg.NewsletterUnsubSecret) == "" {
		log.Fatalf("NEWSLETTER_UNSUB_SECRET manquant alors que EMAIL_PROVIDER=%s", cfg.EmailProvider)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	pool, err := dbpool.New(ctx, cfg.DatabaseURL, cfg.PoolSize())
	if err != nil {
		log.Fatalf("connexion base de données: %v", err)
	}
	defer pool.Close()

	asynqClient := queue.NewClient(cfg.RedisURL)

	webhookWorker := workers.NewWebhookWorker(pool)
	webhookWorker.SetAsynqClient(asynqClient)
	newsletterWorker := workers.NewNewsletterWorker(pool)
	newsletterWorker.SetFlags(flags.NewService(pool))
	newsletterWorker.SetAsynqClient(asynqClient)
	newsletterWorker.SetRatePerMinute(cfg.NewsletterRatePerMinute)
	confirmWorker := workers.NewConfirmEmailWorker(pool)
	welcomeWorker := workers.NewWelcomeEmailWorker(pool)
	stripeWorker := workers.NewStripeWorker(pool, cache.Client(cfg.RedisURL))
	stripeWorker.SetStripeClient(billing.NewStripeClient(cfg.StripeSecretKey, ""))
	searchWorker := workers.NewSearchWorker(pool)
	searchWorker.Setup(ctx)
	embeddingWorker := workers.NewEmbeddingWorker(pool)
	importsSvc := imports.NewService(pool, asynqClient)
	bulkImportWorker := workers.NewBulkImportWorker(importsSvc)
	// Vagues de reconfirmation : même service que le dépôt (cohérence des
	// compteurs), file dédiée `reconfirm`, tranches plafonnées.
	reconfirmWorker := workers.NewImportReconfirmWorker(importsSvc)
	reconfirmWorker.SetAsynqClient(asynqClient)
	// Envoi encadré : même service, file dédiée `import_send`, budget
	// atomique. Compteurs et quotas séparés des campagnes normales.
	importSendWorker := workers.NewImportSendWorker(importsSvc)
	importSendWorker.SetAsynqClient(asynqClient)
	// Campagnes staff : service admin (superadmin-only), file `default`
	// (volumes faibles supervisés, pas de quotas à séparer).
	adminSvc := admin.NewService(pool)
	staffCampaignWorker := workers.NewStaffCampaignWorker(pool, adminSvc)
	staffCampaignWorker.SetAsynqClient(asynqClient)
	securityAlertWorker := workers.NewSecurityAlertWorker(pool)
	moderationWorker := workers.NewModerationWorker(pool, asynqClient)

	mux := asynq.NewServeMux()
	handlers := buildHandlers(workerDeps{
		webhook:       webhookWorker,
		newsletter:    newsletterWorker,
		confirm:       confirmWorker,
		welcome:       welcomeWorker,
		stripe:        stripeWorker,
		search:        searchWorker,
		embedding:     embeddingWorker,
		bulkImport:    bulkImportWorker,
		reconfirm:     reconfirmWorker,
		importSend:    importSendWorker,
		staffCampaign: staffCampaignWorker,
		securityAlert: securityAlertWorker,
		moderation:    moderationWorker,
	})
	for taskType, fn := range handlers {
		mux.HandleFunc(taskType, fn)
	}

	srv := queue.NewServer(cfg.RedisURL, 10)
	if srv == nil {
		log.Fatal("URL Redis invalide pour asynq")
	}

	go func() {
		log.Println("worker asynq démarré")
		if err := srv.Run(mux); err != nil {
			log.Fatalf("worker asynq: %v", err)
		}
	}()

	// Nettoyage TTL des documents de collaboration (Yjs) : purge des
	// brouillons non touchés depuis 14 jours, toutes les 6 heures.
	go workers.RunCollabCleanup(ctx, pool, 6*time.Hour, 14*24*time.Hour)

	// Cycle de vie des images (MediaAsset) : réconciliation avec les tables
	// métier (attache / détache) puis purge des orphelins expirés (objet
	// storage + ligne DB). Premier passage au démarrage (rattrapage).
	mediaStore := supastorage.New(cfg.SupabaseURL, cfg.SupabaseServiceRoleKey)
	mediaAssetsSvc := mediaassets.NewService(pool)
	mediaAssetsSvc.SetQuotaBytes(cfg.MediaQuotaBytesPerUser)
	mediaAssetsSvc.SetUploadsPerHour(cfg.MediaUploadsPerHour)
	mediaInterval := time.Duration(cfg.MediaLifecycleIntervalMinutes) * time.Minute
	mediaGrace := time.Duration(cfg.MediaSoftDeleteGraceDays) * 24 * time.Hour
	go workers.RunMediaLifecycle(ctx, pool, mediaAssetsSvc, mediaStore, mediaInterval, mediaGrace)

	// Publication automatique des articles programmés (SCHEDULED → PUBLISHED) :
	// bascule + fanout asynq (webhooks, newsletter, embedding, search), toutes
	// les minutes (rattrape au démarrage les articles passés pendant une coupure).
	go workers.RunScheduledPublisher(ctx, pool, asynqClient, time.Minute)

	// Provisionnement automatique des websites Umami : chaque publication sans
	// "umamiWebsiteId" reçoit son website (créé via l'API Umami) → le créateur
	// voit ses stats dans le studio sans aucun lien manuel. Toutes les 5 min.
	go workers.RunUmamiProvisioner(ctx, pool, umami.NewClient(cfg.UmamiAPIURL, cfg.UmamiAPIKey, cfg.UmamiUser, cfg.UmamiPass), 5*time.Minute)

	// Rétention des sessions de lecture (90 jours) : purge par lots bornés,
	// toutes les heures. Seul point de suppression — le chemin chaud du
	// tracking n'écrit plus aucun DELETE.
	go workers.RunReadingSessionRetention(ctx, pool, time.Hour, workers.ReadingSessionRetention)

	// Rétention des signaux de fonctionnalité (180 jours) : purge par lots
	// bornés, une fois par jour. Seul point de suppression — le service ne
	// déclenche plus de DELETE sur le chemin de la réponse.
	go workers.RunFeatureSignalRetention(ctx, pool, 24*time.Hour, workers.FeatureSignalRetention)

	// Fournisseur email partagé (SMTP go-mail / Resend) enveloppé dans la
	// passerelle unifiée comms.Gateway (oppositions, circuit breaker, bounces,
	// métriques Prometheus). Inactif si aucun fournisseur n'est configuré.
	emailProvider := comms.WrapTransport(pool, workers.NewEmailProvider(workers.EmailProviderConfig{
		Provider: cfg.EmailProvider,
		SMTP: workers.SMTPConfig{
			Host:       cfg.SMTPHost,
			Port:       cfg.SMTPPort,
			User:       cfg.SMTPUser,
			Pass:       cfg.SMTPPass,
			From:       cfg.EmailFrom,
			Secure:     cfg.SMTPSecure,
			ReplyTo:    cfg.EmailReplyTo,
			BounceFrom: cfg.EmailBounceFrom,
		},
		ResendAPIKey: cfg.ResendAPIKey,
		ReplyTo:      cfg.EmailReplyTo,
	}), cfg.EmailFrom)
	// Envois de masse (newsletters, releases, imports, campagnes) : adresse
	// d'expéditeur dédiée (EMAIL_BULK_FROM) pour séparer la réputation de
	// l'envoi transactionnel.
	newsletterWorker.SetEmailProvider(emailProvider, cfg.EmailBulkFrom)
	confirmWorker.SetEmailProvider(emailProvider, cfg.EmailFrom)
	welcomeWorker.SetEmailProvider(emailProvider, cfg.EmailFrom)
	importSendWorker.SetEmailProvider(emailProvider, cfg.EmailBulkFrom)
	staffCampaignWorker.SetEmailProvider(emailProvider, cfg.EmailBulkFrom)
	securityAlertWorker.SetEmailProvider(emailProvider, cfg.EmailFrom)
	if emailProvider != nil {
		go workers.RunEmailDeliveryLoop(ctx, pool, emailProvider, cfg.EmailFrom, 30*time.Second, 50)
		// 💤 Abonnés newsletter inactifs (sans suivi d'ouverture) : rappel à
		// 180 jours sans activité, puis mise en pause automatique 30 jours
		// après le rappel sans réaction. Une passe par jour.
		go workers.RunNewsletterInactivityLoop(ctx, pool, emailProvider, cfg.EmailBulkFrom, 24*time.Hour, 200)
		// 📣 Avis légaux : prévenir les personnes dont le consentement doit être
		// renouvelé après la publication d'une nouvelle version (art. 12 RGPD).
		go workers.RunLegalNoticeLoop(ctx, pool, emailProvider, cfg.EmailFrom, cfg.LegalPortalBaseURL, time.Minute, 50)
	} else {
		log.Println("[email-delivery] désactivé (EMAIL_PROVIDER non configuré)")
	}

	// 🔄 Cycle de vie légal : ouvre les revues arrivées à échéance, propose un
	// brouillon à relire, publie les brouillons arrivés dans leur fenêtre
	// planifiée, puis envoie les rappels aux superadmins. Le cycle tourne même
	// sans fournisseur email — seuls les rappels attendent un provider.
	legalSvc := legal.NewService(pool)
	interval := time.Duration(cfg.LegalLifecycleIntervalMinutes) * time.Minute
	go workers.RunLegalLifecycleLoop(
		ctx, pool, emailProvider, cfg.EmailFrom, cfg.LegalAdminBaseURL, interval, 50,
		func(runCtx context.Context) error {
			run, err := legalSvc.RunLifecycle(runCtx, time.Now())
			if run != nil && (run.ReviewsOpened > 0 || run.DraftsProposed > 0 || len(run.Published) > 0) {
				log.Printf("[legal-lifecycle] revues=%d brouillons=%d publiées=%d rappels=%d",
					run.ReviewsOpened, run.DraftsProposed, len(run.Published), run.RemindersQueued)
			}
			if run != nil {
				for _, e := range run.Errors {
					log.Printf("[legal-lifecycle] %s", e)
				}
			}
			return err
		},
	)

	// 🗓️ Revue périodique des accès staff (plan console, Phase 8) : capture
	// l'instantané mensuel immuable des attributions et échéances. Idempotent :
	// ne réécrit pas si la période en cours est déjà scellée.
	go workers.RunAccessReviewLoop(
		ctx, pool, 24*time.Hour,
		func(runCtx context.Context) error {
			_, err := adminSvc.SnapshotAccessReview(runCtx, "", false)
			return err
		},
	)

	<-ctx.Done()
	log.Println("arrêt des workers…")
	srv.Shutdown()
}

// workerDeps porte les workers concrets utilisés par le mux asynq (injectés
// en test pour vérifier le câblage tâche → handler).
type workerDeps struct {
	webhook       *workers.WebhookWorker
	newsletter    *workers.NewsletterWorker
	confirm       *workers.ConfirmEmailWorker
	welcome       *workers.WelcomeEmailWorker
	stripe        *workers.StripeWorker
	search        *workers.SearchWorker
	embedding     *workers.EmbeddingWorker
	bulkImport    *workers.BulkImportWorker
	reconfirm     *workers.ImportReconfirmWorker
	staffCampaign *workers.StaffCampaignWorker
	importSend    *workers.ImportSendWorker
	securityAlert *workers.SecurityAlertWorker
	moderation    *workers.ModerationWorker
}

// buildHandlers exprime le mapping tâche asynq → handler worker sous forme de
// map (testable sans démarrer de serveur). L'article publié chaîne webhooks
// puis newsletter ; les autres tâches ont un handler unique.
func buildHandlers(d workerDeps) map[string]asynq.HandlerFunc {
	return map[string]asynq.HandlerFunc{
		queue.TaskArticlePublished: func(ctx context.Context, t *asynq.Task) error {
			if err := d.webhook.HandleProcesses(ctx, t, queue.TaskArticlePublished); err != nil {
				return err
			}
			return d.newsletter.HandleArticlePublished(ctx, t)
		},
		queue.TaskArticleUpdated: func(ctx context.Context, t *asynq.Task) error {
			return d.webhook.HandleProcesses(ctx, t, queue.TaskArticleUpdated)
		},
		queue.TaskArticleDeleted: func(ctx context.Context, t *asynq.Task) error {
			return d.webhook.HandleProcesses(ctx, t, queue.TaskArticleDeleted)
		},
		queue.TaskSubscriberCreated: func(ctx context.Context, t *asynq.Task) error {
			return d.webhook.HandleProcesses(ctx, t, queue.TaskSubscriberCreated)
		},
		queue.TaskSubscriberConfirm:         d.confirm.HandleSubscriberConfirm,
		queue.TaskSubscriberWelcome:         d.welcome.HandleSubscriberWelcome,
		queue.TaskPostLiked:                 d.newsletter.HandlePostLiked,
		queue.TaskNewsletterSend:            d.newsletter.HandleNewsletterSend,
		queue.TaskNewsletterScheduledSend:   d.newsletter.HandleScheduledNewsletterSend,
		queue.TaskNewsletterArticleRel:      d.newsletter.HandleArticleRelease,
		queue.TaskStripeEvent:               d.stripe.HandleStripeEvent,
		queue.TaskSearchSync:                d.search.HandleSearchSync,
		queue.TaskArticleEmbedding:          d.embedding.HandleArticleEmbedding,
		queue.TaskUserEmbedding:             d.embedding.HandleUserEmbedding,
		queue.TaskPostEmbedding:             d.embedding.HandlePostEmbedding,
		queue.TaskBulkImport:                d.bulkImport.HandleBulkImport,
		queue.TaskSubscriberImportReconfirm: d.reconfirm.HandleImportReconfirmWave,
		queue.TaskSubscriberImportSend:      d.importSend.HandleImportSendWave,
		queue.TaskStaffCampaign:             d.staffCampaign.HandleStaffCampaign,
		queue.TaskSecurityAlertEmail:        d.securityAlert.HandleSecurityAlert,
		queue.TaskWebhookDeliver:            d.webhook.HandleDeliver,
		queue.TaskModerationScreen:          d.moderation.HandleModerationScreen,
	}
}
