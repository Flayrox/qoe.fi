package workers

// =====================================================================
// 💤 Politique des abonnés inactifs (sans suivi d'ouverture)
// =====================================================================
// Un abonné newsletter actif est considéré inactif quand AUCUNE activité
// n'est observée depuis 180 jours (6 mois). L'activité vient des signaux
// réellement disponibles côté plateforme : confirmation/inscription, clic
// de désinscription, maintien d'abonnement, connexion/usage du compte
// (User.lastSeenAt via GET /v1/me) et lectures (ReadingSession).
//
//   - J+180 sans activité → e-mail de rappel avec lien « Rester abonné » ;
//   - J+30 après le rappel sans aucune activité → mise en pause automatique
//     (receiveArticles=false, isPaused=true, pauseReason='inactivity').
//
// La pause ne supprime jamais la ligne : l'admin voit les abonnés en pause et
// peut les réactiver. Un abonné désabonné ou sous opposition n'est jamais
// réactivé automatiquement.
// =====================================================================

import (
	"context"
	"fmt"
	"html"
	"log"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/modules/articles"
)

const (
	// InactivityReminderAfterDays : délai sans aucune activité avant le rappel.
	InactivityReminderAfterDays = 180
	// InactivityPauseAfterDays : délai après le rappel sans réaction avant pause.
	InactivityPauseAfterDays = 30
)

