package workers

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/mail"
	"strings"
	"testing"
)

func TestBuildGoMailMessage_ReplyToBounceAutoSubmittedAndTextFallback(t *testing.T) {
	cfg := SMTPConfig{
		From:       "noreply@qoe.fi",
		ReplyTo:    "support@qoe.fi",
		BounceFrom: "bounce@send.qoe.fi",
	}
	msg := EmailMessage{
		From:        "La Gazette <news@send.qoe.fi>",
		To:          "reader@example.com",
		Subject:     "Édition",
		HTML:        `<h1>Bonjour</h1><p>Voici <a href="https://qoe.fi/p/42">l'article</a>.</p>`,
		ListID:      "la-gazette.qoe.fi",
		MessageType: "newsletter.article_published",
		IsBulk:      true,
	}

	headerFrom, envelopeFrom := resolveSenderAddresses(cfg, msg.From)
	if headerFrom != msg.From {
		t.Errorf("headerFrom = %q, attendu %q", headerFrom, msg.From)
	}
	if envelopeFrom != "bounce@send.qoe.fi" {
		t.Errorf("envelopeFrom = %q, attendu bounce@send.qoe.fi", envelopeFrom)
	}
	if domain := senderDomain(msg.From); domain != "send.qoe.fi" {
		t.Errorf("senderDomain = %q, attendu send.qoe.fi", domain)
	}

	built, err := buildGoMailMessage(cfg, msg)
	if err != nil {
		t.Fatalf("buildGoMailMessage: %v", err)
	}
	var buf bytes.Buffer
	if _, err := built.WriteTo(&buf); err != nil {
		t.Fatalf("WriteTo: %v", err)
	}
	raw := buf.String()

	parsed, err := mail.ReadMessage(strings.NewReader(raw))
	if err != nil {
		t.Fatalf("mail.ReadMessage: %v", err)
	}
	replyAddr, err := mail.ParseAddress(parsed.Header.Get("Reply-To"))
	if err != nil || replyAddr.Address != "support@qoe.fi" {
		t.Errorf("Reply-To = %q, attendu support@qoe.fi", parsed.Header.Get("Reply-To"))
	}
	if got := parsed.Header.Get("Auto-Submitted"); got != "auto-generated" {
		t.Errorf("Auto-Submitted = %q", got)
	}
	if got := parsed.Header.Get("Precedence"); got != "bulk" {
		t.Errorf("Precedence = %q", got)
	}
	if got := parsed.Header.Get("Message-ID"); !strings.HasSuffix(got, "@send.qoe.fi>") {
		t.Errorf("Message-ID = %q, domaine send.qoe.fi attendu", got)
	}
	if got := parsed.Header.Get("List-Id"); got != "<la-gazette.qoe.fi>" {
		t.Errorf("List-Id = %q, attendu <la-gazette.qoe.fi> (RFC 2919)", got)
	}
	if got := parsed.Header.Get("X-Mailer"); got != "" {
		t.Errorf("X-Mailer = %q, attendu absent (XM_RANDOM SpamAssassin)", got)
	}
	if !strings.HasPrefix(parsed.Header.Get("Content-Type"), "multipart/alternative;") {
		t.Fatalf("Content-Type = %q, attendu multipart/alternative", parsed.Header.Get("Content-Type"))
	}
	if !strings.Contains(raw, "text/plain") {
		t.Error("partie text/plain absente (fallback texte du HTML)")
	}
	for _, want := range []string{"Bonjour", "https://qoe.fi/p/42"} {
		if !strings.Contains(raw, want) {
			t.Errorf("version texte incomplète: %q absent", want)
		}
	}
}

