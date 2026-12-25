// cmd/server — point d'entrée de l'API HTTP Go (qoe.fi).
package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os/signal"
	"strings"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/hibiken/asynq"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
	"github.com/redis/go-redis/v9"

	"github.com/qoefi/api/internal/adminauthz"
	"github.com/qoefi/api/internal/antispam"
	"github.com/qoefi/api/internal/cache"
	"github.com/qoefi/api/internal/comms"
	"github.com/qoefi/api/internal/config"
	"github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/dbpool"
	"github.com/qoefi/api/internal/emailverify"
	"github.com/qoefi/api/internal/flags"
	"github.com/qoefi/api/internal/logging"
	authmw "github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/moderation"
	"github.com/qoefi/api/internal/modules/admin"
	"github.com/qoefi/api/internal/modules/agenda"
	aimod "github.com/qoefi/api/internal/modules/ai"
	"github.com/qoefi/api/internal/modules/analytics"
	"github.com/qoefi/api/internal/modules/appeals"
	"github.com/qoefi/api/internal/modules/articles"
	"github.com/qoefi/api/internal/modules/billing"
	booksmod "github.com/qoefi/api/internal/modules/books"
	"github.com/qoefi/api/internal/modules/collaborations"
	"github.com/qoefi/api/internal/modules/conversations"
	"github.com/qoefi/api/internal/modules/creator"
	"github.com/qoefi/api/internal/modules/devtools"
	"github.com/qoefi/api/internal/modules/discover"
	"github.com/qoefi/api/internal/modules/ebooks"
	"github.com/qoefi/api/internal/modules/events"
	exportsmod "github.com/qoefi/api/internal/modules/exports"
	"github.com/qoefi/api/internal/modules/features"
	"github.com/qoefi/api/internal/modules/feed"
	"github.com/qoefi/api/internal/modules/highlights"
	"github.com/qoefi/api/internal/modules/home"
	"github.com/qoefi/api/internal/modules/imports"
	"github.com/qoefi/api/internal/modules/legal"
	"github.com/qoefi/api/internal/modules/media"
	"github.com/qoefi/api/internal/modules/mediaassets"
	"github.com/qoefi/api/internal/modules/newsletters"
	"github.com/qoefi/api/internal/modules/notifications"
	"github.com/qoefi/api/internal/modules/oauth"
	"github.com/qoefi/api/internal/modules/placements"
	"github.com/qoefi/api/internal/modules/posts"
	"github.com/qoefi/api/internal/modules/publishers"
	"github.com/qoefi/api/internal/modules/search"
	"github.com/qoefi/api/internal/modules/settings"
	"github.com/qoefi/api/internal/modules/support"
	"github.com/qoefi/api/internal/modules/tracking"
	"github.com/qoefi/api/internal/modules/users"
	"github.com/qoefi/api/internal/modules/webhooks"
	"github.com/qoefi/api/internal/modules/workspaces"
	"github.com/qoefi/api/internal/queue"
	"github.com/qoefi/api/internal/scraping"
	"github.com/qoefi/api/internal/secguard"
	"github.com/qoefi/api/internal/supastorage"
	"github.com/qoefi/api/internal/trust"
	"github.com/qoefi/api/internal/umami"
	"github.com/qoefi/api/internal/workers"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	if err := run(ctx); err != nil {
		log.Fatalf("api: %v", err)
	}
}

