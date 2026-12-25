package main

import (
	"bytes"
	"context"
	"strings"
	"testing"

	"github.com/qoefi/api/internal/workers"
)

type sentRecord struct {
	providerName string
	msg          workers.EmailMessage
}

func fakeEnv(values map[string]string) func(string) string {
	return func(key string) string { return values[key] }
}

func captureSend(records *[]sentRecord, err error) sendFunc {
	return func(_ context.Context, provider workers.EmailProvider, msg workers.EmailMessage) error {
		*records = append(*records, sentRecord{providerName: provider.Name(), msg: msg})
		return err
	}
}

func TestRunDefaultsSendBothToLocalSMTP(t *testing.T) {
	var records []sentRecord
	var out bytes.Buffer
	code := run([]string{"--to=moi@example.test"}, fakeEnv(map[string]string{}), captureSend(&records, nil), &out)
	if code != 0 {
		t.Fatalf("code = %d, sortie : %s", code, out.String())
	}
	if len(records) != 2 {
		t.Fatalf("envois = %d, attendu 2", len(records))
	}
	if records[0].providerName != "smtp" {
		t.Errorf("fournisseur = %q, attendu smtp", records[0].providerName)
	}
	welcome, notif := records[0].msg, records[1].msg
	if welcome.MessageType != "subscriber.welcome" || notif.MessageType != "service.transactional" {
		t.Errorf("types = %q / %q", welcome.MessageType, notif.MessageType)
	}
	for _, rec := range records {
		if rec.msg.To != "moi@example.test" {
			t.Errorf("To = %q", rec.msg.To)
		}
		if rec.msg.From != "noreply@qoe.fi" {
			t.Errorf("From = %q, attendu noreply@qoe.fi", rec.msg.From)
		}
		if strings.TrimSpace(rec.msg.HTML) == "" || strings.TrimSpace(rec.msg.Text) == "" {
			t.Errorf("message vide: %+v", rec.msg)
		}
	}
	if !strings.Contains(out.String(), "2 e-mail(s)") || !strings.Contains(out.String(), "SMTP local 127.0.0.1:1025") {
		t.Errorf("sortie inattendue : %s", out.String())
	}
}

func TestRunKindFilterAndOptions(t *testing.T) {
	cases := []struct {
		name      string
		args      []string
		env       map[string]string
		wantCount int
		wantType  string
		wantFrom  string
	}{
		{
			name:      "bienvenue seul",
			args:      []string{"-to", "moi@example.test", "-kind", "welcome"},
			env:       map[string]string{"EMAIL_FROM": "env@test.local"},
			wantCount: 1,
			wantType:  "subscriber.welcome",
			wantFrom:  "env@test.local",
		},
		{
			name:      "notification seule via argument positionnel",
			args:      []string{"-kind=notification", "-from=Nom <flag@test.local>", "moi@example.test"},
			env:       map[string]string{},
			wantCount: 1,
			wantType:  "service.transactional",
			wantFrom:  "Nom <flag@test.local>",
		},
		{
			name:      "expéditeur et ports personnalisés",
			args:      []string{"--to=moi@example.test"},
			env:       map[string]string{"SMTP_PORT": "2525", "EMAIL_FROM": "env@test.local"},
			wantCount: 2,
			wantFrom:  "env@test.local",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var records []sentRecord
			var out bytes.Buffer
			code := run(tc.args, fakeEnv(tc.env), captureSend(&records, nil), &out)
			if code != 0 {
				t.Fatalf("code = %d, sortie : %s", code, out.String())
			}
			if len(records) != tc.wantCount {
				t.Fatalf("envois = %d, attendu %d", len(records), tc.wantCount)
			}
			for _, rec := range records {
				if tc.wantType != "" && rec.msg.MessageType != tc.wantType {
					t.Errorf("type = %q, attendu %q", rec.msg.MessageType, tc.wantType)
				}
				if rec.msg.From != tc.wantFrom {
					t.Errorf("From = %q, attendu %q", rec.msg.From, tc.wantFrom)
				}
				if rec.msg.To != "moi@example.test" {
					t.Errorf("To = %q", rec.msg.To)
				}
			}
		})
	}
}

