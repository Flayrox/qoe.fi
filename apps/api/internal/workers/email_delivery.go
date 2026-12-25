package workers

// =====================================================================
// 📮 Draining de la boîte d'envoi email (NotificationDelivery, channel EMAIL)
// =====================================================================
// Contrat : quand NOTIFICATION_DELIVERY_ENABLED=true, le worker récupère les
// lignes QUEUED (disponibles), les marque PROCESSING de façon atomique
// (FOR UPDATE SKIP LOCKED → plusieurs instances sans double envoi), appelle
// l'EmailProvider, puis SENT / FAILED (+ lastError exploitable).
//
// Le même EmailProvider (SMTP self-hosté ou Resend, cf. email_provider.go)
// est le bloc partagé avec le fanout newsletter : celui-ci crée ses propres
// lignes dans la même table avant de laisser ce drainer les expédier.

import (
	"context"
	"fmt"
	"html"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/deeplink"
	"github.com/qoefi/api/internal/notifications"
	"github.com/qoefi/api/internal/publicurl"
)

// RunEmailDeliveryLoop draine la boîte d'envoi au démarrage puis à intervalle
// régulier. Sans provider (EMAIL_PROVIDER non configuré) : désactivé.
func RunEmailDeliveryLoop(ctx context.Context, pool *pgxpool.Pool, provider EmailProvider, from string, interval time.Duration, batch int) {
	if provider == nil || pool == nil {
		log.Println("[email-delivery] désactivé (EMAIL_PROVIDER non configuré)")
		return
	}
	log.Printf("[email-delivery] fournisseur=%s (interval %s, lot %d)", provider.Name(), interval, batch)
	runOnce := func() {
		sent, failed, err := drainNotificationEmailOutboxOnce(ctx, pool, provider, from, batch)
		if err != nil {
			log.Printf("[email-delivery] %v", err)
			return
		}
		if sent > 0 || failed > 0 {
			log.Printf("[email-delivery] envoyés=%d échecs=%d", sent, failed)
		}
	}
	runOnce()
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			runOnce()
		}
	}
}

// drainNotificationEmailOutboxOnce traite jusqu'à `batch` livraisons QUEUED.
// La prise de ligne est atomique (QUEUED → PROCESSING) : plusieurs instances
// du worker peuvent tourner sans envoyer deux fois le même email.
func drainNotificationEmailOutboxOnce(ctx context.Context, pool *pgxpool.Pool, provider EmailProvider, from string, batch int) (sent, failed int, err error) {
	if provider == nil || pool == nil {
		return 0, 0, nil
	}
	if batch <= 0 {
		batch = 50
	}

	// 1) Réclamation atomique (QUEUED → PROCESSING, attempts+1).
	const claim = `
WITH candidates AS (
	SELECT id FROM "NotificationDelivery"
	WHERE channel = 'EMAIL' AND status = 'QUEUED' AND "availableAt" <= now()
	ORDER BY "createdAt" ASC, id ASC
	FOR UPDATE SKIP LOCKED
	LIMIT $1
)
UPDATE "NotificationDelivery" nd
SET status = 'PROCESSING',
    attempts = nd.attempts + 1,
    "updatedAt" = now()
FROM candidates c
WHERE nd.id = c.id
RETURNING nd.id, nd.recipient, nd."notificationId"`

	rows, err := pool.Query(ctx, claim, batch)
	if err != nil {
		return 0, 0, err
	}
	type claimed struct {
		id             string
		recipient      string
		notificationID string
	}
	var claimedRows []claimed
	for rows.Next() {
		var c claimed
		if err := rows.Scan(&c.id, &c.recipient, &c.notificationID); err != nil {
			continue
		}
		claimedRows = append(claimedRows, c)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, 0, err
	}

	for _, c := range claimedRows {
		// Interrupteur maître des e-mails de notification : coupé, la
		// livraison est classée SKIPPED sans contacter le fournisseur.
		if notificationEmailsDisabled(ctx, pool, c.recipient) {
			_ = markDelivery(ctx, pool, c.id, "SKIPPED", "", "notifications email désactivées")
			continue
		}
		msg, buildErr := buildNotificationEmail(ctx, pool, c.recipient, c.notificationID, from)
		if buildErr != nil {
			_ = markDelivery(ctx, pool, c.id, "FAILED", "", buildErr.Error())
			failed++
			continue
		}
		if err := provider.Send(ctx, msg); err != nil {
			_ = markDelivery(ctx, pool, c.id, "FAILED", provider.Name(), err.Error())
			failed++
			continue
		}
		if err := markDelivery(ctx, pool, c.id, "SENT", provider.Name(), ""); err != nil {
			log.Printf("[email-delivery] statut SENT non persisté (%s): %v", c.id, err)
		}
		sent++
	}
	return sent, failed, nil
}