func TestResendProvider_PayloadHeadersAndErrorBody(t *testing.T) {
	var captured map[string]any
	var authHeader string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		authHeader = r.Header.Get("Authorization")
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &captured)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"id":"re_123"}`))
	}))
	defer srv.Close()

	p := NewResendProvider("re_test_key").WithReplyTo("support@qoe.fi")
	p.apiURL = srv.URL
	err := p.Send(context.Background(), EmailMessage{
		From:            "La Gazette <news@send.qoe.fi>",
		To:              "reader@example.com",
		Subject:         "Sujet\r\nBcc: evil@attacker.com",
		HTML:            `<p>Bonjour <strong>lecteur</strong></p>`,
		ListID:          "la-gazette.qoe.fi",
		RefID:           "ref-1",
		MessageType:     "creator.newsletter",
		ListUnsubscribe: "https://api.qoe.fi/v1/newsletters/unsubscribe?pub=p&email=e&sig=s",
		IsBulk:          true,
	})
	if err != nil {
		t.Fatalf("Send: %v", err)
	}
	if authHeader != "Bearer re_test_key" {
		t.Errorf("Authorization = %q", authHeader)
	}
	if captured["reply_to"] != "support@qoe.fi" {
		t.Errorf("reply_to = %v", captured["reply_to"])
	}
	if captured["subject"] != "Sujet Bcc: evil@attacker.com" {
		t.Errorf("subject non assaini = %v", captured["subject"])
	}
	text, _ := captured["text"].(string)
	if !strings.Contains(text, "Bonjour lecteur") {
		t.Errorf("text fallback = %q", text)
	}
	headers, _ := captured["headers"].(map[string]any)
	if headers["List-Id"] != "<la-gazette.qoe.fi>" || headers["X-Entity-Ref-ID"] != "ref-1" || headers["X-Qoefi-Message-Type"] != "creator.newsletter" {
		t.Errorf("headers identité = %v", headers)
	}
	unsubHeader, _ := headers["List-Unsubscribe"].(string)
	if !strings.HasPrefix(unsubHeader, "<https://api.qoe.fi/v1/newsletters/unsubscribe?pub=p&email=e&sig=s>") {
		t.Errorf("List-Unsubscribe = %v", headers["List-Unsubscribe"])
	}
	// Adresse mailto de secours : la désinscription reste possible si l'API tombe.
	if !strings.Contains(unsubHeader, "<mailto:unsubscribe@qoe.fi?subject=unsubscribe+e>") {
		t.Errorf("List-Unsubscribe sans mailto de secours = %v", unsubHeader)
	}
	if headers["List-Unsubscribe-Post"] != "List-Unsubscribe=One-Click" {
		t.Errorf("List-Unsubscribe-Post = %v", headers["List-Unsubscribe-Post"])
	}
	if headers["Precedence"] != "bulk" {
		t.Errorf("Precedence = %v", headers["Precedence"])
	}
	if headers["Auto-Submitted"] != "auto-generated" {
		t.Errorf("Auto-Submitted = %v", headers["Auto-Submitted"])
	}

	// Erreur API : le corps de réponse est repris pour diagnostiquer (From non vérifié, etc.).
	errSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnprocessableEntity)
		_, _ = w.Write([]byte(`{"message":"The qoe.fi domain is not verified"}`))
	}))
	defer errSrv.Close()
	p.apiURL = errSrv.URL
	err = p.Send(context.Background(), EmailMessage{From: "a@qoe.fi", To: "b@example.com", Subject: "x", HTML: "<p>x</p>"})
	if err == nil {
		t.Fatal("attendu une erreur 422")
	}
	if !strings.Contains(err.Error(), "422") || !strings.Contains(err.Error(), "not verified") {
		t.Errorf("erreur Resend = %v (corps de réponse attendu)", err)
	}
}

func TestNewEmailProvider_DefaultReplyTo(t *testing.T) {
	t.Setenv("EMAIL_REPLY_TO", "")
	p := NewEmailProvider(EmailProviderConfig{Provider: "resend", ResendAPIKey: "re_key"})
	rp, ok := p.(*ResendProvider)
	if !ok {
		t.Fatalf("provider = %T, attendu *ResendProvider", p)
	}
	if rp.replyTo != DefaultReplyTo {
		t.Errorf("replyTo = %q, attendu %q", rp.replyTo, DefaultReplyTo)
	}
}
