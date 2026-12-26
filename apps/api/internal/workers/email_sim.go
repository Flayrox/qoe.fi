package workers

// =====================================================================
// 🧪 email_sim.go — scénarios de simulation des parcours e-mail qoe.fi
// =====================================================================
// Construit, sans base, sans file et sans réseau, un message représentatif
// de chaque parcours e-mail du produit, prêt à être remis au fournisseur
// configuré (puits SMTP local ou Stalwart) par `cmd/email-sim`.
//
// Chaque message passe par le MÊME rendu que la production (confirm,
// welcome, newsletter, parution d'article, notification, désinscription,
// lien signé HMAC, en-têtes RFC). Le rebond dur simulé n'écrit rien en
// base : il produit un rapport envoyé à la boîte de test de l'opérateur
// avec le payload exact que Stalwart enverrait au webhook mail-events.

import (
	"fmt"
	"html"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/modules/articles"
	"github.com/qoefi/api/internal/publicurl"
)

// EmailSimOptions configure la simulation. Toutes les valeurs sont des
// chaînes brutes lues dans l'environnement local par l'appelant.
type EmailSimOptions struct {
	From         string
	BulkFrom     string
	PubName      string
	PubID        string
	PasswordHTML string
	PasswordText string
	ResetURL     string
}

// EmailSimScenario est un e-mail de simulation, étiqueté pour le rapport.
type EmailSimScenario struct {
	ID          string
	Label       string
	Description string
	Note        string
	Message     EmailMessage
	// BouncePayload est renseigné pour le scénario de rebond dur simulé :
	// payload JSON qui serait POSTé sur /internal/events/mail-events.
	BouncePayload string
}

const (
	emailSimPubID   = "pub_media_00000000000000000001"
	emailSimPubName = "Le Média Clair"
)

