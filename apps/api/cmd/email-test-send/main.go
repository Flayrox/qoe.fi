// =====================================================================
// 📨 email-test-send — envoi réel de deux e-mails de test en local
// =====================================================================
// Envoie à une adresse choisie un e-mail de bienvenue et une notification
// (modèles de production), via la configuration locale de l'environnement :
//
//   pnpm mail:dev                                  # puits SMTP local (127.0.0.1:1025)
//   pnpm email:test -- --to=moi@example.com        # écrit dans .mail-outbox/*.eml
//
// Par défaut : SMTP local 127.0.0.1:1025, sans TLS ni authentification.
// Aucune base, aucune file, aucune API de production n'est contactée.
//
// Garde-fous : un fournisseur distant (EMAIL_PROVIDER=resend ou SMTP_HOST non
// loopback) est refusé sauf EMAIL_TEST_ALLOW_REMOTE=1 explicite. L'outil ne
// lit que l'environnement du shell (jamais les fichiers .env).
// =====================================================================

package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/mail"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/qoefi/api/internal/workers"
)

type sendFunc func(ctx context.Context, provider workers.EmailProvider, msg workers.EmailMessage) error

type options struct {
	to   string
	from string
	kind string
}

func main() {
	os.Exit(run(os.Args[1:], os.Getenv, defaultSend, os.Stdout))
}

func defaultSend(ctx context.Context, provider workers.EmailProvider, msg workers.EmailMessage) error {
	return provider.Send(ctx, msg)
}