// run démarre l'API HTTP et se bloque jusqu'à l'annulation de ctx (SIGINT/
// SIGTERM en prod), puis arrête proprement le serveur. Séparée de main() pour
// être testable (ctx pré-annulé → cycle de vie complet sans vraies signaux).
func run(ctx context.Context) error {
	// Charge le .env local (apps/api/.env, synchronisé par scripts/copy-env.js)
	// ou celui de la racine du monorepo, selon le CWD de lancement.
	_ = godotenv.Load(".env", "../.env", "../../.env")

	logging.InitDefault()
	cfg := config.Load()
	// Fail-fast : un serveur qui envoie des e-mails sans secret de
	// désinscription produirait des liens non signés (rejetés en silence par
	// les clients mail). On refuse de démarrer plutôt que de dégrader.
	if cfg.EmailProvider != "" && strings.TrimSpace(cfg.NewsletterUnsubSecret) == "" {
		return fmt.Errorf("NEWSLETTER_UNSUB_SECRET manquant alors que EMAIL_PROVIDER=%s : liens de désinscription/confirmation non signables", cfg.EmailProvider)
	}

	pool, err := dbpool.New(ctx, cfg.DatabaseURL, cfg.PoolSize())
	if err != nil {
		return fmt.Errorf("connexion base de données: %w", err)
	}
	defer pool.Close()

	// Fournisseur d'identité OAuth 2.1 / OIDC (qoe.fi) — service partagé entre
	// le routeur et la boucle de purge périodique des artefacts.
	oauthService := oauth.NewService(pool, cfg.OAuthIssuer, cfg.OAuthAuthorizeURL, cfg.OAuthSigningKey)
	go oauth.Cleanup(ctx, oauthService, time.Hour)

	readyState := &atomic.Bool{}
	readyState.Store(true)

	r := newRouter(RouterDeps{
		Pool:                   pool,
		Ready:                  readyState,
		Redis:                  cache.Client(cfg.RedisURL),
		Asynq:                  queue.NewClient(cfg.RedisURL),
		JWTSecret:              cfg.JWTSecret,
		SupabaseAuthURL:        cfg.SupabaseAuthURL,
		SupabaseJWTIssuers:     cfg.SupabaseJWTIssuers,
		SupabaseServiceRoleKey: cfg.SupabaseServiceRoleKey,
		StripeWebhookKey:       cfg.StripeWebhookSecret,
		StripeSecretKey:        cfg.StripeSecretKey,
		StripePlusPriceID:      cfg.StripePlusPriceID,
		BillingReturnBaseURL:   cfg.BillingReturnBaseURL,
		BillingStudioBaseURL:   cfg.BillingStudioBaseURL,
		InternalSecret:         cfg.InternalSecret,
		DevtoolsDevOnly:        cfg.DevtoolsDevOnly,
		UmamiAPIURL:            cfg.UmamiAPIURL,
		UmamiAPIKey:            cfg.UmamiAPIKey,
		UmamiUser:              cfg.UmamiUser,
		UmamiPass:              cfg.UmamiPass,
		DefaultUmamiSite:       cfg.DefaultUmamiWebsiteID,
		UmamiDatabaseURL:       cfg.UmamiDatabaseURL,
		AnalyticsAnonSecret:    cfg.AnalyticsAnonSecret,
		SupabaseURL:            cfg.SupabaseURL,
		MediaCDNBaseURL:        cfg.MediaCDNBaseURL,
		MediaQuotaBytesPerUser: cfg.MediaQuotaBytesPerUser,
		MediaUploadsPerHour:    cfg.MediaUploadsPerHour,
		APIKeyRateLimit:        cfg.APIKeyRateLimit,
		FlagsSigningKey:        cfg.FlagsSigningKey,
		LegalExportSigningKey:  cfg.LegalExportSigningKey,
		OAuth:                  oauthService,
		EmailProvider: comms.WrapTransport(pool, workers.NewEmailProvider(workers.EmailProviderConfig{
			Provider: cfg.EmailProvider,
			SMTP: workers.SMTPConfig{
				Host: cfg.SMTPHost, Port: cfg.SMTPPort,
				User: cfg.SMTPUser, Pass: cfg.SMTPPass,
				From: cfg.EmailFrom, Secure: cfg.SMTPSecure,
			},
			ResendAPIKey: cfg.ResendAPIKey,
		}), cfg.EmailFrom),
		EmailFrom: cfg.EmailFrom,
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           r,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    64 << 10,
	}

	serveErr := make(chan error, 1)
	go func() {
		log.Printf("api démarré sur :%s", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			serveErr <- err
			return
		}
		serveErr <- nil
	}()

	select {
	case err := <-serveErr:
		return err
	case <-ctx.Done():
	}

	// Drain zéro-coupure : /readyz bascule immédiatement en 503 pour que Caddy /
	// le load-balancer cesse d'envoyer du trafic avant l'arrêt des connexions.
	readyState.Store(false)
	log.Println("arrêt en cours…")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return srv.Shutdown(shutdownCtx)
}

// RouterDeps porte les dépendances partagées par newRouter (injectables en test).
type RouterDeps struct {
	Pool                   *pgxpool.Pool
	Ready                  *atomic.Bool
	Redis                  *redis.Client
	Asynq                  *asynq.Client
	JWTSecret              string
	SupabaseAuthURL        string
	SupabaseJWTIssuers     []string
	SupabaseServiceRoleKey string
	StripeWebhookKey       string
	// Encaissement (Checkout/portail) : clé secrète, tarif Plus, origine de retour.
	StripeSecretKey      string
	StripePlusPriceID    string
	BillingReturnBaseURL string
	BillingStudioBaseURL string
	InternalSecret       string
	// DevtoolsDevOnly active le panneau de dev par secret partagé (hors prod).
	DevtoolsDevOnly  bool
	UmamiAPIURL      string
	UmamiAPIKey      string
	UmamiUser        string
	UmamiPass        string
	DefaultUmamiSite string
	UmamiDatabaseURL string
	// AnalyticsAnonSecret est la clé HMAC dédiée au hash journalier des
	// sessions de lecture anonymes (aucun repli, cf. internal/config).
	AnalyticsAnonSecret string
	// OAuth est le service du fournisseur d'identité OAuth 2.1 / OIDC.
	OAuth *oauth.Service
	// SupabaseURL est l'origine Supabase (auth + storage REST) pour les uploads.
	SupabaseURL string
	// MediaCDNBaseURL est l'origine publique des images (rewrite CDN).
	MediaCDNBaseURL string
	// MediaQuotaBytesPerUser borne le volume stocké par utilisateur.
	MediaQuotaBytesPerUser int64
	// MediaUploadsPerHour borne les nouveaux uploads par heure.
	MediaUploadsPerHour int64
	// APIKeyRateLimit est le quota de requêtes par minute PAR CLÉ API créateur.
	APIKeyRateLimit int
	// FlagsSigningKey signe GET /v1/flags (HMAC-SHA256) pour les widgets tiers.
	FlagsSigningKey string
	// LegalExportSigningKey est la graine Ed25519 (base64) qui signe les exports
	// du registre de consentement. Vide → exports signés refusés.
	LegalExportSigningKey string
	// EmailProvider est le fournisseur email partagé (SMTP/Resend) pour
	// l'envoi de test du panneau email. Nil → 503 explicite sur l'endpoint.
	EmailProvider workers.EmailProvider
	// EmailFrom est l'adresse d'expéditeur plateforme (cfg.EmailFrom).
	EmailFrom string
	// AdminRegistry (optionnel) : si fourni, reçoit toutes les routes montées
	// sur la console admin pour inspection / audit de sécurité.
	AdminRegistry *adminauthz.Registry
}

// newRouter assemble l'API complète (routes publiques + créateur + workers
// events). Séparée de main() pour être testable de bout en bout (smoke test).
func newRouter(d RouterDeps) *chi.Mux {
	rc := d.Redis
	asynqClient := d.Asynq
	pool := d.Pool

	// Stockage d'images (Supabase Storage) + registre de médiathèque :
	// partagés par les handlers créateur (POST /v1/creator/media).
	mediaStore := supastorage.New(d.SupabaseURL, d.SupabaseServiceRoleKey)
	mediaAssetsSvc := mediaassets.NewService(pool)
	mediaAssetsSvc.SetQuotaBytes(d.MediaQuotaBytesPerUser)
	mediaAssetsSvc.SetUploadsPerHour(d.MediaUploadsPerHour)
	// Origines média autorisées pour les URLs enregistrées (fail-closed) : les
	// URLs restent composées côté serveur, jamais par le client.
	mediaAssetsSvc.SetMediaPolicy(antispam.NewMediaPolicy(d.MediaCDNBaseURL, d.SupabaseURL))
	// Suppression d'un média par son propriétaire : l'objet storage est retiré
	// immédiatement quand aucun autre asset vivant ne le partage (sinon le
	// worker de purge s'en charge).
	if mediaStore != nil {
		mediaAssetsSvc.SetStorageDeleter(mediaStore)
	}

	// Feature flags serveur : une instance partagée (cache TTL 30 s) pour
	// l'endpoint public, le journal d'audit admin et les gates de services.
	flagsSvc := flags.NewService(pool)

	// Garde d'autorisation (internal/authz) : le resolver lit en base les
	// preuves que le JWT ne porte pas (droit sur le média visé, statut du
	// compte, téléphone vérifié). Le mode est piloté par le flag
	// `authz-enforce` — par défaut en OBSERVATION : les refus sont journalisés
	// mais la requête passe, le temps de calibrer avant d'imposer le refus.
	// Basculer le flag dans la console admin suffit à activer l'enforcement,
	// sans redéploiement.
	authmw.SetAuthzResolver(authmw.NewDBInputsResolver(pool))
	authmw.SetAuthzModeResolver(func(ctx context.Context) bool {
		return flagsSvc.IsOn(ctx, flags.AuthzEnforce)
	})

	// Score de confiance temps réel (0..100), garde anti-spam et modération
	// unifiée partagés par tous les modules d'écriture.
	trustSvc := trust.NewService(pool, rc)
	modSvc := moderation.NewService(pool, asynqClient)
	secGuard := secguard.New(pool, rc).SetModeration(modSvc)

	r := chi.NewRouter()
	// Pas de `middleware.RealIP` (déprécié) : il réécrit `r.RemoteAddr` depuis
	// X-Forwarded-For / X-Real-IP / True-Client-IP, tous fournis par le client.
	// L'IP est résolue à la demande par `middleware.ClientIP` (sauts de confiance
	// via TRUSTED_PROXY_HOPS) : une seule source, jamais falsifiable par en-tête.
	r.Use(middleware.Recoverer)
	r.Use(authmw.Recovery)
	r.Use(authmw.RequestID)
	r.Use(httpMetricsMiddleware())
	r.Use(authmw.Logger)
	r.Use(authmw.SecurityHeaders)
	r.Use(authmw.CORS(corsAllowedOrigins(d.DevtoolsDevOnly)))
	r.Use(routeAwareMaxBodyBytes())
	// Rate-limiting global : 600 req/min par IP (GCRA Redis) + limites
	// dédiées sur les endpoints publics critiques (/search/semantic,
	// /v1/tracking/*, /v1/auth/registration-status, etc.) + PoW adaptatif.
	r.Use(authmw.RateLimit("global", rc, time.Minute, 600, false))
	r.Use(publicRouteRateLimit(rc))
	r.Use(requirePoWOnBurst(rc, powSecretFromDeps(d), 3, time.Minute))
	// Anti-robot sobre sur les formulaires publics + détection de scraping
	// (rafales anonymes, chemins suspects, agents inconnus). Les moteurs de
	// recherche légitimes et les requêtes authentifiées ne sont pas comptés.
	r.Use(scraping.PublicFormGuard)
	r.Use(scraping.New(pool, rc).Middleware)
	// Contrôle d'accès global de l'API (coupure générale + endpoints désactivés),
	// piloté par les superadmins — la console admin / l'IdP OAuth / les webhooks
	// entrants infra restent toujours joignables.
	r.Use(authmw.AccessControl(pool))

	r.Get("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	})
	r.Get("/health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	})
	r.Get("/livez", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"alive"}`))
	})
	r.Get("/readyz", readinessHandler(d.Ready, pool, rc))
	r.Get("/metrics", metricsHandler(d.InternalSecret))
	r.With(authmw.RateLimit("pow-challenge", rc, time.Minute, 30, false)).
		Get("/v1/security/challenge", challengeHandler(powSecretFromDeps(d)))

	// Feature flags : état serveur des flags (même table Postgres que la
	// console admin / @qoe/flags — une seule source de vérité, cache 30 s).
	// Signé HMAC si FLAGS_SIGNING_KEY est configuré (widgets tiers).
	flagsHandler := flags.NewHandler(flagsSvc)
	flagsHandler.WithSigningKey(d.FlagsSigningKey).RegisterPublic(r)

	// Recherche publique : articles (Meilisearch) + sémantique (pgvector/jina).
	// Sous OptionalAuth : le userID éventuel prouve la propriété d'une
	// publication (contenu premium complet), sinon retronqué.
	authForSearch := authmw.NewAuth(d.JWTSecret, d.SupabaseAuthURL, d.SupabaseJWTIssuers...)
	searchHandler := search.NewHandler(search.NewSemanticService(d.Pool))
	searchHandler.SetPool(d.Pool)
	r.With(authForSearch.OptionalAuth).Group(func(pub chi.Router) {
		searchHandler.RegisterPublic(pub)
	})

	// Contenu légal (CGU, confidentialité, cookies, CGV, DPA…) : la lecture est
	// publique (c'est la loi), l'édition est réservée au superadmin via
	// /v1/admin/legal/* (console admin).
	legalSvc := legal.NewService(pool)
	// 🧾 Signature Ed25519 des exports du registre de consentement. Sans clé
	// configurée, l'API refuse de produire une « preuve » non signée.
	legalSvc.SetExportSigningKey(d.LegalExportSigningKey)
	legalHandler := legal.NewHandler(legalSvc)
	legalHandler.RegisterPublic(r)

	// Amorçage du contenu juridique : une base sans documents (premier
	// déploiement, base de test) reçoit le contenu embarqué. Idempotent et
	// respectueux de l'éditeur : un contenu déjà publié n'est jamais touché.
	if pool != nil {
		if seeded, err := legalSvc.EnsureSeeded(context.Background()); err != nil {
			log.Printf("[legal] amorçage du contenu juridique: %v", err)
		} else if seeded.Created > 0 {
			log.Printf("[legal] %d document(s) juridique(s) installé(s)", seeded.Created)
		}
	}

	// Endpoints internes (émission d'événements → asynq + mail-events Stalwart), protégés par secret.
	eventsHandler := events.NewHandler(asynqClient, d.InternalSecret).SetPool(pool)
	eventsHandler.Register(r)

	// Webhooks Stripe (vérif signature + enqueue asynq).
	billingHandler := billing.NewHandler(asynqClient, d.StripeWebhookKey)
	// Encaissement : service de formules + client Stripe (clé absente → 503).
	stripeClient := billing.NewStripeClient(d.StripeSecretKey, "")
	billingSvc := billing.NewService(pool)
	billingHandler.SetBilling(
		billingSvc,
		stripeClient,
		d.StripePlusPriceID,
		d.BillingReturnBaseURL,
		d.BillingStudioBaseURL,
	)
	billingHandler.Register(r)

	// Auth JWT Supabase (instance partagée : Middleware obligatoire + OptionalAuth).
	auth := authmw.NewAuth(d.JWTSecret, d.SupabaseAuthURL, d.SupabaseJWTIssuers...)

	// Articles : lecture publique (auth optionnelle, paywall) hors groupe protégé.
	articlesSvc := articles.NewService(pool, rc, asynqClient)
	if d.EmailProvider != nil {
		articlesSvc.SetEmailSender(func(ctx context.Context, to, subject, html, unsubURL, fromName string) error {
			senderEmail := strings.TrimSpace(d.EmailFrom)
			if senderEmail == "" {
				senderEmail = "noreply@qoe.fi"
			}
			from := fmt.Sprintf("%s <%s>", fromName, senderEmail)
			return d.EmailProvider.Send(ctx, workers.EmailMessage{
				From:            from,
				To:              to,
				Subject:         subject,
				HTML:            html,
				ListUnsubscribe: unsubURL,
				IsBulk:          false,
				MessageType:     "newsletter.article_published",
			})
		})
	}
	// Vérification d'adresse e-mail obligatoire avant toute publication.
	emailVerifier := emailverify.New(d.SupabaseAuthURL, d.SupabaseServiceRoleKey)
	articlesHandler := articles.NewHandler(articlesSvc).SetSecurityGuard(secGuard).SetEmailVerifier(emailVerifier)
	r.With(auth.OptionalAuth).Group(func(pub chi.Router) {
		articlesHandler.RegisterPublic(pub)
	})

	// Imports d'abonnés : construit tôt car la confirmation publique (clic sur
	// le lien de reconfirmation) doit imputer les compteurs de vagues.
	importsSvc := imports.NewService(pool, asynqClient)

	// Newsletters : désabonnement one-click public (lien présent dans chaque
	// email — sans auth, RFC 8058). Les routes créateur sont dans le groupe protégé.
	newslettersSvc := newsletters.NewService(db.New(pool), asynqClient)
	// Un clic qui solde une demande de reconfirmation est imputé à la vague
	// (compteurs). Best-effort : n'invalide jamais la confirmation.
	newslettersSvc.SetReconfirmConfirmedHook(importsSvc.MarkReconfirmConfirmed)
	// Budgets anti-abus (fiche 06 P0) : plafonne les e-mails de confirmation
	// sur la troisième voie d'inscription (connectée). Nil en test.
	newslettersSvc.SetBudgetPool(pool)
	// Vérification des droits d'envoi PRO (broadcast direct).
	newslettersSvc.SetPool(pool)
	newslettersHandler := newsletters.NewHandler(newslettersSvc)
	// Anti-spam « brouillon/publier » : 10 déclenchements d'envoi par heure max
	// (le worker rate-limit ensuite le rythme des emails eux-mêmes).
	newslettersHandler.SetSendRateLimit(rc, time.Hour, 10)
	newslettersHandler.RegisterPublic(r)

	// Recours anti-abus (tranche 6, amorce) : l'utilisateur conteste les
	// mesures visant son compte, Y COMPRIS suspendu (l'auth n'exclut pas les
	// suspendus — contester reste possible). Routes enregistrées sur le
	// groupe protégé plus bas.
	appealsSvc := appeals.NewService(pool)
	appealsSvc.SetTrustService(trustSvc)
	appealsHandler := appeals.NewHandler(appealsSvc)
	// EPUBs personnels (fiche Plus P1) : bibliothèque strictement
	// personnelle (upload, liste, lecture, couverture, progression).
	ebooksHandler := ebooks.NewHandler(ebooks.NewService(pool))
	// IA de lecture (fiche Plus P1) : résumé + explication, provider
	// pluggable (nil = 503 explicite), quotas mensuels. Routes sur le
	aiSvc := aimod.NewService(pool, nil)
	aiSvc.SetFlags(flagsSvc)
	aiHandler := aimod.NewHandler(aiSvc)
	// Support général (tranche 6) : dossiers hors recours (compte, contenu,
	// API, import, livraison, signalement, autre). Mêmes garanties que les
	// recours : accessible restreint, ouverture sans effet, un dossier
	// ouvert par motif.
	supportHandler := support.NewHandler(support.NewService(pool))
	// Formulaire public (vitrine) : 5 dépôts/heure max (Redis), puis budget
	// 3/jour/adresse (atomique). Première barrière volatile, seconde durable.
	supportHandler.SetPublicRateLimit(rc, time.Hour, 5)
	supportHandler.RegisterPublic(r)

	// Feed & Posts : lecture publique (auth optionnelle : threads, trending, posts, profil, engagement).
	feedHandler := feed.NewHandler(feed.NewService(pool, rc))
	postsSvc := posts.NewService(pool, rc, asynqClient)
	postsSvc.SetModeration(modSvc)
	postsHandler := posts.NewHandler(postsSvc).
		SetSecurityGuard(secGuard).
		SetEmailVerifier(emailVerifier).
		// Images des pensées : uniquement CDN/stockage de la plateforme (donc
		// passées par /api/upload : modération + ré-encodage).
		SetMediaPolicy(antispam.NewMediaPolicy(d.MediaCDNBaseURL, d.SupabaseURL))
	r.With(auth.OptionalAuth).Group(func(pub chi.Router) {
		feedHandler.RegisterPublic(pub)
		postsHandler.RegisterPublic(pub)
	})

	// Highlights : surlignages publics d'un article (auth optionnelle).
	highlightsHandler := highlights.NewHandler(highlights.NewService(pool)).WithSecGuard(secGuard)
	r.With(auth.OptionalAuth).Group(func(pub chi.Router) {
		highlightsHandler.RegisterPublic(pub)
	})

	// Publications tenant (identité par sous-domaine/domaine) : lecture
	// publique (auth optionnelle pour les entitlements/interactions du lecteur).
	publicationsHandler := publishers.NewHandler(publishers.NewService(pool))
	r.With(auth.OptionalAuth).Group(func(pub chi.Router) {
		publicationsHandler.RegisterPublic(pub)
	})

	// Home widgets publics (systemConfig, trends, promos, onboarding, créateurs
	// suggérés, trends sémantiques) — Go-only. Auth optionnelle : suggested-creators
	// utilise le userID pour la similarité vectorielle.
	// POST /subscribe : endpoint PUBLIC d'écriture du growth loop → rate-limit
	// dédié anti-bots (10/min/IP, miroir tenant-check) + émission de
	// subscriber.created (webhooks créateur) à chaque NOUVELLE inscription.
	homeSvc := home.NewService(pool)
	homeSvc.SetEventEmitter(asynqClient)
	homeHandler := home.NewHandler(homeSvc)
	homeHandler.SetSubscribeRateLimit(rc, time.Minute, 10)

	// Placements in-app & bannières contextuelles (moteur souverain 2027)
	placementsSvc := placements.NewService(pool)
	placementsHandler := placements.NewHandler(placementsSvc)

	// Découverte modulaire (/v1/discover) : étagères parallèles avec
	// dégradation gracieuse, déduplication et auth optionnelle.
	discoverSvc := discover.NewService(pool, homeSvc)
	discoverSvc.SetRedisCache(rc)
	discoverHandler := discover.NewHandler(discoverSvc)

	r.With(auth.OptionalAuth).Group(func(pub chi.Router) {
		homeHandler.RegisterPublic(pub)
		placementsHandler.RegisterPublic(pub)
		discoverHandler.RegisterPublic(pub)
	})

	// Settings créateur : sous-domaine (public) + profil/onboarding/clés API (protégé).
	settingsSvc := settings.NewService(pool)
	settingsSvc.SetTrustService(trustSvc)
	settingsSvc.SetAsynqClient(asynqClient)
	// Envoi d'email de test du panneau email : même fournisseur que les
	// workers (SMTP/Resend). Nil → 503 explicite côté endpoint.
	settingsSvc.SetEmailTestSender(d.EmailProvider, d.EmailFrom)
	settingsHandler := settings.NewHandler(settingsSvc)
	r.With(authmw.RateLimit("tenant-check", rc, time.Minute, 30, false)).Group(func(publicSettings chi.Router) {
		settingsHandler.RegisterPublic(publicSettings)
	})

	// Mesure d'intérêt et promesse « prévenez-moi » : le retrait public est
	// monté ici (hors auth), la lecture/écriture authentifiée reste dans le
	// groupe protégé. Le même service porte les deux chemins.
	featuresSvc := features.NewService(pool)
	featuresSvc.SetUnsubscribeSecret(d.JWTSecret)
	featuresHandler := features.NewHandler(featuresSvc)
	featuresHandler.RegisterPublic(r)

	// Users : recherche publique (autocomplétion mentions @) + profil lecteur
	// (/v1/me*) protégé. RegisterPublic est monté DIRECTEMENT sur le routeur
	// racine pour battre le wildcard public du module creator
	// (/v1/users/{username}) qui masquerait /v1/users/search sinon.
	// Une seule instance du service users : c'est elle qui crée la ligne User
	// au premier JWT (SyncUserFromAuth) et qui doit donc porter le dépositaire
	// des preuves de consentement recueillies au formulaire d'inscription.
	usersSvc := users.NewServiceWithGoTrue(pool, d.SupabaseAuthURL, d.SupabaseServiceRoleKey)
	usersSvc.SetSignupConsentRecorder(legalSvc)
	usersSvc.SetTrustService(trustSvc)
	usersSvc.SetAsynqClient(asynqClient)
	// Parcours connecté fiche 01 : l'abonnement sans ressaisie lit l'adresse
	// vérifiée du compte via ce service (pas d'adresse déclarée crue).
	newslettersSvc.SetEmailVerifier(usersSvc)
	usersHandler := users.NewHandler(usersSvc)
	r.With(auth.OptionalAuth, authmw.RateLimit("username-search", rc, time.Minute, 60, false)).Group(func(publicUsers chi.Router) {
		usersHandler.RegisterPublic(publicUsers)
	})

	// Profils créateurs / publications publics (/v1/users/{username}, /followers, /following)
	creatorHandler := creator.NewHandler(pool, umami.NewClient(d.UmamiAPIURL, d.UmamiAPIKey, d.UmamiUser, d.UmamiPass), d.DefaultUmamiSite).
		SetSecurityGuard(secGuard)
	creatorHandler.SetAsynqClient(asynqClient)
	creatorHandler.SetPublicSubscribeRateLimit(rc, time.Minute, 10)
	r.With(auth.OptionalAuth).Group(func(pub chi.Router) {
		creatorHandler.RegisterPublic(pub)
	})

	// Fournisseur d'identité OAuth 2.1 / OIDC (qoe.fi) : discovery, JWKS,
	// token, introspection, révocation et userinfo sont publics ; le token
	// endpoint reçoit un rate-limit dédié (anti-brute-force) en plus du global.
	// Fallback de test : si aucun service n'est injecté (ex. smoke test), on
	// monte un service éphémère pour que les routes restent enregistrables.
	oauthService := d.OAuth
	if oauthService == nil {
		oauthService = oauth.NewService(pool, "", "", "")
	}
	oauthHandler := oauth.NewHandler(oauthService)
	oauthHandler.RegisterPublic(r)
	r.With(authmw.RateLimit("oauth-token", rc, time.Minute, 30, false)).Post("/v1/oauth/token", oauthHandler.Token())

	// Tracking de lecture : service partagé entre le groupe anonyme (lectures/
	// impressions captées même sans session) et le groupe protégé (historique).
	// Redis sert à invalider le cache Discover utilisateur après un « Voir moins ».
	trackingSvc := tracking.NewService(pool).SetRedisCache(rc)
	trackingHandler := tracking.NewHandler(trackingSvc).SetAnalyticsAnonSecret(d.AnalyticsAnonSecret)

	// Toute l'API créateur exige un Bearer token valide (JWT OU clé API qoe_live_).
	r.Group(func(protected chi.Router) {
		// 600 req/min par utilisateur (usage créateur légitime, généreux).
		protected.Use(authmw.RateLimit("protected", rc, time.Minute, 600, true))
		protected.Use(auth.CombinedAuth(db.New(pool)))
		// Quota PAR CLÉ API en plus du limiteur par user/IP (après CombinedAuth :
		// l'id de clé est dans le contexte). Les requêtes JWT ne comptent pas ici.
		protected.Use(authmw.RateLimitAPIKey("apikey", rc, time.Minute, d.APIKeyRateLimit))
		// Limiteurs dédiés par route sensible (MFA TOTP 5/5m, IA 10/m, webhooks
		// 10/m) et idempotence globale via Idempotency-Key (posts, DMs, articles…).
		protected.Use(protectedRouteRateLimit(rc))
		protected.Use(authmw.Idempotency(rc, 24*time.Hour))

		postsHandler.RegisterProtected(protected)

		// Écritures CMS (articles, catégories créateur, webhooks).
		protected.Group(func(apiWrite chi.Router) {
			articlesHandler.RegisterProtected(apiWrite, authmw.RequireAPIScope)

			creatorHandler := creator.NewHandler(pool, umami.NewClient(d.UmamiAPIURL, d.UmamiAPIKey, d.UmamiUser, d.UmamiPass), d.DefaultUmamiSite).
				SetSecurityGuard(secGuard).
				SetEmailVerifier(emailVerifier)
			creatorHandler.WithMediaUpload(mediaStore, mediaAssetsSvc).WithMediaCDNBase(d.MediaCDNBaseURL)
			creatorHandler.WithBilling(billingSvc, stripeClient)
			creatorHandler.RegisterProtected(apiWrite, authmw.RequireAPIScope)

			webhooksHandler := webhooks.NewHandler(webhooks.NewService(pool))
			webhooksHandler.RegisterProtected(apiWrite, authmw.RequireAPIScope)
		})

		notifHandler := notifications.NewHandler(notifications.NewService(pool))
		notifHandler.Register(protected)

		highlightsHandler.RegisterProtected(protected)

		analyticsHandler := analytics.NewHandler(analytics.NewService(pool, d.UmamiDatabaseURL))
		analyticsHandler.Register(protected)

		// Mesure d'intérêt des fonctionnalités à venir / Pro (interstitiel
		// @qoe/ui) : attribuée au créateur et à sa publication active, donc
		// lisible côté créateur comme côté média. Limiteur dédié (30/min) :
		// une annonce ne se consulte pas 600 fois par minute, et une écriture
		// de signal ne doit pas pouvoir marteler la base.
		protected.With(authmw.RateLimit("feature-signals", rc, time.Minute, 30, true)).Group(
			func(featureRoutes chi.Router) {
				featuresHandler.RegisterProtected(featureRoutes)
			},
		)

		settingsHandler.RegisterProtected(protected)

		// Agenda éditorial : préférences serveur, idées/échéances et lecture
		// agrégée des articles, pensées et entrées datées.
		agendaHandler := agenda.NewHandler(agenda.NewService(pool))
		agendaHandler.RegisterProtected(protected)

		workspacesHandler := workspaces.NewHandler(workspaces.NewService(pool))
		workspacesHandler.Register(protected)

		mediaSvc := media.NewService(pool)
		mediaSvc.SetAsynqClient(asynqClient)
		mediaHandler := media.NewHandler(mediaSvc)
		mediaHandler.Register(protected)

		importsHandler := imports.NewHandler(importsSvc)
		importsHandler.Register(protected)

		// Même instance que le chemin d'upload créateur : la médiathèque HTTP
		// applique donc le quota/le throttle configurés (une instance neuve
		// repartait sur les défauts en ignorant MEDIA_QUOTA_BYTES).
		mediaAssetsHandler := mediaassets.NewHandler(mediaAssetsSvc).SetSecurityGuard(secGuard)
		mediaAssetsHandler.Register(protected)

		collaborationsHandler := collaborations.NewHandler(collaborations.NewService(pool))
		collaborationsHandler.Register(protected)

		adminSvc := admin.NewService(pool)
		adminSvc.SetFlags(flagsSvc)
		adminSvc.SetTrustService(trustSvc)
		adminSvc.SetFeatureUnsubscribeSecret(d.JWTSecret)
		adminSvc.SetBillingStatus(strings.TrimSpace(d.StripeSecretKey) != "", strings.TrimSpace(d.StripePlusPriceID) != "")
		adminSvc.SetStripeClient(stripeClient)
		// Tranches des campagnes staff : sans client, StartCampaign laisse la
		// campagne en `sending` sans avancer (reprise manuelle).
		adminSvc.SetAsynqClient(asynqClient)
		adminHandler := admin.NewHandler(adminSvc)
		// Revue staff des imports d'abonnés : même service que le dépôt, exposé
		// derrière le garde superadmin de la console.
		adminHandler.SetSubscriberImports(importsSvc)
		// Révocation staff des sessions (compromission, récupération) :
		// journalisée côté admin, exécutée côté comptes.
		adminHandler.SetUsersService(usersSvc)

		// Console d'administration unifiée (internal/adminauthz) : un seul
		// service de capacités et un seul registre route → capacité pour tous
		// les modules qui publient sous /v1/admin/* (admin, légal, placements).
		// Chaque route déclare la capacité qu'elle exige et le garde refuse par
		// défaut. Le mode suit le flag `authz-enforce` — en OBSERVATION par
		// défaut, comme le noyau N0–N3 : on câble, on mesure, puis on bascule
		// sans redéploiement. La garde superadmin des services (checkSuperadmin)
		// reste en défense en profondeur, donc l'observation ne peut jamais
		// élargir un accès réel.
		adminAuthzSvc := adminauthz.NewService(pool)
		adminAuthzSvc.SetModeResolver(func(ctx context.Context) bool {
			return flagsSvc.IsOn(ctx, flags.AuthzEnforce)
		})
		// Le quorum N3 (double validation des actes lourds) lit les capacités à
		// la MÊME source que le garde : qui peut commettre l'acte peut le
		// valider, personne d'autre.
		adminSvc.SetAccessLookup(adminAuthzSvc)
		// Journal des décisions du garde (plan console, Phase 4) : chaque passage
		// (accord, refus appliqué, refus seulement observé) laisse une trace
		// interrogeable. Écriture asynchrone à tampon borné — une base lente ne
		// ralentit jamais une requête, et une perte éventuelle est COMPTÉE.
		adminDecisions := adminauthz.NewRecorder(pool)
		defer adminDecisions.Close()
		// Les compteurs de l'enregistreur sont publiés par /admin/health : une
		// perte de trace doit se voir, pas se deviner.
		adminHandler.SetDecisionStats(adminDecisions)
		adminConsole := adminauthz.NewConsole(protected, adminAuthzSvc, d.AdminRegistry,
			adminauthz.WithObserver(adminDecisions.Observe))

		adminHandler.SetConsole(adminConsole)
		adminHandler.Register(protected)

		// Édition du contenu légal (revérifié dans le service, en plus du garde).
		// Le registre des validations est celui de la console : publier une version
		// juridique est l'acte N3 du corpus — preuve forte récente ET approbation
		// d'une seconde personne autorisée, sur CETTE version.
		legalHandler.SetApprovals(adminSvc)
		legalHandler.SetConsole(adminConsole)
		legalHandler.RegisterAdmin(protected)

		// Gestion des placements et bannières in-app (superadmin).
		placementsHandler.SetConsole(adminConsole)
		placementsHandler.RegisterAdmin(protected)

		newslettersHandler.Register(protected)

		// Encaissement : Checkout, portail abonné, création de formules.
		billingHandler.RegisterProtected(protected)

		// Portabilité : archive ZIP de la publication (articles + abonnés).
		exportsHandler := exportsmod.NewHandler(exportsmod.NewService(pool))
		exportsHandler.RegisterProtected(protected)

		// Livres : compilation d'articles en EPUB (lecture seule, sans persistance).
		booksHandler := booksmod.NewHandler(booksmod.NewService(pool))
		booksHandler.RegisterProtected(protected)

		// Routes reader (/v1/me*, feed protégé, lecture) : auto-réparation
		// centralisée de la ligne User absente (login de démo / reseed /
		// backup restauré → 404 « Utilisateur introuvable »). Un 404 sur ces
		// endpoints recrée la ligne depuis les claims JWT puis rejoue une fois.
		protected.With(authmw.AutoRepairReaderUser(func(ctx context.Context, userID string, claims map[string]any) (bool, error) {
			created, _, err := usersSvc.SyncUserFromAuth(ctx, userID, claims)
			return created, err
		})).Group(func(reader chi.Router) {
			feedHandler.RegisterProtected(reader)
			appealsHandler.RegisterProtected(reader)
			ebooksHandler.RegisterProtected(reader)
			supportHandler.RegisterProtected(reader)
			aiHandler.RegisterProtected(reader)
			usersHandler.Register(reader)
			trackingHandler.RegisterReader(reader)

			// Consentement légal du lecteur (acceptation versionnée + état).
			legalHandler.RegisterProtected(reader)

			// Messagerie directe : conversations + messages (reader).
			conversationsHandler := conversations.NewHandler(conversations.NewService(pool)).SetSecurityGuard(secGuard)
			conversationsHandler.Register(reader)
		})

		oauthHandler.RegisterProtected(protected)
	})

	// Panneau de dev (devtools) : JWT/API superadmin, OU — en mode dev only —
	// le secret partagé x-qoe-internal-secret pour un usage sans session ni
	// enregistrement superadmin (outillage DB local). En production, DevOnlyAuth
	// se comporte exactement comme CombinedAuth (superadmin JWT uniquement).
	devtoolsHandler := devtools.NewHandler(devtools.NewService(pool, devtools.Options{DevOnly: d.DevtoolsDevOnly}))
	r.With(devtools.DevOnlyAuth(auth.CombinedAuth(db.New(pool)), d.InternalSecret, d.DevtoolsDevOnly)).Group(func(dv chi.Router) {
		// 600 req/min - même limite que le groupe protégé.
		dv.Use(authmw.RateLimit("protected", rc, time.Minute, 600, true))
		devtoolsHandler.Register(dv)
	})

	// Tracking de lecture (reading-session, feed-impression, show-less) :
	// AUTH OPTIONNELLE — le service enregistre les lectures/impressions des
	// visiteurs anonymes (userID vide, completionRate quand même mis à jour),
	// comme le faisait l'ancien chemin Prisma. show-less reste refusé si non
	// authentifié (401 côté handler).
	r.With(auth.OptionalAuth).Group(func(pub chi.Router) {
		trackingHandler.RegisterProtected(pub)
	})

	// API créateur par clé API (qoe_live_…) : analytics/stats (proxy Umami)
	// + surlignages publics des articles du créateur.
	r.Group(func(apiKey chi.Router) {
		apiKey.Use(authmw.APIKeyAuth(db.New(pool)))
		// Quota dédié PAR CLÉ API (le limiteur global par IP reste en plus).
		apiKey.Use(authmw.RateLimitAPIKey("apikey", rc, time.Minute, d.APIKeyRateLimit))
		// Même idempotence que le groupe protégé : un POST/PATCH par clé porteur
		// d'un Idempotency-Key est rejoué, jamais dupliqué.
		apiKey.Use(authmw.Idempotency(rc, 24*time.Hour))
		creatorHandler := creator.NewHandler(pool, umami.NewClient(d.UmamiAPIURL, d.UmamiAPIKey, d.UmamiUser, d.UmamiPass), d.DefaultUmamiSite).
			SetSecurityGuard(secGuard)
		creatorHandler.WithMediaUpload(mediaStore, mediaAssetsSvc).WithMediaCDNBase(d.MediaCDNBaseURL)
		creatorHandler.WithBilling(billingSvc, stripeClient)
		creatorHandler.SetAsynqClient(asynqClient)
		creatorHandler.SetPublicSubscribeRateLimit(rc, time.Minute, 10)
		creatorHandler.RegisterAPIKey(apiKey)
	})

	// Profils publics (résolution publication par slug/subdomain). Auth
	// optionnelle : si le viewer est connecté, on renseigne `isFollowing`.
	creatorPublic := creator.NewHandler(pool, umami.NewClient(d.UmamiAPIURL, d.UmamiAPIKey, d.UmamiUser, d.UmamiPass), d.DefaultUmamiSite)
	creatorPublic.SetAsynqClient(asynqClient)
	creatorPublic.SetPublicSubscribeRateLimit(rc, time.Minute, 10)
	r.With(auth.OptionalAuth).Group(func(pub chi.Router) {
		creatorPublic.RegisterPublic(pub)
	})

	return r
}