// notificationEmailsDisabled vérifie l'interrupteur maître de préférences du
// destinataire. Sans compte associé à l'adresse, ou en cas d'erreur de lecture,
// l'e-mail part (best-effort).
func notificationEmailsDisabled(ctx context.Context, pool *pgxpool.Pool, recipient string) bool {
	if pool == nil {
		return false
	}
	var rawID string
	err := pool.QueryRow(ctx, `
		SELECT id::text FROM "User"
		WHERE LOWER(email) = LOWER(TRIM($1))
		LIMIT 1
	`, recipient).Scan(&rawID)
	if err != nil {
		return false
	}
	userID, err := uuid.Parse(rawID)
	if err != nil {
		return false
	}
	enabled, err := notifications.EmailNotificationsEnabled(ctx, pool, userID)
	if err != nil {
		return false
	}
	return !enabled
}

// notificationPreferencesURL pointe vers la page où le lecteur choisit ses
// e-mails de notification et peut tout couper.
func notificationPreferencesURL() string {
	return publicurl.Reader() + "/settings/notifications"
}

// renderNotificationEmailHTML assemble la coquille commune des e-mails de
// notification (corps déjà échappé par l'appelant) avec un lien préférences.
func renderNotificationEmailHTML(heading, body, ctaLabel, link, footer string) string {
	prefsURL := html.EscapeString(notificationPreferencesURL())
	return `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f6f7f9;font-family:-apple-system,Segoe UI,Roboto,sans-serif;">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px;color:#18181b;">
    <div style="background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;padding:28px;">
      <p style="margin:0 0 18px;font-size:15px;font-weight:700;color:#18181b;">qoe.fi</p>
      <h2 style="margin:0 0 12px;font-size:18px;line-height:1.35;">` + html.EscapeString(heading) + `</h2>
      <p style="margin:0 0 20px;color:#3f3f46;font-size:14px;line-height:1.6;">` + html.EscapeString(body) + `</p>
      <p style="margin:0 0 22px;"><a href="` + html.EscapeString(link) + `" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-size:13px;font-weight:500;padding:10px 24px;border-radius:9999px;">` + html.EscapeString(ctaLabel) + `</a></p>
      <p style="margin:0 0 12px;font-size:12px;line-height:1.5;color:#71717a;">` + html.EscapeString(footer) + `</p>
      <p style="margin:0;font-size:12px;line-height:1.5;">
        <a href="` + prefsURL + `" style="color:#52525b;text-decoration:underline;">Gérer mes préférences de notification</a>
        <span style="color:#a1a1aa;"> — vous pouvez choisir ce que vous recevez ou tout couper.</span>
      </p>
    </div>
    <p style="margin:16px 0 0;text-align:center;font-size:11px;line-height:1.5;color:#a1a1aa;">E-mail automatique envoyé par qoe.fi.</p>
  </div>
</body>
</html>`
}

// buildNotificationEmail construit un email à partir de la notification
// (type + nom de l'émetteur) : HTML et version texte, avec lien préférences.
func buildNotificationEmail(ctx context.Context, pool *pgxpool.Pool, recipient, notificationID, from string) (EmailMessage, error) {
	var (
		nType, senderName                                              string
		thoughtID, articleID, articleSlug                              string
		publisherID, publisherSlug, publicationType, mediaID, username string
		metaTitle, metaMessage, metaURL                                string
	)
	err := pool.QueryRow(ctx, `
		SELECT n.type::text,
		       COALESCE(u.name, u.username, 'Un membre'),
		       COALESCE(n."thoughtId"::text, ''),
		       COALESCE(n."articleId"::text, ''),
		       COALESCE(a.slug, ''),
		       COALESCE(n."publisherId"::text, ''),
		       COALESCE(p.slug, ''),
		       COALESCE(p.type::text, ''),
		       COALESCE(md.id::text, ''),
		       COALESCE(u.username, ''),
		       COALESCE(n.metadata->>'title', ''),
		       COALESCE(n.metadata->>'message', ''),
		       COALESCE(n.metadata->>'url', '')
		FROM "Notification" n
		LEFT JOIN "User" u ON u.id = n."senderId"
		LEFT JOIN "Article" a ON a.id = n."articleId"
		LEFT JOIN "Publisher" p ON p.id = n."publisherId"
		LEFT JOIN "Media" md ON md."publisherId" = n."publisherId"
		WHERE n.id = $1`, notificationID).Scan(
		&nType, &senderName, &thoughtID, &articleID, &articleSlug,
		&publisherID, &publisherSlug, &publicationType, &mediaID, &username,
		&metaTitle, &metaMessage, &metaURL,
	)
	if err != nil {
		return EmailMessage{}, err
	}

	if strings.TrimSpace(senderName) == "" {
		senderName = "Un membre"
	}
	link := deeplink.AbsoluteURL(deeplink.Notification(deeplink.Target{
		Type:           nType,
		ThoughtID:      thoughtID,
		ArticleID:      articleID,
		ArticleSlug:    articleSlug,
		PublisherID:    publisherID,
		PublisherSlug:  publisherSlug,
		PublisherType:  publicationType,
		MediaID:        mediaID,
		SenderUsername: username,
	}))
	return composeNotificationEmailMessage(nType, senderName, link, metaTitle, metaMessage, recipient, from, publisherID), nil
}

