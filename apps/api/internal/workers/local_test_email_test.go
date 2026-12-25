package workers

import (
	"strings"
	"testing"
)

func TestLocalTestEmails(t *testing.T) {
	msgs := LocalTestEmails("moi@example.test", "Qoe.fi <local@test.local>")
	if len(msgs) != 2 {
		t.Fatalf("len = %d, attendu 2", len(msgs))
	}
	welcome, notif := msgs[0], msgs[1]
	if welcome.MessageType != "subscriber.welcome" {
		t.Errorf("type bienvenue = %q", welcome.MessageType)
	}
	if notif.MessageType != "service.transactional" {
		t.Errorf("type notification = %q", notif.MessageType)
	}
	for _, msg := range []EmailMessage{welcome, notif} {
		if msg.To != "moi@example.test" {
			t.Errorf("To = %q, attendu moi@example.test", msg.To)
		}
		if msg.From != "Qoe.fi <local@test.local>" {
			t.Errorf("From = %q, attendu l'expéditeur configuré", msg.From)
		}
		if strings.TrimSpace(msg.Subject) == "" || strings.TrimSpace(msg.HTML) == "" || strings.TrimSpace(msg.Text) == "" {
			t.Errorf("message incomplet: subject=%q html=%d text=%d", msg.Subject, len(msg.HTML), len(msg.Text))
		}
		if strings.Contains(msg.HTML, `href=""`) {
			t.Errorf("lien vide dans le HTML de %q", msg.MessageType)
		}
	}
	if !strings.Contains(welcome.HTML, "https://qoe.fi") {
		t.Error("le CTA de bienvenue doit pointer vers https://qoe.fi")
	}
	if !strings.Contains(notif.HTML, "https://qoe.fi/notifications") {
		t.Error("le lien de notification doit pointer vers https://qoe.fi/notifications")
	}
}

func TestLocalTestEmailsDefaultFrom(t *testing.T) {
	msgs := LocalTestEmails("moi@example.test", "")
	for _, msg := range msgs {
		if msg.From != "noreply@qoe.fi" {
			t.Errorf("From par défaut = %q, attendu noreply@qoe.fi", msg.From)
		}
	}
}