func TestRunRejectsInvalidInput(t *testing.T) {
	cases := []struct {
		name     string
		args     []string
		env      map[string]string
		contains string
	}{
		{"adresse manquante", nil, nil, "Adresse destinataire manquante"},
		{"adresse invalide", []string{"--to=pas-une-adresse"}, nil, "invalide"},
		{"domaine incomplet", []string{"--to=moi@localhost"}, nil, "invalide"},
		{"type inconnu", []string{"--to=moi@example.test", "--kind=autre"}, nil, "Type d'e-mail invalide"},
		{"expéditeur invalide", []string{"--to=moi@example.test", "--from=<>"}, nil, "Expéditeur invalide"},
		{"option inconnue", []string{"--inconnue"}, nil, "Options invalides"},
		{"port smtp invalide", []string{"--to=moi@example.test"}, map[string]string{"SMTP_PORT": "abc"}, "SMTP_PORT invalide"},
		{"fournisseur inconnu", []string{"--to=moi@example.test"}, map[string]string{"EMAIL_PROVIDER": "inconnu"}, "inconnu"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var records []sentRecord
			var out bytes.Buffer
			code := run(tc.args, fakeEnv(tc.env), captureSend(&records, nil), &out)
			if code == 0 {
				t.Fatalf("code = 0, attendu échec ; sortie : %s", out.String())
			}
			if len(records) != 0 {
				t.Fatalf("aucun envoi attendu, reçu %d", len(records))
			}
			if !strings.Contains(out.String(), tc.contains) {
				t.Errorf("sortie %q ne contient pas %q", out.String(), tc.contains)
			}
		})
	}
}

func TestRunRemoteProviderGuard(t *testing.T) {
	t.Run("resend refusé sans autorisation explicite", func(t *testing.T) {
		var records []sentRecord
		var out bytes.Buffer
		code := run([]string{"--to=moi@example.test"}, fakeEnv(map[string]string{
			"EMAIL_PROVIDER": "resend",
			"RESEND_API_KEY": "re_test",
		}), captureSend(&records, nil), &out)
		if code != 1 || len(records) != 0 {
			t.Fatalf("code=%d envois=%d, attendu refus", code, len(records))
		}
		if !strings.Contains(out.String(), "EMAIL_TEST_ALLOW_REMOTE=1") {
			t.Errorf("sortie : %s", out.String())
		}
	})
	t.Run("resend autorisé avec drapeau", func(t *testing.T) {
		var records []sentRecord
		var out bytes.Buffer
		code := run([]string{"--to=moi@example.test"}, fakeEnv(map[string]string{
			"EMAIL_PROVIDER":          "resend",
			"RESEND_API_KEY":          "re_test",
			"EMAIL_TEST_ALLOW_REMOTE": "1",
		}), captureSend(&records, nil), &out)
		if code != 0 || len(records) != 2 {
			t.Fatalf("code=%d envois=%d, sortie : %s", code, len(records), out.String())
		}
		if records[0].providerName != "resend" {
			t.Errorf("fournisseur = %q, attendu resend", records[0].providerName)
		}
	})
	t.Run("smtp distant refusé sans drapeau", func(t *testing.T) {
		var records []sentRecord
		var out bytes.Buffer
		code := run([]string{"--to=moi@example.test"}, fakeEnv(map[string]string{
			"SMTP_HOST": "smtp.example.com",
		}), captureSend(&records, nil), &out)
		if code != 1 || len(records) != 0 {
			t.Fatalf("code=%d envois=%d, attendu refus", code, len(records))
		}
		if !strings.Contains(out.String(), "EMAIL_TEST_ALLOW_REMOTE=1") {
			t.Errorf("sortie : %s", out.String())
		}
	})
	t.Run("smtp distant autorisé avec drapeau", func(t *testing.T) {
		var records []sentRecord
		var out bytes.Buffer
		code := run([]string{"--to=moi@example.test"}, fakeEnv(map[string]string{
			"SMTP_HOST":               "smtp.example.com",
			"SMTP_PORT":               "587",
			"EMAIL_TEST_ALLOW_REMOTE": "1",
		}), captureSend(&records, nil), &out)
		if code != 0 || len(records) != 2 {
			t.Fatalf("code=%d envois=%d, sortie : %s", code, len(records), out.String())
		}
		if !strings.Contains(out.String(), "SMTP local smtp.example.com:587") {
			t.Errorf("sortie : %s", out.String())
		}
	})
}

func TestRunSendErrorIsReported(t *testing.T) {
	var records []sentRecord
	var out bytes.Buffer
	code := run([]string{"--to=moi@example.test"}, fakeEnv(map[string]string{}),
		captureSend(&records, context.DeadlineExceeded), &out)
	if code != 1 {
		t.Fatalf("code = %d, attendu 1", code)
	}
	if !strings.Contains(out.String(), "Échec de l'envoi") {
		t.Errorf("sortie : %s", out.String())
	}
}
