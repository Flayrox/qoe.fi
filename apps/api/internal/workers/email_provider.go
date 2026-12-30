package workers

// =====================================================================
// 📧 EmailProvider — contrat d'envoi d'emails du worker (SMTP ou Resend)
// =====================================================================
// Le worker draine la boîte d'envoi (NotificationDelivery, channel EMAIL)
// via un EmailProvider injecté (usuellement enveloppé dans comms.Gateway).
// Le fournisseur est choisi par EMAIL_PROVIDER :
//   - "smtp"   → relais SMTP (Stalwart local, Hostinger, SendGrid…), via go-mail
//   - "resend" → API Resend (RESEND_API_KEY)
// Aucune valeur sensible dans Git : tout passe par l'environnement du worker.

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/mail"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/qoefi/api/internal/comms"
	gomail "github.com/wneessen/go-mail"
)

// EmailMessage est un alias sur comms.Message (type unifié Go).
type EmailMessage = comms.Message

// EmailProvider est un alias sur comms.Transport (implémenté par SMTPProvider,
// ResendProvider et comms.Gateway).
type EmailProvider = comms.Transport

// ─────────────────────────────────────────────────────────────────────
// SMTP (self-hosté : Stalwart local, relais Hostinger, SMTP de n'importe quel
// fournisseur compatible — ports 25, 587 STARTTLS ou 465 TLS implicite).
// ─────────────────────────────────────────────────────────────────────

// SMTPConfig configure un relais SMTP.
type SMTPConfig struct {
	Host   string
	Port   int
	User   string
	Pass   string
	From   string
	Secure bool // true = TLS implicite (port 465) ; false = STARTTLS si dispo (587/25)
	// ReplyTo est l'adresse de réponse par défaut quand le message n'en fixe
	// pas (ex. support@qoe.fi).
	ReplyTo string
	// BounceFrom est l'adresse d'enveloppe (Return-Path / MAIL FROM) dédiée
	// aux retours, ex. bounce@send.qoe.fi. Vide = adresse du From.
	BounceFrom string
}

type SMTPProvider struct {
	cfg SMTPConfig
}

func NewSMTPProvider(cfg SMTPConfig) *SMTPProvider {
	return &SMTPProvider{cfg: cfg}
}

func (p *SMTPProvider) Name() string { return "smtp" }

func (p *SMTPProvider) Send(ctx context.Context, msg EmailMessage) error {
	m, err := buildGoMailMessage(p.cfg, msg)
	if err != nil {
		return err
	}

	client, err := gomail.NewClient(p.cfg.Host, p.clientOptions()...)
	if err != nil {
		return fmt.Errorf("smtp: client %s: %w", smtpAddr(p.cfg), err)
	}

	if err := client.DialAndSendWithContext(ctx, m); err != nil {
		return fmt.Errorf("smtp: %s: %w", smtpAddr(p.cfg), err)
	}
	return nil
}

func (p *SMTPProvider) clientOptions() []gomail.Option {
	port := p.cfg.Port
	if port == 0 {
		if p.cfg.Secure {
			port = 465
		} else {
			port = 587
		}
	}

	opts := []gomail.Option{
		gomail.WithPort(port),
		gomail.WithTimeout(15 * time.Second),
	}

	if p.cfg.User != "" {
		opts = append(opts,
			gomail.WithSMTPAuth(gomail.SMTPAuthPlain),
			gomail.WithUsername(p.cfg.User),
			gomail.WithPassword(p.cfg.Pass),
		)
	}

	switch {
	case p.cfg.Secure:
		opts = append(opts, gomail.WithSSL(), gomail.WithTLSPolicy(gomail.TLSMandatory))
		if isLoopbackOrDockerHost(p.cfg.Host) {
			opts = append(opts, gomail.WithTLSConfig(&tls.Config{
				ServerName:         p.cfg.Host,
				InsecureSkipVerify: true,
			}))
		}
	case p.cfg.User == "" && !p.cfg.Secure:
		// Relais local sans AUTH (ex: pnpm mail:dev sur 127.0.0.1:1025) : aucun TLS requis.
		opts = append(opts, gomail.WithTLSPolicy(gomail.NoTLS))
	case isLoopbackOrDockerHost(p.cfg.Host):
		// Sur les liaisons locales/bridge docker, le certificat TLS du serveur mail
		// porte souvent le nom de domaine public (ex. mail.qoe.fi).
		opts = append(opts,
			gomail.WithTLSPolicy(gomail.TLSOpportunistic),
			gomail.WithTLSConfig(&tls.Config{
				ServerName:         p.cfg.Host,
				InsecureSkipVerify: true,
			}),
		)
	default:
		opts = append(opts, gomail.WithTLSPolicy(gomail.TLSMandatory))
	}

	return opts
}

func isLoopbackOrDockerHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	return h == "host.docker.internal" || h == "localhost" || h == "127.0.0.1"
}

func smtpAddr(cfg SMTPConfig) string {
	port := cfg.Port
	if port == 0 {
		if cfg.Secure {
			port = 465
		} else {
			port = 587
		}
	}
	return net.JoinHostPort(cfg.Host, fmt.Sprintf("%d", port))
}

func resolveSenderAddresses(cfg SMTPConfig, rawFrom string) (headerFrom, envelopeFrom string) {
	from := strings.TrimSpace(rawFrom)
	envelopeFrom = cleanEnvelopeAddress(from)
	headerFrom = from
	if envelopeFrom == "" {
		envelopeFrom = cleanEnvelopeAddress(cfg.From)
		if envelopeFrom == "" {
			envelopeFrom = cleanEnvelopeAddress(cfg.User)
		}
		if envelopeFrom == "" {
			envelopeFrom = "noreply@qoe.fi"
		}

		// Si msg.From était incomplet (ex: "Nom <>" ou juste "Nom"),
		// on reformate From avec l'adresse d'enveloppe résolue pour l'en-tête RFC 5322.
		display := SanitizeHeaderValue(from)
		if start := strings.LastIndex(display, "<"); start != -1 {
			display = strings.TrimSpace(display[:start])
		}
		if display != "" {
			headerFrom = fmt.Sprintf("%s <%s>", display, envelopeFrom)
		} else {
			headerFrom = envelopeFrom
		}
	}
	// Adresse de retour (Return-Path) dédiée aux rebonds : le From affiché
	// garde le nom du média, l'enveloppe porte le sous-domaine d'envoi.
	if bounce := cleanEnvelopeAddress(cfg.BounceFrom); bounce != "" {
		envelopeFrom = bounce
	}
	return headerFrom, envelopeFrom
}

// withMailtoUnsubscribe complète l'en-tête List-Unsubscribe par une adresse
// mailto de secours (RFC 2369) : si l'API de désinscription est en panne ou
// en redéploiement, le lecteur peut quand même demander sa désinscription.
// La boîte unsubscribe@qoe.fi est traitée côté support/Stalwart (documenté
// dans docs/EMAIL-ADMIN.md) ; l'URL signée reste le canal principal 1 clic.
func withMailtoUnsubscribe(v string) string {
	v = strings.TrimSpace(v)
	if v == "" || strings.Contains(strings.ToLower(v), "mailto:") {
		return v
	}
	target := "unsubscribe@qoe.fi?subject=unsubscribe"
	first := strings.Trim(strings.Split(v, ",")[0], "<> ")
	if u, err := url.Parse(first); err == nil {
		if e := strings.TrimSpace(u.Query().Get("email")); e != "" {
			target = "unsubscribe@qoe.fi?subject=" + url.QueryEscape("unsubscribe "+e)
		}
	}
	if strings.HasPrefix(v, "<") {
		return v + ", <mailto:" + target + ">"
	}
	return "<" + v + ">, <mailto:" + target + ">"
}

func cleanEnvelopeAddress(addr string) string {
	if parsed, err := mail.ParseAddress(addr); err == nil && parsed.Address != "" {
		return strings.TrimSpace(parsed.Address)
	}
	addr = strings.TrimSpace(addr)
	if start := strings.LastIndex(addr, "<"); start != -1 {
		if end := strings.LastIndex(addr, ">"); end > start {
			extracted := strings.TrimSpace(addr[start+1 : end])
			if strings.Contains(extracted, "@") {
				return extracted
			}
			return ""
		}
	}
	if strings.Contains(addr, "@") && !strings.ContainsAny(addr, "<> \t\r\n") {
		return addr
	}
	return ""
}