func run(args []string, getenv func(string) string, send sendFunc, out io.Writer) int {
	// pnpm peut transmettre le séparateur « -- » tel quel : on le retire pour
	// que les options restent reconnues.
	if len(args) > 0 && args[0] == "--" {
		args = args[1:]
	}

	fs := flag.NewFlagSet("email-test-send", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	var opts options
	fs.StringVar(&opts.to, "to", "", "adresse e-mail destinataire (obligatoire)")
	fs.StringVar(&opts.kind, "kind", "both", "both | welcome | notification")
	fs.StringVar(&opts.from, "from", "", "expéditeur (défaut : EMAIL_FROM puis noreply@qoe.fi)")
	if err := fs.Parse(args); err != nil {
		fmt.Fprintf(out, "Options invalides : %v\n", err)
		printUsage(out)
		return 2
	}
	if opts.to == "" && fs.NArg() > 0 {
		opts.to = fs.Arg(0)
	}
	if opts.to == "" {
		fmt.Fprintln(out, "Adresse destinataire manquante.")
		printUsage(out)
		return 2
	}
	to, err := parseEmailAddress(opts.to)
	if err != nil {
		fmt.Fprintf(out, "Adresse destinataire invalide : %q (%v).\n", opts.to, err)
		return 2
	}
	kind := strings.ToLower(strings.TrimSpace(opts.kind))
	if kind != "both" && kind != "welcome" && kind != "notification" {
		fmt.Fprintf(out, "Type d'e-mail invalide : %q (attendu : both, welcome ou notification).\n", opts.kind)
		return 2
	}
	fromRaw := strings.TrimSpace(opts.from)
	if fromRaw == "" {
		fromRaw = strings.TrimSpace(getenv("EMAIL_FROM"))
	}
	if fromRaw == "" {
		fromRaw = "noreply@qoe.fi"
	}
	from, err := parseSenderAddress(fromRaw)
	if err != nil {
		fmt.Fprintf(out, "Expéditeur invalide : %q (%v).\n", fromRaw, err)
		return 2
	}

	provider, description, err := buildProvider(getenv, from)
	if err != nil {
		fmt.Fprintf(out, "Configuration refusée : %v\n", err)
		return 1
	}

	all := workers.LocalTestEmails(to, from)
	var msgs []workers.EmailMessage
	switch kind {
	case "welcome":
		msgs = all[:1]
	case "notification":
		msgs = all[1:2]
	default:
		msgs = all
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	for _, msg := range msgs {
		label := "Notification"
		if msg.MessageType == "subscriber.welcome" {
			label = "Bienvenue"
		}
		if err := send(ctx, provider, msg); err != nil {
			fmt.Fprintf(out, "Échec de l'envoi — %s vers %s : %v\n", label, to, err)
			return 1
		}
		fmt.Fprintf(out, "✓ %s envoyé à %s — objet : %s\n", label, to, msg.Subject)
	}
	fmt.Fprintf(out, "Terminé : %d e-mail(s) remis via %s, expéditeur %s.\n", len(msgs), description, from)
	if provider.Name() == "smtp" {
		fmt.Fprintln(out, "Astuce : avec `pnpm mail:dev`, les messages sont capturés dans .mail-outbox/*.eml.")
	}
	return 0
}

func printUsage(out io.Writer) {
	fmt.Fprintln(out, "Usage : pnpm email:test -- --to=moi@example.com [--kind=both|welcome|notification] [--from=adresse]")
	fmt.Fprintln(out, "Variables lues : SMTP_HOST (127.0.0.1), SMTP_PORT (1025), SMTP_USER, SMTP_PASS, SMTP_SECURE,")
	fmt.Fprintln(out, "EMAIL_PROVIDER (smtp par défaut ; resend interdit sans EMAIL_TEST_ALLOW_REMOTE=1),")
	fmt.Fprintln(out, "EMAIL_FROM, EMAIL_REPLY_TO, EMAIL_BOUNCE_FROM, RESEND_API_KEY, EMAIL_TEST_ALLOW_REMOTE=1.")
}

func parseEmailAddress(raw string) (string, error) {
	addr, err := mail.ParseAddress(strings.TrimSpace(raw))
	if err != nil {
		return "", errors.New("format attendu : nom@domaine.tld")
	}
	value := strings.TrimSpace(addr.Address)
	at := strings.LastIndex(value, "@")
	if at <= 0 || at == len(value)-1 {
		return "", errors.New("adresse sans domaine")
	}
	if !strings.Contains(value[at+1:], ".") {
		return "", errors.New("domaine incomplet")
	}
	return value, nil
}

// parseSenderAddress accepte « adresse@domaine » ou « Nom <adresse@domaine> ».
func parseSenderAddress(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if _, err := mail.ParseAddress(trimmed); err != nil {
		return "", errors.New("format attendu : nom@domaine.tld ou Nom <nom@domaine.tld>")
	}
	return trimmed, nil
}

func envTrue(getenv func(string) string, key string) bool {
	switch strings.ToLower(strings.TrimSpace(getenv(key))) {
	case "1", "true", "yes", "on":
		return true
	}
	return false
}

func isLoopbackSMTPHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	if h == "localhost" || h == "::1" || h == "[::1]" {
		return true
	}
	if h == "127.0.0.1" {
		return true
	}
	return strings.HasPrefix(h, "127.")
}

// buildProvider construit le fournisseur à partir de l'environnement local et
// applique les garde-fous « pas de production par défaut ».
func buildProvider(getenv func(string) string, from string) (workers.EmailProvider, string, error) {
	remoteAllowed := envTrue(getenv, "EMAIL_TEST_ALLOW_REMOTE")
	providerName := strings.ToLower(strings.TrimSpace(getenv("EMAIL_PROVIDER")))
	if providerName == "" {
		providerName = "smtp"
	}
	replyTo := strings.TrimSpace(getenv("EMAIL_REPLY_TO"))
	if replyTo == "" {
		replyTo = workers.DefaultReplyTo
	}

	switch providerName {
	case "smtp":
		host := strings.TrimSpace(getenv("SMTP_HOST"))
		if host == "" {
			host = "127.0.0.1"
		}
		if !isLoopbackSMTPHost(host) && !remoteAllowed {
			return nil, "", fmt.Errorf("SMTP_HOST=%s n'est pas une adresse locale ; refusé sans EMAIL_TEST_ALLOW_REMOTE=1", host)
		}
		port := 1025
		if raw := strings.TrimSpace(getenv("SMTP_PORT")); raw != "" {
			parsed, err := strconv.Atoi(raw)
			if err != nil || parsed <= 0 || parsed > 65535 {
				return nil, "", fmt.Errorf("SMTP_PORT invalide : %q", raw)
			}
			port = parsed
		}
		cfg := workers.EmailProviderConfig{
			Provider: "smtp",
			ReplyTo:  replyTo,
			SMTP: workers.SMTPConfig{
				Host:       host,
				Port:       port,
				User:       getenv("SMTP_USER"),
				Pass:       getenv("SMTP_PASS"),
				From:       from,
				Secure:     envTrue(getenv, "SMTP_SECURE"),
				ReplyTo:    replyTo,
				BounceFrom: strings.TrimSpace(getenv("EMAIL_BOUNCE_FROM")),
			},
		}
		provider := workers.NewEmailProvider(cfg)
		if provider == nil {
			return nil, "", errors.New("fournisseur SMTP non constructible (hôte vide)")
		}
		return provider, fmt.Sprintf("SMTP local %s:%d", host, port), nil
	case "resend":
		if !remoteAllowed {
			return nil, "", errors.New("EMAIL_PROVIDER=resend envoie vers Internet ; refusé sans EMAIL_TEST_ALLOW_REMOTE=1")
		}
		apiKey := strings.TrimSpace(getenv("RESEND_API_KEY"))
		if apiKey == "" {
			return nil, "", errors.New("RESEND_API_KEY manquante pour EMAIL_PROVIDER=resend")
		}
		provider := workers.NewEmailProvider(workers.EmailProviderConfig{
			Provider:     "resend",
			ResendAPIKey: apiKey,
			ReplyTo:      replyTo,
		})
		if provider == nil {
			return nil, "", errors.New("fournisseur Resend non constructible")
		}
		return provider, "Resend (distant autorisé)", nil
	default:
		return nil, "", fmt.Errorf("EMAIL_PROVIDER=%q inconnu (attendu : smtp ou resend)", providerName)
	}
}
