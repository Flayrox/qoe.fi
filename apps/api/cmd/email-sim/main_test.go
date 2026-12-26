package main

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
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

func TestRunSendsAllScenariosToOwnRecipients(t *testing.T) {
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "sim-test-secret")
	var records []sentRecord
	var out bytes.Buffer
	reportPath := filepath.Join(t.TempDir(), "report.json")
	code := run([]string{"--report=" + reportPath}, fakeEnv(map[string]string{
		"EMAIL_SIM_TO": "moi@example.test, moi@example.test,autre@example.test",
	}), captureSend(&records, nil), &out, "")
	if code != 0 {
		t.Fatalf("code = %d, sortie : %s", code, out.String())
	}
	// 8 scénarios × 2 destinataires uniques (doublon dédupliqué).
	if len(records) != 16 {
		t.Fatalf("envois = %d, attendu 16", len(records))
	}
	seenTo := map[string]bool{}
	for _, rec := range records {
		if rec.providerName != "smtp" {
			t.Errorf("fournisseur = %q, attendu smtp", rec.providerName)
		}
		if rec.msg.To != "moi@example.test" && rec.msg.To != "autre@example.test" {
			t.Errorf("destinataire hors liste : %q", rec.msg.To)
		}
		seenTo[rec.msg.To] = true
		if strings.TrimSpace(rec.msg.HTML) == "" || strings.TrimSpace(rec.msg.Text) == "" {
			t.Errorf("message vide : %+v", rec.msg)
		}
	}
	if !seenTo["moi@example.test"] || !seenTo["autre@example.test"] {
		t.Errorf("destinataires manquants : %v", seenTo)
	}
	if !strings.Contains(out.String(), "2 destinataire(s)") || !strings.Contains(out.String(), "16 message(s)") {
		t.Errorf("sortie inattendue : %s", out.String())
	}

	data, err := os.ReadFile(reportPath)
	if err != nil {
		t.Fatalf("rapport illisible : %v", err)
	}
	var rep report
	if err := json.Unmarshal(data, &rep); err != nil {
		t.Fatalf("JSON invalide : %v", err)
	}
	if rep.Total != 16 || rep.Sent != 16 || rep.Failed != 0 {
		t.Errorf("rapport = %+v", rep)
	}
	if len(rep.Entries) != 16 || len(rep.Recipients) != 2 {
		t.Errorf("entrées = %d, destinataires = %d", len(rep.Entries), len(rep.Recipients))
	}
}

func TestRunOnlyFilterAndDryRun(t *testing.T) {
	var records []sentRecord
	var out bytes.Buffer
	code := run([]string{"--only=signup-welcome,notification", "--dry-run", "--report=" + filepath.Join(t.TempDir(), "r.json")},
		fakeEnv(map[string]string{"EMAIL_SIM_TO": "moi@example.test"}), captureSend(&records, nil), &out, "")
	if code != 0 {
		t.Fatalf("code = %d, sortie : %s", code, out.String())
	}
	if len(records) != 0 {
		t.Fatalf("dry-run ne doit rien envoyer, reçu %d", len(records))
	}
	if !strings.Contains(out.String(), "2 message(s)") || !strings.Contains(out.String(), "dry-run") {
		t.Errorf("sortie : %s", out.String())
	}

	var out2 bytes.Buffer
	code = run([]string{"--list"}, fakeEnv(map[string]string{}), captureSend(&records, nil), &out2, "")
	if code != 0 || !strings.Contains(out2.String(), "hard-bounce-simulated") {
		t.Errorf("--list : code=%d sortie=%s", code, out2.String())
	}
}

func TestRunRefusesUnsafeInputs(t *testing.T) {
	cases := []struct {
		name     string
		args     []string
		env      map[string]string
		contains string
	}{
		{"sans EMAIL_SIM_TO", nil, map[string]string{}, "EMAIL_SIM_TO absent"},
		{"adresse invalide", nil, map[string]string{"EMAIL_SIM_TO": "pas-une-adresse"}, "invalide"},
		{"trop de destinataires", nil, map[string]string{"EMAIL_SIM_TO": "a@example.test,b@example.test,c@example.test,d@example.test"}, "trop de destinataires"},
		{"scénario inconnu", []string{"--only=nope"}, map[string]string{"EMAIL_SIM_TO": "moi@example.test"}, "Scénario inconnu"},
		{"smtp distant sans drapeau", nil, map[string]string{"EMAIL_SIM_TO": "moi@example.test", "SMTP_HOST": "mail.qoe.fi"}, "EMAIL_SIM_ALLOW_REMOTE=1"},
		{"resend sans drapeau", nil, map[string]string{"EMAIL_SIM_TO": "moi@example.test", "EMAIL_PROVIDER": "resend", "RESEND_API_KEY": "re_test"}, "EMAIL_SIM_ALLOW_REMOTE=1"},
		{"volume dépassé", nil, map[string]string{"EMAIL_SIM_TO": "moi@example.test", "EMAIL_SIM_MAX": "3"}, "Volume refusé"},
		{"plafond dur dépassé", nil, map[string]string{"EMAIL_SIM_TO": "moi@example.test", "EMAIL_SIM_MAX": "51"}, "plafond dur"},
		{"option inconnue", []string{"--inconnue"}, map[string]string{"EMAIL_SIM_TO": "moi@example.test"}, "Options invalides"},
		{"email max invalide", nil, map[string]string{"EMAIL_SIM_TO": "moi@example.test", "EMAIL_SIM_MAX": "abc"}, "EMAIL_SIM_MAX invalide"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var records []sentRecord
			var out bytes.Buffer
			code := run(tc.args, fakeEnv(tc.env), captureSend(&records, nil), &out, "")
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

func TestRunRemoteSmtpAllowedWithFlag(t *testing.T) {
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "sim-test-secret")
	var records []sentRecord
	var out bytes.Buffer
	code := run([]string{"--only=signup-welcome", "--report=" + filepath.Join(t.TempDir(), "r.json")},
		fakeEnv(map[string]string{
			"EMAIL_SIM_TO":            "moi@example.test",
			"SMTP_HOST":               "mail.qoe.fi",
			"SMTP_PORT":               "465",
			"SMTP_SECURE":             "true",
			"EMAIL_SIM_ALLOW_REMOTE":  "1",
			"EMAIL_BOUNCE_FROM":       "bounce@send.qoe.fi",
		}), captureSend(&records, nil), &out, "")
	if code != 0 {
		t.Fatalf("code = %d, sortie : %s", code, out.String())
	}
	if len(records) != 1 {
		t.Fatalf("envois = %d, attendu 1", len(records))
	}
	if !strings.Contains(out.String(), "SMTP distant mail.qoe.fi:465") {
		t.Errorf("sortie : %s", out.String())
	}
}

func TestRunSendErrorIsReported(t *testing.T) {
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "sim-test-secret")
	var records []sentRecord
	var out bytes.Buffer
	code := run([]string{"--only=signup-welcome", "--report=" + filepath.Join(t.TempDir(), "r.json")},
		fakeEnv(map[string]string{"EMAIL_SIM_TO": "moi@example.test"}),
		captureSend(&records, context.DeadlineExceeded), &out, "")
	if code != 1 {
		t.Fatalf("code = %d, attendu 1", code)
	}
	if !strings.Contains(out.String(), "FAILED") && !strings.Contains(out.String(), "✗") {
		t.Errorf("sortie : %s", out.String())
	}
	if !strings.Contains(out.String(), "1 échec(s)") {
		t.Errorf("sortie : %s", out.String())
	}
}