// listIDHeader met l'identifiant de liste au format RFC 2919 : un msg-id
// entre chevrons (« <p-xxxx.send.qoe.fi> »). Les chevrons ne sont ajoutés
// qu'une fois si l'appelant les a déjà fournis.
func listIDHeader(raw string) string {
	id := strings.TrimSpace(SanitizeHeaderValue(raw))
	if id == "" {
		return ""
	}
	if strings.HasPrefix(id, "<") && strings.HasSuffix(id, ">") {
		return id
	}
	return "<" + strings.Trim(id, "<>") + ">"
}

// SanitizeHeaderValue élimine les caractères \r, \n et les caractères de contrôle
// ASCII non imprimables pour prévenir toute attaque par injection d'en-têtes CRLF
// ou découpage d'en-tête SMTP (SMTP header splitting).
func SanitizeHeaderValue(val string) string {
	var b strings.Builder
	b.Grow(len(val))
	prevSpace := false
	for _, r := range val {
		if r == '\r' || r == '\n' || (r < 32 && r != '\t') || r == 127 {
			if !prevSpace {
				b.WriteRune(' ')
				prevSpace = true
			}
			continue
		}
		if r == ' ' || r == '\t' {
			if !prevSpace {
				b.WriteRune(' ')
				prevSpace = true
			}
			continue
		}
		b.WriteRune(r)
		prevSpace = false
	}
	return strings.TrimSpace(b.String())
}

// buildGoMailMessage compose le message RFC 5322/MIME via github.com/wneessen/go-mail :
// replis RFC 2047 automatiques sur les longs en-têtes UTF-8 (R28) et multipart/alternative
// quoted-printable (lignes ≤ 76 caractères).
func buildGoMailMessage(cfg SMTPConfig, msg EmailMessage) (*gomail.Msg, error) {
	headerFrom, envelopeFrom := resolveSenderAddresses(cfg, msg.From)
	envelopeTo := cleanEnvelopeAddress(SanitizeHeaderValue(msg.To))
	if envelopeTo == "" {
		return nil, fmt.Errorf("smtp: destinataire invalide (%q)", msg.To)
	}

	m := gomail.NewMsg(gomail.WithNoDefaultUserAgent())
	m.SetCharset(gomail.CharsetUTF8)
	m.SetEncoding(gomail.EncodingQP)
	m.SetMessageIDWithValue(fmt.Sprintf("%s@%s", messageID(), senderDomain(headerFrom)))
	m.SetDate()
	// Pas de X-Mailer : SpamAssassin note XM_RANDOM (+2,5) sur une valeur
	// d'agent peu banale comme « qoe-worker » (mesuré sur mail-tester le
	// 2026-12-30), et l'en-tête n'apporte rien aux filtres.
	// Message automatique (RFC 3834) : évite les réponses de vacances et
	// signale aux filtres qu'aucune interaction humaine n'est attendue.
	m.SetGenHeader("Auto-Submitted", "auto-generated")

	if err := m.From(SanitizeHeaderValue(headerFrom)); err != nil {
		return nil, fmt.Errorf("smtp: expéditeur invalide (%q): %w", headerFrom, err)
	}
	if err := m.EnvelopeFrom(envelopeFrom); err != nil {
		return nil, fmt.Errorf("smtp: envelope-from invalide (%q): %w", envelopeFrom, err)
	}
	if err := m.To(SanitizeHeaderValue(msg.To)); err != nil {
		return nil, fmt.Errorf("smtp: destinataire invalide (%q): %w", msg.To, err)
	}

	m.Subject(SanitizeHeaderValue(msg.Subject))

	replyTo := strings.TrimSpace(msg.ReplyTo)
	if replyTo == "" && cleanEnvelopeAddress(cfg.ReplyTo) != "" {
		replyTo = strings.TrimSpace(cfg.ReplyTo)
	}
	if replyTo != "" {
		if err := m.ReplyTo(SanitizeHeaderValue(replyTo)); err != nil {
			return nil, fmt.Errorf("smtp: reply-to invalide (%q): %w", replyTo, err)
		}
	}
	if id := listIDHeader(msg.ListID); id != "" {
		m.SetGenHeader("List-Id", id)
	}
	if strings.TrimSpace(msg.RefID) != "" {
		m.SetGenHeader("X-Entity-Ref-ID", SanitizeHeaderValue(msg.RefID))
	}
	if strings.TrimSpace(msg.MessageType) != "" {
		m.SetGenHeader("X-Qoefi-Message-Type", SanitizeHeaderValue(msg.MessageType))
	}
	if strings.TrimSpace(msg.ListUnsubscribe) != "" {
		// URL signée + adresse mailto de secours : si l'API est indisponible,
		// le lecteur garde un moyen de se désinscrire (boîte unsubscribe@qoe.fi).
		cleanUnsub := withMailtoUnsubscribe(SanitizeHeaderValue(msg.ListUnsubscribe))
		m.SetListUnsubscribe(cleanUnsub)
		m.SetListUnsubscribePost()
	}
	if msg.IsBulk {
		m.SetBulk()
	}

	rawText := msg.Text
	if strings.TrimSpace(rawText) == "" && strings.TrimSpace(msg.HTML) != "" {
		// Version texte dérivée du HTML : aucun email HTML nu ne part sans
		// alternative lisible (délivrabilité + accessibilité).
		rawText = comms.HTMLToText(msg.HTML)
	}
	textBody := strings.ReplaceAll(rawText, "\r\n", "\n")
	htmlBody := strings.ReplaceAll(msg.HTML, "\r\n", "\n")
	switch {
	case strings.TrimSpace(textBody) != "" && strings.TrimSpace(htmlBody) != "":
		m.SetBodyString(gomail.TypeTextPlain, textBody)
		m.AddAlternativeString(gomail.TypeTextHTML, htmlBody)
	case strings.TrimSpace(textBody) != "":
		m.SetBodyString(gomail.TypeTextPlain, textBody)
	default:
		m.SetBodyString(gomail.TypeTextHTML, htmlBody)
	}

	return m, nil
}

