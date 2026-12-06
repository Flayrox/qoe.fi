package workers

// =====================================================================
// 📬 SMTP de dev — preuve de bout en bout sur le puits local
// =====================================================================
// Le test démarre lui-même scripts/dev-smtp.mjs sur un port libre et un
// répertoire temporaire (Node, aucune dépendance npm), puis vérifie le VRAI
// chemin SMTP (EHLO, MAIL FROM/RCPT TO, DATA) et pas seulement le format du
// message. Aucune variable d'opt-in ni skip : si Node ou le script manque, le
// test échoue avec la cause.
// =====================================================================

import (
	"bytes"
	"context"
	"fmt"
	"mime"
	"net"
	"net/mail"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestSMTPProvider_LocalSink(t *testing.T) {
	repoRoot, err := filepath.Abs(filepath.Join("..", "..", "..", ".."))
	if err != nil {
		t.Fatalf("racine du dépôt: %v", err)
	}
	script := filepath.Join(repoRoot, "scripts", "dev-smtp.mjs")
	if _, err := os.Stat(script); err != nil {
		t.Fatalf("puits SMTP introuvable (%s): %v", script, err)
	}
	if _, err := exec.LookPath("node"); err != nil {
		t.Fatalf("Node requis pour le puits SMTP local : %v", err)
	}

	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("port libre pour le puits SMTP: %v", err)
	}
	port := listener.Addr().(*net.TCPAddr).Port
	if err := listener.Close(); err != nil {
		t.Fatalf("libération du port SMTP: %v", err)
	}

	outbox := t.TempDir()
	cmd := exec.Command("node", script)
	cmd.Dir = repoRoot
	var output bytes.Buffer
	cmd.Stdout = &output
	cmd.Stderr = &output
	cmd.Env = append(os.Environ(),
		"SMTP_DEV_HOST=127.0.0.1",
		fmt.Sprintf("SMTP_DEV_PORT=%d", port),
		"SMTP_DEV_OUTBOX="+outbox,
	)
	if err := cmd.Start(); err != nil {
		t.Fatalf("démarrage du puits SMTP: %v", err)
	}
	t.Cleanup(func() {
		if cmd.Process != nil {
			_ = cmd.Process.Kill()
		}
		_ = cmd.Wait()
	})

	address := fmt.Sprintf("127.0.0.1:%d", port)
	deadline := time.Now().Add(10 * time.Second)
	ready := false
	for time.Now().Before(deadline) {
		conn, dialErr := net.DialTimeout("tcp", address, 100*time.Millisecond)
		if dialErr == nil {
			_ = conn.Close()
			ready = true
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	if !ready {
		if cmd.Process != nil {
			_ = cmd.Process.Kill()
		}
		_ = cmd.Wait()
		t.Fatalf("puits SMTP non prêt sur %s après 10s: %s", address, output.String())
	}

	provider := NewSMTPProvider(SMTPConfig{
		Host: "127.0.0.1",
		Port: port,
		From: "Qoe <noreply@qoe.test>",
		// User vide : relais local sans AUTH (cf. AGENTS.md), donc aucun TLS.
	})

	marker := "sink-" + time.Now().Format("20060102-150405.000000")
	msg := EmailMessage{
		From:    "Qoe <noreply@qoe.test>",
		To:      "lecteur@example.test",
		Subject: "Vérification SMTP R28 avec accents éàç et repli RFC 2047 " + marker,
		HTML:    "<p>Bonjour <strong>lecteur</strong>.</p>",
		Text:    "Bonjour lecteur.",
	}

	if err := provider.Send(context.Background(), msg); err != nil {
		t.Fatalf("envoi SMTP vers le puits: %v", err)
	}

	deadline = time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		entries, err := os.ReadDir(outbox)
		if err != nil {
			t.Fatalf("lecture du puits %s: %v", outbox, err)
		}
		for _, entry := range entries {
			if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".eml") {
				continue
			}
			raw, err := os.ReadFile(filepath.Join(outbox, entry.Name()))
			if err != nil {
				continue
			}
			body := string(raw)
			parsed, err := mail.ReadMessage(strings.NewReader(body))
			if err != nil {
				continue
			}
			// Le sujet est encodé RFC 2047 (=?UTF-8?B?…?=) : on le décode
			// au lieu de chercher le marqueur dans le brut (le premier jet
			// échouait pour cette raison, pas pour un problème d'envoi).
			subject, err := new(mime.WordDecoder).DecodeHeader(parsed.Header.Get("Subject"))
			if err != nil || !strings.Contains(subject, marker) {
				continue
			}
			// Le contenu doit être celui qu'on a envoyé, pas seulement l'enveloppe.
			if !strings.Contains(parsed.Header.Get("To"), "lecteur@example.test") {
				t.Fatalf("message %s : To = %q", entry.Name(), parsed.Header.Get("To"))
			}
			if !strings.Contains(strings.ToLower(body), "bonjour") {
				t.Fatalf("message %s sans corps", entry.Name())
			}
			return
		}
		time.Sleep(200 * time.Millisecond)
	}
	t.Fatalf("aucun .eml contenant %q dans %s après 10s", marker, outbox)
}
