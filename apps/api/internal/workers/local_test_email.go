package workers

// =====================================================================
// 📨 local_test_email.go — deux e-mails réels pour tester le rendu local
// =====================================================================
// Construit les mêmes messages que la production (bienvenue abonné et
// notification de type « j'aime ») sans base, sans file et sans API.
// L'outil `cmd/email-test-send` les remet ensuite au fournisseur configuré
// dans l'environnement local (SMTP local par défaut).
// =====================================================================

import "strings"

// LocalTestEmails rend les deux e-mails de test local, dans l'ordre :
// bienvenue puis notification. `from` est l'expéditeur configuré (vide →
// noreply@qoe.fi) ; `to` est l'adresse du destinataire.
func LocalTestEmails(to, from string) []EmailMessage {
	to = strings.TrimSpace(to)
	from = strings.TrimSpace(from)
	if from == "" {
		from = "noreply@qoe.fi"
	}
	return []EmailMessage{
		LocalTestWelcomeEmail(to, from),
		LocalTestNotificationEmail(to, from),
	}
}

// LocalTestWelcomeEmail rend l'e-mail de bienvenue abonné (FR, qoe.fi).
func LocalTestWelcomeEmail(to, from string) EmailMessage {
	from = strings.TrimSpace(from)
	if from == "" {
		from = "noreply@qoe.fi"
	}
	m := NewSubscriberMailer(cleanEnvelopeAddress(from))
	msg := BuildSubscriberEmail(m, SubscriberEmailSpec{
		Template: EmailTemplateWelcome,
		Locale:   "fr",
		Email:    strings.TrimSpace(to),
		PubID:    "pub_test_local",
		PubName:  "qoe.fi",
		PubURL:   "https://qoe.fi",
		Accent:   "#111827",
	}, EmailPrefs{})
	// L'expéditeur configuré est respecté tel quel (nom d'affichage compris).
	msg.From = from
	return msg
}

// LocalTestNotificationEmail rend une notification « j'aime » (FR, qoe.fi).
func LocalTestNotificationEmail(to, from string) EmailMessage {
	from = strings.TrimSpace(from)
	if from == "" {
		from = "noreply@qoe.fi"
	}
	to = strings.TrimSpace(to)
	return composeNotificationEmailMessage(
		"LIKE",
		"qoe.fi",
		"https://qoe.fi/notifications",
		"",
		"",
		to,
		from,
		"pub_test_local",
	)
}