// RunNewsletterInactivityLoop exécute la politique des abonnés inactifs au
// démarrage puis à intervalle régulier (24 h en production). Sans provider
// email, la boucle est désactivée (aucun rappel, aucune pause silencieuse).
func RunNewsletterInactivityLoop(ctx context.Context, pool *pgxpool.Pool, provider EmailProvider, from string, interval time.Duration, batch int) {
	if provider == nil || pool == nil {
		log.Println("[newsletter-inactivity] désactivé (EMAIL_PROVIDER non configuré)")
		return
	}
	if interval <= 0 {
		interval = 24 * time.Hour
	}
	if batch <= 0 {
		batch = 200
	}
	log.Printf("[newsletter-inactivity] actif (interval %s, lot %d, rappel %dj, pause %dj)",
		interval, batch, InactivityReminderAfterDays, InactivityPauseAfterDays)

	runOnce := func() {
		reminded, paused, failed, err := ProcessNewsletterInactivityOnce(ctx, pool, provider, from, batch)
		if err != nil {
			log.Printf("[newsletter-inactivity] %v", err)
			return
		}
		if reminded > 0 || paused > 0 || failed > 0 {
			log.Printf("[newsletter-inactivity] rappels=%d pauses=%d échecs=%d", reminded, paused, failed)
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

// ProcessNewsletterInactivityOnce exécute une passe complète : rappels puis
// mises en pause. Idempotente : un rappel déjà réclamé n'est pas renvoyé et
// une pause déjà posée n'est pas recomptée.
func ProcessNewsletterInactivityOnce(ctx context.Context, pool *pgxpool.Pool, provider EmailProvider, from string, batch int) (reminded, paused, failed int, err error) {
	if pool == nil || provider == nil {
		return 0, 0, 0, nil
	}
	if batch <= 0 {
		batch = 200
	}
	reminded, failed, err = sendInactivityRemindersOnce(ctx, pool, provider, from, batch)
	if err != nil {
		return reminded, 0, failed, err
	}
	paused, err = pauseInactiveSubscribersOnce(ctx, pool, batch)
	return reminded, paused, failed, err
}

// inactivityActivityExpr calcule la dernière activité connue d'un abonné `s`
// (alias User `u`, lecture `rs`). Doit rester synchronisée entre les requêtes
// de rappel et de pause : c'est la définition unique de l'inactivité.
const inactivityActivityExpr = `GREATEST(
	COALESCE(s."lastActivityAt", TIMESTAMP 'epoch'),
	COALESCE(s."confirmedAt", TIMESTAMP 'epoch'),
	s."createdAt",
	COALESCE(u."lastSeenAt", TIMESTAMP 'epoch'),
	COALESCE(rs.last_read, TIMESTAMP 'epoch')
)`

const inactivityUserJoin = `
LEFT JOIN LATERAL (
	SELECT u.id, u."lastSeenAt"
	FROM "User" u
	WHERE (s."userId" IS NOT NULL AND u.id = s."userId")
	   OR LOWER(u.email) = LOWER(s.email)
	ORDER BY (s."userId" IS NOT NULL AND u.id = s."userId") DESC, u."lastSeenAt" DESC NULLS LAST
	LIMIT 1
) u ON true
LEFT JOIN LATERAL (
	SELECT MAX(r."createdAt") AS last_read
	FROM "ReadingSession" r
	WHERE r."userId" = COALESCE(s."userId", u.id)
) rs ON true`

type inactivityReminderCandidate struct {
	id            string
	email         string
	locale        string
	publisherID   string
	publisherName string
	subdomain     pgtype.Text
	customDomain  pgtype.Text
	oldReminder   pgtype.Timestamp
	claimedAt     pgtype.Timestamp
	lastActivity  time.Time
}

// sendInactivityRemindersOnce réclame les candidats au rappel dans une
// transaction courte (FOR UPDATE SKIP LOCKED + pose de inactivityReminderSentAt)
// puis envoie hors transaction. En cas d'échec d'envoi, la réclamation est
// annulée pour permettre une nouvelle tentative à la passe suivante.
func sendInactivityRemindersOnce(ctx context.Context, pool *pgxpool.Pool, provider EmailProvider, from string, batch int) (sent, failed int, err error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	query := fmt.Sprintf(`
		SELECT s.id, s.email, COALESCE(s.locale, 'fr'), s."publisherId",
		       COALESCE(p.name, ''), p.subdomain, p."customDomain",
		       s."inactivityReminderSentAt", %s
		FROM "Subscriber" s
		JOIN "Publisher" p ON p.id = s."publisherId"
		%s
		WHERE s."isActive" = true
		  AND s."confirmedAt" IS NOT NULL
		  AND s."receiveArticles" = true
		  AND s."isPaused" = false
		  AND (s."inactivityReminderSentAt" IS NULL OR %s > s."inactivityReminderSentAt")
		  AND %s < now() - INTERVAL '%d days'
		  AND NOT EXISTS (
			SELECT 1 FROM "EmailSuppression" es
			WHERE LOWER(es.email) = LOWER(s.email)
			  AND (es.scope = 'global' OR (es.scope = 'publisher' AND es."publisherId" = s."publisherId"))
		  )
		ORDER BY %s ASC, s.id ASC
		LIMIT $1
		FOR UPDATE OF s SKIP LOCKED`,
		inactivityActivityExpr, inactivityUserJoin, inactivityActivityExpr, inactivityActivityExpr,
		InactivityReminderAfterDays, inactivityActivityExpr)

	rows, err := tx.Query(ctx, query, batch)
	if err != nil {
		return 0, 0, err
	}
	var candidates []inactivityReminderCandidate
	for rows.Next() {
		var c inactivityReminderCandidate
		if err := rows.Scan(&c.id, &c.email, &c.locale, &c.publisherID,
			&c.publisherName, &c.subdomain, &c.customDomain,
			&c.oldReminder, &c.lastActivity); err != nil {
			rows.Close()
			return 0, 0, err
		}
		candidates = append(candidates, c)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, 0, err
	}

	for i := range candidates {
		var claimed pgtype.Timestamp
		if err := tx.QueryRow(ctx, `
			UPDATE "Subscriber"
			SET "inactivityReminderSentAt" = now(), "updatedAt" = now()
			WHERE id = $1
			RETURNING "inactivityReminderSentAt"`, candidates[i].id).Scan(&claimed); err != nil {
			return 0, 0, err
		}
		candidates[i].claimedAt = claimed
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, 0, err
	}

	fromAddr := strings.TrimSpace(from)
	if fromAddr == "" {
		fromAddr = "noreply@qoe.fi"
	}
	for _, c := range candidates {
		restore := func() {
			var old any
			if c.oldReminder.Valid {
				old = c.oldReminder.Time
			}
			_, _ = pool.Exec(ctx, `
				UPDATE "Subscriber"
				SET "inactivityReminderSentAt" = $2::timestamp, "updatedAt" = now()
				WHERE id = $1 AND "inactivityReminderSentAt" = $3`,
				c.id, old, c.claimedAt.Time)
		}

		keepURL := articles.BuildKeepURL(c.publisherID, c.email)
		unsubURL := articles.BuildUnsubURL(c.publisherID, c.email)
		if keepURL == "" || unsubURL == "" {
			log.Printf("[newsletter-inactivity] secret de signature absent, rappel non envoyé (%s)", c.id)
			restore()
			failed++
			continue
		}
		pubName := strings.TrimSpace(c.publisherName)
		if pubName == "" {
			if strings.HasPrefix(strings.ToLower(strings.TrimSpace(c.locale)), "en") {
				pubName = "your publication"
			} else {
				pubName = "votre publication"
			}
		}
		pubURL := PublisherPublicURL(c.subdomain, c.customDomain)
		subject, htmlPart, textPart := RenderInactivityReminderEmail(pubName, c.locale, pubURL, keepURL, unsubURL)
		msg := EmailMessage{
			From:            fmt.Sprintf("%s <%s>", pubName, fromAddr),
			To:              c.email,
			Subject:         subject,
			HTML:            htmlPart,
			Text:            textPart,
			ListID:          listIDFor(pubName),
			ListUnsubscribe: unsubURL,
			IsBulk:          true,
			MessageType:     "newsletter.inactivity_reminder",
			PublisherID:     c.publisherID,
		}
		if err := provider.Send(ctx, msg); err != nil {
			log.Printf("[newsletter-inactivity] rappel %s → %s : %v", c.publisherID, maskedEmail(c.email), err)
			restore()
			failed++
			continue
		}
		sent++
	}
	return sent, failed, nil
}

// pauseInactiveSubscribersOnce met en pause les abonnés dont le rappel date de
// plus de 30 jours et qui n'ont eu aucune activité depuis ce rappel.
func pauseInactiveSubscribersOnce(ctx context.Context, pool *pgxpool.Pool, batch int) (int, error) {
	query := fmt.Sprintf(`
		UPDATE "Subscriber" s
		SET "receiveArticles" = false,
		    "isPaused" = true,
		    "pausedAt" = now(),
		    "pauseReason" = 'inactivity',
		    "updatedAt" = now()
		WHERE s.id IN (
			SELECT s2.id
			FROM "Subscriber" s2
			JOIN "Publisher" p ON p.id = s2."publisherId"
			%s
			WHERE s2."isActive" = true
			  AND s2."confirmedAt" IS NOT NULL
			  AND s2."receiveArticles" = true
			  AND s2."isPaused" = false
			  AND s2."inactivityReminderSentAt" IS NOT NULL
			  AND s2."inactivityReminderSentAt" <= now() - INTERVAL '%d days'
			  AND %s <= s2."inactivityReminderSentAt"
			ORDER BY s2."inactivityReminderSentAt" ASC, s2.id ASC
			LIMIT $1
		)`,
		// Les alias de la sous-requête sont s2/p : on réécrit uniquement le
		// qualificatif `s.` (limite de mot) pour ne pas abîmer `rs.`.
		aliasSubscriber(inactivityUserJoin),
		InactivityPauseAfterDays,
		aliasSubscriber(inactivityActivityExpr))

	tag, err := pool.Exec(ctx, query, batch)
	if err != nil {
		return 0, err
	}
	return int(tag.RowsAffected()), nil
}

var subscriberAliasRe = regexp.MustCompile(`\bs\.`)

func aliasSubscriber(sql string) string {
	return subscriberAliasRe.ReplaceAllString(sql, "s2.")
}

// RenderInactivityReminderEmail rend l'e-mail de rappel (localisé fr/en,
// texte + HTML cohérents). Fonction pure, réutilisée par l'outil de
// prévisualisation local.
func RenderInactivityReminderEmail(pubName, locale, pubURL, keepURL, unsubURL string) (subject, htmlPart, textPart string) {
	pubName = strings.TrimSpace(pubName)
	if pubName == "" {
		pubName = "votre publication"
	}
	en := strings.HasPrefix(strings.ToLower(strings.TrimSpace(locale)), "en")
	escapedName := html.EscapeString(pubName)
	escapedKeep := html.EscapeString(keepURL)
	escapedUnsub := html.EscapeString(unsubURL)

	if en {
		subject = fmt.Sprintf("Still interested in %s?", pubName)
		preheader := "One click to stay subscribed — otherwise your subscription will be paused automatically."
		bodyHTML := fmt.Sprintf(`<p style="font-size:15px;line-height:1.65;color:#3f3f46;margin:0 0 14px;">Hello,</p>
<p style="font-size:15px;line-height:1.65;color:#3f3f46;margin:0 0 14px;">You receive emails from <strong>%s</strong> on qoe.fi, but we have not seen any activity from you (sign-in, reading or click) for several months.</p>
<p style="font-size:15px;line-height:1.65;color:#3f3f46;margin:0 0 14px;">To keep our lists clean, your subscription will be <strong>paused automatically in 30 days</strong> if you do not react. You will stop receiving emails from this publication until you visit again.</p>
<p style="margin:24px 0;text-align:center;"><a href="%s" style="display:inline-block;background:#09090b;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;font-size:14px;">Stay subscribed</a></p>
<p style="font-size:14px;line-height:1.6;color:#52525b;margin:0 0 14px;">No longer want these emails? <a href="%s" style="color:#3f3f46;text-decoration:underline;">Unsubscribe in one click</a>.</p>
<p style="font-size:13px;line-height:1.6;color:#71717a;margin:0;">This email was sent by %s via qoe.fi.</p>`,
			escapedName, escapedKeep, escapedUnsub, escapedName)
		htmlPart = articles.RenderEmailLayout(pubName, "", pubURL, preheader, subject, bodyHTML, unsubURL, "")
		textPart = fmt.Sprintf(`Hello,

You receive emails from %s on qoe.fi, but we have not seen any activity from you (sign-in, reading or click) for several months.

To keep our lists clean, your subscription will be paused automatically in 30 days if you do not react. You will stop receiving emails from this publication until you visit again.

Stay subscribed: %s

No longer want these emails? Unsubscribe in one click: %s

This email was sent by %s via qoe.fi.`,
			pubName, keepURL, unsubURL, pubName)
		return subject, htmlPart, textPart
	}

	subject = fmt.Sprintf("Toujours intéressé·e par %s ?", pubName)
	preheader := "Un clic pour rester abonné·e — sinon votre abonnement sera mis en pause automatiquement."
	bodyHTML := fmt.Sprintf(`<p style="font-size:15px;line-height:1.65;color:#3f3f46;margin:0 0 14px;">Bonjour,</p>
<p style="font-size:15px;line-height:1.65;color:#3f3f46;margin:0 0 14px;">Vous recevez les e-mails de <strong>%s</strong> sur qoe.fi, mais nous n'avons constaté aucune activité de votre part (connexion, lecture ou clic) depuis plusieurs mois.</p>
<p style="font-size:15px;line-height:1.65;color:#3f3f46;margin:0 0 14px;">Pour garder nos listes propres, votre abonnement sera <strong>mis en pause automatiquement dans 30 jours</strong> si vous ne réagissez pas. Vous ne recevrez plus d'e-mails de cette publication avant votre prochaine visite.</p>
<p style="margin:24px 0;text-align:center;"><a href="%s" style="display:inline-block;background:#09090b;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;font-size:14px;">Rester abonné·e</a></p>
<p style="font-size:14px;line-height:1.6;color:#52525b;margin:0 0 14px;">Vous ne souhaitez plus recevoir ces e-mails ? <a href="%s" style="color:#3f3f46;text-decoration:underline;">Se désabonner en un clic</a>.</p>
<p style="font-size:13px;line-height:1.6;color:#71717a;margin:0;">Cet e-mail vous est envoyé par %s via qoe.fi.</p>`,
		escapedName, escapedKeep, escapedUnsub, escapedName)
	htmlPart = articles.RenderEmailLayout(pubName, "", pubURL, preheader, subject, bodyHTML, unsubURL, "")
	textPart = fmt.Sprintf(`Bonjour,

Vous recevez les e-mails de %s sur qoe.fi, mais nous n'avons constaté aucune activité de votre part (connexion, lecture ou clic) depuis plusieurs mois.

Pour garder nos listes propres, votre abonnement sera mis en pause automatiquement dans 30 jours si vous ne réagissez pas. Vous ne recevrez plus d'e-mails de cette publication avant votre prochaine visite.

Rester abonné·e : %s

Vous ne souhaitez plus recevoir ces e-mails ? Se désabonner en un clic : %s

Cet e-mail vous est envoyé par %s via qoe.fi.`,
		pubName, keepURL, unsubURL, pubName)
	return subject, htmlPart, textPart
}

// maskedEmail masque l'adresse dans les logs d'échec (jamais d'adresse en clair).
func maskedEmail(email string) string {
	at := strings.LastIndex(email, "@")
	if at <= 1 {
		return "***"
	}
	return email[:1] + "***" + email[at:]
}