// composeNotificationEmailMessage rend un e-mail de notification à partir des
// champs résolus (pure, partagée avec l'outil de prévisualisation local).
func composeNotificationEmailMessage(nType, senderName, link, metaTitle, metaMessage, recipient, from, publisherID string) EmailMessage {
	subject := senderName + " " + notificationTypeLabel(nType) + " — qoe.fi"
	prefsURL := notificationPreferencesURL()
	// Avis de modération : titre, texte et lien propres portés par metadata.
	if nType == "SYSTEM_ALERT" && metaTitle != "" {
		subject = metaTitle + " — qoe.fi"
		body := metaMessage
		if strings.TrimSpace(body) == "" {
			body = "Vous avez un nouvel avis concernant votre compte."
		}
		footer := "Vous recevez cet e-mail car un avis de modération concerne votre compte qoe.fi. Les avis restent consultables dans l'application."
		content := renderNotificationEmailHTML(metaTitle, body, "Ouvrir qoe.fi", link, footer)
		text := fmt.Sprintf("%s\n\n%s\n\nOuvrir qoe.fi : %s\n\n%s\nGérer mes préférences de notification (ou tout couper) : %s\n\nE-mail automatique envoyé par qoe.fi.",
			metaTitle, body, link, footer, prefsURL)
		return EmailMessage{
			From:        from,
			To:          recipient,
			Subject:     subject,
			HTML:        content,
			Text:        text,
			MessageType: "service.transactional",
			PublisherID: publisherID,
		}
	}
	heading := senderName + " " + notificationTypeLabel(nType)
	body := "Vous avez une nouvelle notification sur qoe.fi."
	footer := "Vous recevez cet e-mail car les notifications par e-mail sont activées pour votre compte qoe.fi."
	content := renderNotificationEmailHTML(heading, body, "Voir la notification", link, footer)
	text := fmt.Sprintf("%s\n\n%s\n\nVoir la notification : %s\n\n%s\nGérer mes préférences de notification (ou tout couper) : %s\n\nE-mail automatique envoyé par qoe.fi.",
		heading, body, link, footer, prefsURL)
	msgType := "service.transactional"
	if nType == "SYSTEM_ALERT" {
		msgType = "webhook.disabled"
	}
	return EmailMessage{
		From:        from,
		To:          recipient,
		Subject:     subject,
		HTML:        content,
		Text:        text,
		MessageType: msgType,
		PublisherID: publisherID,
	}
}

// notificationTypeLabel traduit le type de notification en libellé court.
func notificationTypeLabel(t string) string {
	switch t {
	case "LIKE":
		return "a aimé votre publication"
	case "REPOST":
		return "a repartagé votre publication"
	case "REPLY":
		return "a répondu à votre publication"
	case "COMMENT":
		return "a commenté votre article"
	case "MENTION":
		return "vous a mentionné"
	case "FOLLOW":
		return "vous suit désormais"
	case "MEDIA_INVITE":
		return "vous a invité dans son Média"
	case "MEDIA_MEMBER_JOINED":
		return "a rejoint votre Média"
	case "MEDIA_ARTICLE_PUBLISHED":
		return "a publié un article dans le Média"
	case "MEDIA_ARTICLE_SUBMITTED":
		return "a soumis un article pour revue"
	case "MEDIA_ARTICLE_APPROVED":
		return "a approuvé votre article"
	case "MEDIA_ARTICLE_REJECTED":
		return "a demandé des retouches sur votre article"
	case "ARTICLE_CONTRIBUTOR_INVITED":
		return "vous a invité à contribuer"
	case "ARTICLE_CONTRIBUTOR_ACCEPTED":
		return "a accepté votre invitation"
	case "ARTICLE_CONTRIBUTOR_DECLINED":
		return "a refusé votre invitation"
	case "ARTICLE_CONTRIBUTOR_REMOVED":
		return "a retiré votre attribution"
	default:
		return "vous a envoyé une notification"
	}
}

// markDelivery enregistre l'issue d'une livraison (SENT/FAILED).
func markDelivery(ctx context.Context, pool *pgxpool.Pool, id, status, provider, lastError string) error {
	var sentAt any
	if status == "SENT" {
		sentAt = time.Now()
	}
	_, err := pool.Exec(ctx, `
		UPDATE "NotificationDelivery"
		SET status = $2, provider = $3, "lastError" = $4, "sentAt" = $5, "updatedAt" = now()
		WHERE id = $1`, id, status, provider, lastError, sentAt)
	return err
}
