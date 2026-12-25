package workers

// =====================================================================
// 🖼️ email_preview_samples.go — échantillons pour la prévisualisation locale
// =====================================================================
// Chaque échantillon passe par le MÊME rendu que l'envoi réel (helpers purs
// partagés : PreviewSubscriberEmail, composeImportIntroEmail,
// composeStaffCampaignEmail, composeSecurityAlertEmail,
// composeLegalNoticeEmail, composeLegalReviewReminderEmail,
// composeNotificationEmailMessage, RenderInactivityReminderEmail, et les
// builders newsletter/article sans base). L'outil cmd/email-preview écrit ces
// échantillons en HTML + texte dans .mail-preview/ — aucune base, aucun réseau.
// =====================================================================

import (
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/modules/admin"
	"github.com/qoefi/api/internal/modules/articles"
	"github.com/qoefi/api/internal/publicurl"
	"github.com/qoefi/api/internal/queue"
)

// EmailPreviewSample est un e-mail rendu avec des données d'exemple.
type EmailPreviewSample struct {
	ID          string
	Name        string
	Category    string
	Notes       string
	Subject     string
	From        string
	To          string
	MessageType string
	HTML        string
	Text        string
}

// EmailPreviewSamples rend un échantillon de chaque modèle d'e-mail de la
// plateforme (hors modèles GoTrue, lus directement depuis les fichiers).
func EmailPreviewSamples() []EmailPreviewSample {
	const (
		email    = "lecteur@example.com"
		pubName  = "La Gazette"
		pubID    = "pub_apercu"
		pubURL   = "https://lagazette.qoe.fi"
		fromBulk = "newsletter@send.qoe.fi"
	)
	now := time.Date(2026, 12, 25, 10, 0, 0, 0, time.UTC)
	out := make([]EmailPreviewSample, 0, 18)
	add := func(id, name, category, notes string, msg EmailMessage) {
		out = append(out, EmailPreviewSample{
			ID:          id,
			Name:        name,
			Category:    category,
			Notes:       notes,
			Subject:     msg.Subject,
			From:        msg.From,
			To:          msg.To,
			MessageType: msg.MessageType,
			HTML:        msg.HTML,
			Text:        msg.Text,
		})
	}

	// 1-4) Confirmation double opt-in et bienvenue (FR/EN).
	prefs := EmailPrefs{}
	for _, locale := range []string{"fr", "en"} {
		for _, tpl := range []string{EmailTemplateConfirm, EmailTemplateWelcome} {
			msg := PreviewSubscriberEmail(SubscriberEmailSpec{
				Template: tpl,
				Locale:   locale,
				Email:    email,
				PubID:    pubID,
				PubName:  pubName,
				PubURL:   pubURL,
				Accent:   "#111827",
			}, prefs)
			name := "Confirmation d'abonnement"
			if tpl == EmailTemplateWelcome {
				name = "Bienvenue abonné"
			}
			add("subscriber-"+tpl+"-"+locale, name+" ("+locale+")", "Abonné", "", msg)
		}
	}

	// 5) Newsletter créateur.
	issue := db.GetNewsletterIssueWithPublisherRow{
		ID:          "issue_apercu",
		PublisherId: pubID,
		Subject:     "Les nouveautés de décembre",
		PreviewText: pgtype.Text{String: "Au sommaire : trois articles à ne pas manquer.", Valid: true},
		Html: `<h2 style="margin:0 0 12px;">Les nouveautés de décembre</h2>
<p style="line-height:1.7;">Bonjour,</p>
<p style="line-height:1.7;">Voici une sélection des articles publiés ce mois-ci sur <strong>La Gazette</strong>.</p>
<ul style="line-height:1.8;"><li>Le bilan de l'année</li><li>Les tendances de 2027</li><li>Une interview exclusive</li></ul>
<p style="line-height:1.7;">Bonne lecture !</p>`,
		Status:                "SENDING",
		PublisherName:         pubName,
		PublisherSubdomain:    pgtype.Text{String: "lagazette", Valid: true},
		PublisherCustomDomain: pgtype.Text{},
		PublisherLogoUrl:      pgtype.Text{},
	}
	nw := &NewsletterWorker{from: fromBulk}
	add("newsletter", "Newsletter créateur", "Newsletter", "", nw.buildNewsletterEmail(issue, email))

	// 6) Parution d'article.
	articleInfo := db.GetArticleReleaseInfoRow{
		ID:               "art_apercu",
		Title:            "Les tendances de 2027",
		Slug:             "les-tendances-de-2027",
		Visibility:       db.ContentVisibility("PUBLIC"),
		IsPremium:        false,
		Content:          `<p>Le paysage change vite. Voici les trois tendances qui devraient marquer l'année.</p><p>Premièrement, la lecture longue revient au centre.</p>`,
		PublisherId:      pubID,
		EmailSubject:     pgtype.Text{String: "Les tendances de 2027", Valid: true},
		EmailPreviewText: pgtype.Text{String: "Trois tendances à suivre cette année.", Valid: true},
		PublisherName:    pubName,
		Subdomain:        pgtype.Text{String: "lagazette", Valid: true},
		CustomDomain:     pgtype.Text{},
	}
	articleURL := articles.ArticlePublicURL(articleInfo.Subdomain, articleInfo.CustomDomain, articleInfo.Slug)
	add("article-release", "Parution d'article", "Newsletter", "", nw.buildArticleReleaseEmail(articleInfo, articleURL, email))

	// 7) Import encadré (message de présentation bilingue).
	add("import-reconfirm", "Import encadré — message de présentation", "Liste / import", "Bilingue FR/EN, visible uniquement si le secret de désinscription est configuré.",
		composeImportIntroEmail(pubID, pubName, email, "jeton-apercu", fromBulk))

	// 8-9) Campagnes staff (publication, puis compte sans publication).
	unsub := articles.BuildUnsubURL(pubID, email)
	add("staff-campaign-publisher", "Campagne staff — publication", "Campagne staff", "",
		composeStaffCampaignEmail(admin.CampaignSendContext{
			PublisherID:   pubID,
			PublisherName: pubName,
			Locale:        "fr",
			SubjectFR:     "La Gazette lance sa newsletter hebdomadaire",
			BodyFR:        "<p>Bonjour,</p><p>Chaque vendredi, recevez le meilleur de {{publisher_name}} dans votre boîte mail.</p><p>Bonne lecture !</p>",
		}, email, fromBulk, unsub))
	add("staff-campaign-account", "Campagne staff — compte sans publication", "Campagne staff", "",
		composeStaffCampaignEmail(admin.CampaignSendContext{
			Locale:    "fr",
			SubjectFR: "Une nouveauté sur votre compte qoe.fi",
			BodyFR:    "<p>Bonjour,</p><p>Vous pouvez désormais gérer vos préférences de notification depuis votre compte.</p>",
		}, email, fromBulk, ""))

	// 10) Alerte de sécurité.
	secPayload := queue.SecurityAlertEmailPayload{
		Email:     email,
		EventType: "login_new_device",
		IPSubnet:  "203.0.113.0/24",
		UserAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
		Occurred:  now.Format(time.RFC3339),
	}
	add("security-alert", "Alerte de sécurité — nouvelle connexion", "Sécurité", "",
		composeSecurityAlertEmail(secPayload, email, "securite@qoe.fi",
			publicurl.Studio()+"/settings#security-audit", now))

	// 11) Avis légal (nouvelle version à accepter).
	notice := db.GetLegalNoticeEmailContextRow{
		ID:            "notice_apercu",
		Title:         "Conditions générales d'utilisation",
		Version:       "2.0.0",
		Locale:        "fr",
		Changelog:     pgtype.Text{String: "Clause de résiliation clarifiée.\nAjout d'une section sur les contenus générés.", Valid: true},
		PortalPath:    "/legal/conditions-generales-utilisation",
		Slug:          "conditions-generales-utilisation",
		Audience:      "all",
		Category:      "legal",
		RecipientName: "Camille",
	}
	add("legal-notice", "Avis légal — nouvelle version", "Légal", "",
		composeLegalNoticeEmail(notice, email, "noreply@qoe.fi", publicurl.Reader()))

	// 12) Rappel de revue réglementaire (superadmins).
	review := db.GetLegalReviewReminderContextRow{
		ID:               "rem_apercu",
		Stage:            "OVERDUE",
		Email:            "admin@example.com",
		DueAt:            pgtype.Timestamp{Time: now.AddDate(0, 0, -10), Valid: true},
		ReviewStatus:     "DRAFTED",
		Notes:            pgtype.Text{String: "Revue de la politique de cookies — art. 82 LIL", Valid: true},
		DocumentSlug:     "politique-cookies",
		Category:         "cookies",
		Audience:         "all",
		DocumentTitle:    "Politique de cookies",
		DraftVersion:     "1.1.0-revue",
		DraftScheduledAt: pgtype.Timestamp{Time: now.AddDate(0, 0, 7), Valid: true},
		RecipientName:    "Camille",
	}
	add("legal-review-reminder", "Rappel de revue légale", "Légal", "",
		composeLegalReviewReminderEmail(review, "admin@example.com", "noreply@qoe.fi", "https://admin.qoe.fi"))

	// 13-14) Notifications e-mail (générique + avis de modération).
	add("notification-generic", "Notification — j'aime", "Notification", "",
		composeNotificationEmailMessage("LIKE", "Alice", publicurl.Reader()+"/notifications",
			"", "", email, "notifications@qoe.fi", ""))
	add("notification-system-alert", "Notification — avis de modération", "Notification", "",
		composeNotificationEmailMessage("SYSTEM_ALERT", "Modération", publicurl.Reader()+"/appeals",
			"Avis de modération",
			"Votre publication a été examinée. Vous pouvez consulter le détail et faire un recours depuis votre compte.",
			email, "notifications@qoe.fi", ""))

	// 15-16) Rappel d'inactivité newsletter (FR/EN).
	for _, locale := range []string{"fr", "en"} {
		keepURL := articles.BuildKeepURL(pubID, email)
		unsubURL := articles.BuildUnsubURL(pubID, email)
		subject, htmlPart, textPart := RenderInactivityReminderEmail(pubName, locale, pubURL, keepURL, unsubURL)
		add("inactivity-reminder-"+locale, "Rappel d'inactivité newsletter ("+locale+")", "Newsletter", "Rappel à 180 jours ; pause automatique 30 jours plus tard sans réaction.",
			EmailMessage{
				From:            fmt.Sprintf("%s <%s>", pubName, fromBulk),
				To:              email,
				Subject:         subject,
				HTML:            htmlPart,
				Text:            textPart,
				MessageType:     "newsletter.inactivity_reminder",
				PublisherID:     pubID,
				IsBulk:          true,
				ListUnsubscribe: unsubURL,
			})
	}

	return out
}
