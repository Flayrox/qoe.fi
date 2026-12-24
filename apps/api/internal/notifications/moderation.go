package notifications

import (
	"context"
	"fmt"
	"strings"
	"time"
)

// Types de message de modération (metadata.kind des notifications SYSTEM_ALERT).
const (
	ModerationKindReportReceived = "MODERATION_REPORT_RECEIVED"
	ModerationKindReportResolved = "MODERATION_REPORT_RESOLVED"
	ModerationKindSanction       = "MODERATION_SANCTION"
	ModerationKindAppealOpened   = "MODERATION_APPEAL_OPENED"
	ModerationKindAppealDecided  = "MODERATION_APPEAL_DECIDED"
)

// ModerationNotice décrit un avis de modération à envoyer (in-app + e-mail).
type ModerationNotice struct {
	Kind        string
	RecipientID string
	Title       string
	Message     string
	// URL est un chemin interne (ex. /appeals).
	URL   string
	DueAt *time.Time
}

// NotifyModeration envoie un avis SYSTEM_ALERT dans la boîte in-app et met en
// file un e-mail (NotificationDelivery, canal EMAIL) si le compte a une adresse.
// Best-effort : une panne de notification ne doit pas annuler la décision de
// modération déjà persistée.
func NotifyModeration(ctx context.Context, db DB, n ModerationNotice) error {
	if db == nil || strings.TrimSpace(n.RecipientID) == "" {
		return nil
	}
	meta := map[string]any{
		"kind":    n.Kind,
		"title":   n.Title,
		"message": n.Message,
		"url":     n.URL,
	}
	if n.DueAt != nil {
		meta["dueAt"] = n.DueAt.UTC().Format(time.RFC3339)
	}
	notifID, err := DispatchWithID(ctx, db, DispatchInput{
		RecipientID:       n.RecipientID,
		Type:              "SYSTEM_ALERT",
		BypassPreferences: true,
		Metadata:          meta,
	})
	if err != nil {
		return err
	}
	if notifID == "" {
		return nil
	}
	var email string
	if err := db.QueryRow(ctx, `SELECT COALESCE(email, '') FROM "User" WHERE id = $1::uuid`, n.RecipientID).Scan(&email); err != nil {
		return nil
	}
	email = strings.TrimSpace(email)
	if email == "" {
		return nil
	}
	_, err = db.Exec(ctx, `
		INSERT INTO "NotificationDelivery" ("id", "notificationId", channel, status, recipient, attempts, "dedupeKey", "createdAt", "updatedAt")
		VALUES (gen_random_uuid()::text, $1, 'EMAIL', 'QUEUED', $2, 0, $3, now(), now())
		ON CONFLICT ("dedupeKey") DO NOTHING
	`, notifID, email, fmt.Sprintf("moderation:%s", notifID))
	return err
}
