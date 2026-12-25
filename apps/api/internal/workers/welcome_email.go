package workers

// =====================================================================
// 👋 welcome_email.go — email de bienvenue après confirmation
// =====================================================================
// Enfilé par Service.ConfirmSubscriber (modules/newsletters) au moment où
// le lecteur clique sur le lien de confirmation du double opt-in — c'est
// le VRAI moment « abonné actif », le seul honnête pour un bienvenue.
//
// Le créateur garde la maîtrise : corps personnalisé (WelcomeBodyFR/EN
// dans emailSettings), sujet, preheader, expéditeur, reply-to, couleurs,
// et peut tout simplement couper l'email (welcomeEnabled=false).
// Idempotent par nature : le déclencheur n'enfile la tâche qu'après une
// confirmation effective (UPDATE ... RETURNING).
//
// Le lien de désabonnement signé (RFC 8058) est inclus dans la coquille et
// dans l'en-tête List-Unsubscribe dès ce premier message : un lecteur qui
// change d'avis peut se retirer en un clic sans chercher un email précédent.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/hibiken/asynq"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/qoefi/api/internal/comms"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/queue"
	"github.com/qoefi/api/internal/subscriptions"
)

// WelcomeEmailWorker envoie les emails de bienvenue (TaskSubscriberWelcome).
type WelcomeEmailWorker struct {
	subscriberMailer
}

// NewWelcomeEmailWorker construit le worker. Inactif tant que
// SetEmailProvider n'a pas été appelé (les tâches sont alors ignorées).
func NewWelcomeEmailWorker(pool *pgxpool.Pool) *WelcomeEmailWorker {
	return &WelcomeEmailWorker{subscriberMailer{pool: pool}}
}

// HandleSubscriberWelcome traite TaskSubscriberWelcome.
func (w *WelcomeEmailWorker) HandleSubscriberWelcome(ctx context.Context, t *asynq.Task) error {
	var p queue.SubscriberWelcomePayload
	if err := json.Unmarshal(t.Payload(), &p); err != nil {
		return err
	}
	if p.Email == "" || p.PublisherID == "" {
		log.Printf("[welcome] payload incomplet : %v", p)
		return nil
	}
	if w.provider == nil {
		log.Printf("[welcome] aucun fournisseur email configuré (EMAIL_PROVIDER), email %s ignoré", p.Email)
		return nil
	}
	// Arrêt d'urgence global (workers-email-kill) : la tâche est consommée
	// sans envoi. L'abonnement reste confirmé ; seule la bienvenue est
	// perdue — acceptable pour un message non critique, et journalisé.
	if comms.EmailKillEngaged(ctx, w.pool) {
		log.Printf("[welcome] arrêt d'urgence actif, email %s non envoyé", p.Email)
		return nil
	}

	q := db.New(w.pool)
	info, err := q.GetSubscriberEmailContext(ctx, db.GetSubscriberEmailContextParams{
		Email:       p.Email,
		PublisherId: p.PublisherID,
	})
	if err != nil {
		// Abonné absent (nettoyage) → rien à faire, pas d'erreur asynq. Toute
		// autre erreur (panne de base) doit être rejouée, sinon la bienvenue
		// est perdue en silence.
		if errors.Is(err, pgx.ErrNoRows) {
			log.Printf("[welcome] %s / %s : abonné absent", p.Email, p.PublisherID)
			return nil
		}
		return fmt.Errorf("welcome %s / %s: contexte abonné: %w", p.Email, p.PublisherID, err)
	}
	// Garde : un abonné qui aurait été dé-confirmé entre-temps ne reçoit
	// pas de bienvenue (aucun envoi hors abonné actif).
	if !info.ConfirmedAt.Valid {
		log.Printf("[welcome] %s / %s : abonné non confirmé, bienvenue ignoré", p.Email, p.PublisherID)
		return nil
	}

	locale := NormalizeEmailLocale(info.Locale)
	// Freemium (décision produit) : les overrides pro sans droit effectif
	// sont ignorés ici (seconde barrière — la première est à la sauvegarde).
	// Droit lu des octrois (source unique), jamais du JSON (forgeable).
	// Freemium : droit lu des octrois (source unique), jamais du JSON.
	prefs := ApplyTier(ParseEmailPrefs(info.EmailSettings),
		subscriptions.HasPro(ctx, w.pool, p.PublisherID, time.Now()))
	if prefs.WelcomeEnabled != nil && !*prefs.WelcomeEnabled {
		log.Printf("[welcome] bienvenue désactivé par le créateur pour %s", p.PublisherID)
		return nil
	}

	pubURL := publicationPublicURL(info.Subdomain, info.CustomDomain)

	msg := BuildSubscriberEmail(&w.subscriberMailer, SubscriberEmailSpec{
		Template: EmailTemplateWelcome,
		Locale:   locale,
		Email:    p.Email,
		PubID:    p.PublisherID,
		PubName:  info.PublisherName,
		PubURL:   pubURL,
		Accent:   PubAccentColor(info.AccentColor),
		LogoURL:  PubLogoURL(info.LogoUrl),
	}, prefs)

	if err := w.provider.Send(ctx, msg); err != nil {
		return err
	}
	log.Printf("[welcome] email de bienvenue envoyé à %s (%s) [%s]", p.Email, p.PublisherID, locale)
	return nil
}
