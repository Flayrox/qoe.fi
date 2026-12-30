package comms

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// SoftBounceThreshold est le nombre de rebonds mous tolérés avant de
	// supprimer l'adresse (protection de la réputation : une boîte qui
	// diffère ou rejette temporairement en boucle ne doit plus être relancée).
	SoftBounceThreshold = 5
	// SoftBounceWindow : fenêtre d'observation des rebonds mous, remise à zéro
	// par toute livraison réussie.
	SoftBounceWindow = 14 * 24 * time.Hour
)

// DeliverabilityEvent est un événement de délivrabilité remonté par un
// fournisseur (webhook Resend) ou un relais SMTP (webhook Stalwart).
type DeliverabilityEvent struct {
	Email           string
	EventType       string // soft_bounce | delivered | hard_bounce | complaint
	Provider        string
	ProviderEventID string
	Diagnostic      string
	PublisherID     string
	OccurredAt      time.Time
}

// NormalizeDeliverabilityEventType normalise et valide le type d'événement.
func NormalizeDeliverabilityEventType(raw string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "soft_bounce":
		return "soft_bounce", true
	case "delivered":
		return "delivered", true
	case "hard_bounce":
		return "hard_bounce", true
	case "complaint":
		return "complaint", true
	default:
		return "", false
	}
}

// RecordDeliverabilityEvent journalise l'événement puis met à jour la liste
// d'opposition :
//   - hard_bounce et complaint → suppression globale immédiate ;
//   - delivered → rien (la livraison remet implicitement le compteur de
//     rebonds mous à zéro) ;
//   - soft_bounce → suppression globale au 5e rebond mou sur 14 jours depuis
//     la dernière livraison.
//
// Retourne true si l'adresse est désormais supprimée. Un événement rejoué
// avec le même ProviderEventID est ignoré sans erreur (déduplication).
func RecordDeliverabilityEvent(ctx context.Context, pool *pgxpool.Pool, ev DeliverabilityEvent) (bool, error) {
	if pool == nil {
		return false, errors.New("comms: pool requis")
	}
	email := normalizeRecipientEmail(ev.Email)
	if email == "" || !strings.Contains(email, "@") {
		return false, errors.New("comms: email destinataire invalide")
	}
	eventType, ok := NormalizeDeliverabilityEventType(ev.EventType)
	if !ok {
		return false, errors.New("comms: type d'événement de délivrabilité invalide")
	}
	provider := strings.ToLower(strings.TrimSpace(ev.Provider))
	if provider == "" {
		provider = "system"
	}
	occurredAt := ev.OccurredAt
	if occurredAt.IsZero() {
		occurredAt = time.Now().UTC()
	}
	diagnostic := strings.TrimSpace(ev.Diagnostic)
	if runes := []rune(diagnostic); len(runes) > 500 {
		diagnostic = string(runes[:500])
	}
	providerEventID := strings.TrimSpace(ev.ProviderEventID)

	id := "dle_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err := pool.Exec(ctx, `
		INSERT INTO "EmailDeliverabilityEvent"
			(id, email, "eventType", provider, "providerEventId", diagnostic, "occurredAt", "publisherId")
		VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8, ''))
		ON CONFLICT DO NOTHING
	`, id, email, eventType, provider, providerEventID, diagnostic, occurredAt, strings.TrimSpace(ev.PublisherID)); err != nil {
		return false, err
	}

	switch eventType {
	case "hard_bounce":
		if err := RecordSuppression(ctx, pool, email, "global", nil, "hard_bounce", provider); err != nil {
			return false, err
		}
		return true, nil
	case "complaint":
		if err := RecordSuppression(ctx, pool, email, "global", nil, "complaint", provider); err != nil {
			return false, err
		}
		return true, nil
	case "delivered":
		return false, nil
	}

	cutoff := time.Now().UTC().Add(-SoftBounceWindow)
	var count int
	if err := pool.QueryRow(ctx, `
		WITH last_delivered AS (
			SELECT MAX("occurredAt") AS at
			FROM "EmailDeliverabilityEvent"
			WHERE LOWER(email) = $1 AND "eventType" = 'delivered'
		)
		SELECT COUNT(*)::int
		FROM "EmailDeliverabilityEvent" e, last_delivered l
		WHERE LOWER(e.email) = $1
		  AND e."eventType" = 'soft_bounce'
		  AND e."occurredAt" >= $2
		  AND (l.at IS NULL OR e."occurredAt" > l.at)
	`, email, cutoff).Scan(&count); err != nil {
		return false, err
	}
	if count < SoftBounceThreshold {
		return false, nil
	}
	if err := RecordSuppression(ctx, pool, email, "global", nil, "soft_bounce", provider); err != nil {
		return false, err
	}
	return true, nil
}