// EmailSimScenarios rend les 8 scénarios de parcours, tous adressés à `to`.
func EmailSimScenarios(to string, opts EmailSimOptions) []EmailSimScenario {
	to = strings.TrimSpace(to)
	from := strings.TrimSpace(opts.From)
	if from == "" {
		from = "noreply@qoe.fi"
	}
	bulkFrom := strings.TrimSpace(opts.BulkFrom)
	if bulkFrom == "" {
		bulkFrom = from
	}
	pubID := strings.TrimSpace(opts.PubID)
	if pubID == "" {
		pubID = emailSimPubID
	}
	pubName := strings.TrimSpace(opts.PubName)
	if pubName == "" {
		pubName = emailSimPubName
	}
	pubURL := "https://media-clair.qoe.fi"

	// 1) Inscription : e-mail de bienvenue (abonné confirmé).
	welcome := NewSubscriberMailer(from)
	welcomeMsg := BuildSubscriberEmail(welcome, SubscriberEmailSpec{
		Template: EmailTemplateWelcome,
		Locale:   "fr",
		Email:    to,
		PubID:    pubID,
		PubName:  pubName,
		PubURL:   pubURL,
		Accent:   "#111827",
	}, EmailPrefs{})
	welcomeMsg.From = fmt.Sprintf("%s <%s>", pubName, from)

	// 2) Double opt-in newsletter : e-mail de confirmation avec vrai lien signé.
	confirmMsg := BuildSubscriberEmail(NewSubscriberMailer(from), SubscriberEmailSpec{
		Template: EmailTemplateConfirm,
		Locale:   "fr",
		Email:    to,
		PubID:    pubID,
		PubName:  pubName,
		PubURL:   pubURL,
		Accent:   "#111827",
	}, EmailPrefs{})
	confirmMsg.From = fmt.Sprintf("%s <%s>", pubName, from)
	confirmLink := buildConfirmURL(publicurl.Base(), pubID, to, "sim-token")
	confirmMsg.HTML, confirmMsg.Text = injectConfirmLink(confirmMsg.HTML, confirmMsg.Text, publicurl.Base(), pubID, to, "sim-token")

	// 3) Réinitialisation de mot de passe : modèle GoTrue (recovery).
	resetHTML, resetText := opts.PasswordHTML, opts.PasswordText
	resetURL := strings.TrimSpace(opts.ResetURL)
	if resetURL == "" {
		resetURL = publicurl.Reader() + "/reset-password?token=simulation"
	}
	if strings.TrimSpace(resetHTML) == "" || strings.TrimSpace(resetText) == "" {
		resetHTML, resetText = simPasswordResetFallback(resetURL)
	} else {
		resetHTML = strings.ReplaceAll(resetHTML, "{{ .ConfirmationURL }}", html.EscapeString(resetURL))
		resetText = strings.ReplaceAll(resetText, "{{ .ConfirmationURL }}", resetURL)
	}
	resetMsg := EmailMessage{
		From:        from,
		To:          to,
		Subject:     "Réinitialisez votre mot de passe — qoe.fi",
		HTML:        resetHTML,
		Text:        resetText,
		MessageType: "auth.recovery",
	}

	// 4) Notification « j'aime ».
	notifMsg := composeNotificationEmailMessage(
		"LIKE",
		"Camille Roux",
		publicurl.Reader()+"/notifications",
		"",
		"",
		to,
		from,
		pubID,
	)

	// 5) Parution d'article (bulk).
	nw := &NewsletterWorker{from: bulkFrom}
	articleInfo := db.GetArticleReleaseInfoRow{
		ID:               "art_sim",
		Title:            "Enquête : qui détient vraiment le pouvoir local ?",
		Slug:             "enquete-locale-pouvoir",
		Visibility:       db.ContentVisibility("PUBLIC"),
		IsPremium:        false,
		Content:          `<p>Six mois d'investigation sur les réseaux d'influence de notre région.</p><p>Un travail collectif de la rédaction, publié avec le soutien de nos abonnés.</p>`,
		PublisherId:      pubID,
		EmailSubject:     pgtype.Text{String: "Enquête : qui détient vraiment le pouvoir local ?", Valid: true},
		EmailPreviewText: pgtype.Text{String: "Six mois d'investigation sur les réseaux d'influence locaux.", Valid: true},
		PublisherName:    pubName,
		Subdomain:        pgtype.Text{String: "media-clair", Valid: true},
		CustomDomain:     pgtype.Text{},
	}
	articleURL := articles.ArticlePublicURL(articleInfo.Subdomain, articleInfo.CustomDomain, articleInfo.Slug)
	articleMsg := nw.buildArticleReleaseEmail(articleInfo, articleURL, to)

	// 6) Newsletter complète (bulk).
	issue := db.GetNewsletterIssueWithPublisherRow{
		ID:          "issue_sim",
		PublisherId: pubID,
		Subject:     "Les nouveautés de décembre",
		PreviewText: pgtype.Text{String: "Au sommaire : trois articles à ne pas manquer.", Valid: true},
		Html: `<h2 style="margin:0 0 12px;">Les nouveautés de décembre</h2>
<p style="line-height:1.7;">Bonjour,</p>
<p style="line-height:1.7;">Voici une sélection des articles publiés ce mois-ci sur <strong>Le Média Clair</strong>.</p>
<ul style="line-height:1.8;"><li>Le bilan de l'année</li><li>Les tendances de 2027</li><li>Une interview exclusive</li></ul>
<p style="line-height:1.7;"><a href="https://media-clair.qoe.fi/bilan-2026">Lire le bilan de l'année</a></p>
<p style="line-height:1.7;">Bonne lecture !</p>`,
		Status:                "SENDING",
		PublisherName:         pubName,
		PublisherSubdomain:    pgtype.Text{String: "media-clair", Valid: true},
		PublisherCustomDomain: pgtype.Text{},
		PublisherLogoUrl:      pgtype.Text{},
	}
	newsletterMsg := nw.buildNewsletterEmail(issue, to)

	// 7) Désinscription en un clic (RFC 8058 : lien visible + List-Unsubscribe).
	unsubURL := articles.BuildUnsubURL(pubID, to)
	unsubHTML, unsubText := RenderTransactionEmail(ShellInput{
		Locale:     "fr",
		Preheader:  "Votre abonnement à " + pubName + " est actif — désinscription en un clic.",
		Title:      "Votre abonnement à " + pubName,
		BodyHTML:   `<p style="font-size:14px;line-height:1.65;color:#52525b;margin:0 0 12px;">Ce message simule un e-mail d'abonné portant le lien et l'en-tête RFC 8058 de désinscription en un clic.</p>`,
		PubName:    pubName,
		PubURL:     pubURL,
		UnsubURL:   unsubURL,
		UnsubLabel: "Se désabonner",
		ConsentLine: "Vous recevez cet e-mail car vous êtes abonné(e) à " + pubName + ".",
	})
	unsubMsg := EmailMessage{
		From:            fmt.Sprintf("%s <%s>", pubName, bulkFrom),
		To:              to,
		Subject:         "Votre abonnement à " + pubName,
		HTML:            unsubHTML,
		Text:            unsubText,
		ReplyTo:         DefaultReplyTo,
		ListID:          listIDFor(pubName),
		ListUnsubscribe: unsubURL,
		IsBulk:          true,
		MessageType:     "creator.newsletter",
		PublisherID:     pubID,
	}

	// 8) Rebond dur simulé : rapport vers la boîte de test, aucune écriture.
	bouncePayload := fmt.Sprintf(
		`{"event":"hard_bounce","email":%q,"source":"stalwart","diagnostic":"550 5.1.1 User unknown (simulation)"}`,
		to,
	)
	bounceMsg := composeBounceSimulationEmail(to, from, pubName, bouncePayload)

	return []EmailSimScenario{
		{
			ID:          "signup-welcome",
			Label:       "Inscription : e-mail de bienvenue",
			Description: "Abonné confirmé — modèle subscriber.welcome avec désinscription visible et List-Unsubscribe.",
			Message:     welcomeMsg,
		},
		{
			ID:          "newsletter-confirm",
			Label:       "Double opt-in newsletter : confirmation",
			Description: "Modèle subscriber.confirm avec lien de confirmation signé HMAC.",
			Note:        "Lien de confirmation : " + confirmLink,
			Message:     confirmMsg,
		},
		{
			ID:          "password-reset",
			Label:       "Réinitialisation de mot de passe",
			Description: "Modèle GoTrue recovery rendu depuis docker/gotrue-templates/ (ou repli intégré).",
			Note:        "Lien de réinitialisation : " + resetURL,
			Message:     resetMsg,
		},
		{
			ID:          "notification",
			Label:       "Notification (j'aime)",
			Description: "Notification e-mail transactionnelle avec lien vers /notifications et préférences.",
			Message:     notifMsg,
		},
		{
			ID:          "article-release",
			Label:       "Parution d'article",
			Description: "Modèle newsletter.article_published — envoi de masse avec List-Unsubscribe.",
			Message:     articleMsg,
		},
		{
			ID:          "newsletter",
			Label:       "Newsletter complète",
			Description: "Modèle creator.newsletter — coquille complète avec preheader et désinscription.",
			Message:     newsletterMsg,
		},
		{
			ID:          "unsubscribe-one-click",
			Label:       "Désinscription en un clic",
			Description: "En-tête List-Unsubscribe + List-Unsubscribe-Post et lien signé (GET/POST /v1/newsletters/unsubscribe).",
			Note:        "Lien de désinscription : " + unsubURL,
			Message:     unsubMsg,
		},
		{
			ID:          "hard-bounce-simulated",
			Label:       "Rebond dur simulé",
			Description: "Rapport de rebond envoyé à la boîte de test ; aucune écriture en base ni en liste de suppression.",
			Note:        "Payload webhook simulé : " + bouncePayload,
			Message:     bounceMsg,
			BouncePayload: bouncePayload,
		},
	}
}