// renderSMTPMessage sérialise le message RFC 5322 complet (utilisé dans les tests).
func renderSMTPMessage(from string, msg EmailMessage) (string, error) {
	if msg.From == "" {
		msg.From = from
	}
	m, err := buildGoMailMessage(SMTPConfig{From: from}, msg)
	if err != nil {
		return "", err
	}
	var buf bytes.Buffer
	if _, err := m.WriteTo(&buf); err != nil {
		return "", err
	}
	return buf.String(), nil
}

// senderDomain extrait le domaine de l'adresse expéditrice pour aligner
// l'en-tête Message-ID sur le domaine d'envoi (repli qoe.fi).
func senderDomain(from string) string {
	addr := cleanEnvelopeAddress(from)
	if at := strings.LastIndex(addr, "@"); at != -1 && at < len(addr)-1 {
		domain := strings.ToLower(strings.TrimSpace(addr[at+1:]))
		if strings.Contains(domain, ".") && !strings.ContainsAny(domain, " \t\r\n<>") {
			return domain
		}
	}
	return "qoe.fi"
}

// messageID génère un identifiant unique pour l'en-tête Message-ID.
func messageID() string {
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// ─────────────────────────────────────────────────────────────────────
// Resend (API HTTP — alternative cloud au SMTP self-hosté)
// ─────────────────────────────────────────────────────────────────────

type ResendProvider struct {
	apiKey  string
	apiURL  string
	replyTo string
}

func NewResendProvider(apiKey string) *ResendProvider {
	return &ResendProvider{apiKey: apiKey, apiURL: "https://api.resend.com/emails"}
}

// WithReplyTo fixe l'adresse de réponse par défaut (quand le message n'en
// porte pas).
func (p *ResendProvider) WithReplyTo(replyTo string) *ResendProvider {
	p.replyTo = strings.TrimSpace(replyTo)
	return p
}

func (p *ResendProvider) Name() string { return "resend" }

func (p *ResendProvider) Send(ctx context.Context, msg EmailMessage) error {
	from := SanitizeHeaderValue(msg.From)
	to := SanitizeHeaderValue(msg.To)
	if from == "" || to == "" {
		return fmt.Errorf("resend: expéditeur ou destinataire vide")
	}
	textBody := msg.Text
	if strings.TrimSpace(textBody) == "" && strings.TrimSpace(msg.HTML) != "" {
		textBody = comms.HTMLToText(msg.HTML)
	}
	payloadMap := map[string]any{
		"from":    from,
		"to":      []string{to},
		"subject": SanitizeHeaderValue(msg.Subject),
		"html":    msg.HTML,
	}
	if strings.TrimSpace(textBody) != "" {
		payloadMap["text"] = textBody
	}
	replyTo := strings.TrimSpace(msg.ReplyTo)
	if replyTo == "" {
		replyTo = p.replyTo
	}
	if replyTo != "" && cleanEnvelopeAddress(replyTo) != "" {
		payloadMap["reply_to"] = SanitizeHeaderValue(replyTo)
	}
	customHeaders := map[string]string{}
	if v := listIDHeader(msg.ListID); v != "" {
		customHeaders["List-Id"] = v
	}
	if v := SanitizeHeaderValue(msg.RefID); v != "" {
		customHeaders["X-Entity-Ref-ID"] = v
	}
	if v := SanitizeHeaderValue(msg.MessageType); v != "" {
		customHeaders["X-Qoefi-Message-Type"] = v
	}
	if v := SanitizeHeaderValue(msg.ListUnsubscribe); v != "" {
		v = withMailtoUnsubscribe(v)
		if !strings.HasPrefix(v, "<") {
			v = "<" + v + ">"
		}
		customHeaders["List-Unsubscribe"] = v
		customHeaders["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
	}
	if msg.IsBulk {
		customHeaders["Precedence"] = "bulk"
	}
	customHeaders["Auto-Submitted"] = "auto-generated"
	if len(customHeaders) > 0 {
		payloadMap["headers"] = customHeaders
	}
	payload, err := json.Marshal(payloadMap)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, "POST", p.apiURL, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+p.apiKey)
	req.Header.Set("Content-Type", "application/json")
	client := &http.Client{Timeout: 20 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("resend: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		detail := strings.TrimSpace(string(body))
		if detail != "" {
			return fmt.Errorf("resend: statut %d: %s", resp.StatusCode, detail)
		}
		return fmt.Errorf("resend: statut %d", resp.StatusCode)
	}
	return nil
}

// ─────────────────────────────────────────────────────────────────────
// Fabrique : switch de fournisseur via EMAIL_PROVIDER
// ─────────────────────────────────────────────────────────────────────

type EmailProviderConfig struct {
	// Provider : "smtp" | "resend" | "" (auto).
	Provider string
	SMTP     SMTPConfig
	// ResendAPIKey pour le fournisseur resend.
	ResendAPIKey string
	// ReplyTo est l'adresse de réponse par défaut (repli EMAIL_REPLY_TO,
	// puis support@qoe.fi).
	ReplyTo string
}

// DefaultReplyTo est l'adresse de réponse utilisée quand rien n'est configuré.
const DefaultReplyTo = "support@qoe.fi"

// NewEmailProvider construit le fournisseur configuré (nil si aucun n'est
// prêt — le drain est alors désactivé proprement).
func NewEmailProvider(cfg EmailProviderConfig) EmailProvider {
	replyTo := strings.TrimSpace(cfg.ReplyTo)
	if replyTo == "" {
		replyTo = strings.TrimSpace(os.Getenv("EMAIL_REPLY_TO"))
	}
	if replyTo == "" {
		replyTo = DefaultReplyTo
	}
	smtpCfg := cfg.SMTP
	if strings.TrimSpace(smtpCfg.ReplyTo) == "" {
		smtpCfg.ReplyTo = replyTo
	}
	if strings.TrimSpace(smtpCfg.BounceFrom) == "" {
		smtpCfg.BounceFrom = strings.TrimSpace(os.Getenv("EMAIL_BOUNCE_FROM"))
	}
	switch strings.ToLower(strings.TrimSpace(cfg.Provider)) {
	case "resend":
		if cfg.ResendAPIKey != "" {
			return NewResendProvider(cfg.ResendAPIKey).WithReplyTo(replyTo)
		}
	case "smtp", "":
		if smtpCfg.Host != "" {
			return NewSMTPProvider(smtpCfg)
		}
	}
	return nil
}