// EmailSimScenarioIDs liste les identifiants dans l'ordre de EmailSimScenarios.
func EmailSimScenarioIDs() []string {
	return []string{
		"signup-welcome",
		"newsletter-confirm",
		"password-reset",
		"notification",
		"article-release",
		"newsletter",
		"unsubscribe-one-click",
		"hard-bounce-simulated",
	}
}

func composeBounceSimulationEmail(to, from, pubName, payload string) EmailMessage {
	title := "[SIMULATION] Rebond dur simulé"
	body := "Ce message simule la réception d'un rebond dur côté Stalwart. Rien n'a été écrit en base : " +
		"aucune adresse n'a été ajoutée à la liste de suppression et aucun webhook n'a été appelé."
	details := "Payload qui serait envoyé à POST /internal/events/mail-events :\n" + payload
	htmlPart, _ := RenderTransactionEmail(ShellInput{
		Locale:     "fr",
		Preheader:  "Simulation de rebond dur — aucune écriture en base.",
		Title:      title,
		BodyHTML:   `<p style="font-size:14px;line-height:1.65;color:#52525b;margin:0 0 12px;">` + html.EscapeString(body) + `</p><pre style="text-align:left;font-size:12px;background:#f4f4f5;border:1px solid #e4e4e7;border-radius:8px;padding:10px;white-space:pre-wrap;word-break:break-all;">` + html.EscapeString(details) + `</pre>`,
		PubName:    pubName,
		PubURL:     publicurl.Reader(),
		ConsentLine: "Message de test envoyé par l'outil de simulation e-mail qoe.fi.",
	})
	text := title + "\n\n" + body + "\n\n" + details + "\n\nMessage de test envoyé par l'outil de simulation e-mail qoe.fi."
	return EmailMessage{
		From:        from,
		To:          to,
		Subject:     title,
		HTML:        htmlPart,
		Text:        text,
		MessageType: "service.transactional",
		PublisherID: emailSimPubID,
	}
}

func simPasswordResetFallback(resetURL string) (string, string) {
	escaped := html.EscapeString(resetURL)
	htmlPart := `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Réinitialisez votre mot de passe — qoe.fi</title></head>` +
		`<body style="font-family:-apple-system,'Segoe UI',Roboto,sans-serif;background:#f6f7f9;padding:32px 16px;">` +
		`<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px 32px;">` +
		`<div style="font-size:22px;font-weight:700;color:#111;">qoe.fi</div>` +
		`<h1 style="font-size:18px;color:#111;margin:20px 0 8px;">Réinitialisez votre mot de passe</h1>` +
		`<p style="font-size:14px;line-height:1.6;color:#555;">Cliquez sur le bouton ci-dessous pour choisir un nouveau mot de passe.</p>` +
		`<a href="` + escaped + `" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:8px;">Réinitialiser mon mot de passe</a>` +
		`<p style="font-size:13px;color:#8a8f98;margin-top:22px;">Si vous n'avez pas demandé cette réinitialisation, ignorez cet email : votre mot de passe reste inchangé.</p>` +
		`</div></body></html>`
	textPart := "Réinitialisez votre mot de passe\n\nCliquez sur ce lien pour choisir un nouveau mot de passe :\n" + resetURL +
		"\n\nSi vous n'avez pas demandé cette réinitialisation, ignorez cet email : votre mot de passe reste inchangé.\n"
	return htmlPart, textPart
}

// EmailSimTimeNow expose l'horodatage du rapport (séparé pour les tests).
func EmailSimTimeNow() time.Time { return time.Now().UTC() }
