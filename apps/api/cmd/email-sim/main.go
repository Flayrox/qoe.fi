// =====================================================================
// 🧪 email-sim — simulation complète des parcours e-mail qoe.fi
// =====================================================================
// Rejoue les 8 parcours e-mail du produit (bienvenue, double opt-in,
// réinitialisation de mot de passe, notification, parution d'article,
// newsletter, désinscription en un clic, rebond dur simulé) vers les
// boîtes de test de l'opérateur, via un puits SMTP local ou Stalwart.
//
//   pnpm mail:dev                                              # terminal 1
//   EMAIL_SIM_TO="moi@gmail.com,moi@proton.me" pnpm email:sim  # terminal 2
//
// Garde-fous :
//   - destinataires : uniquement la liste EMAIL_SIM_TO (jamais un vrai
//     utilisateur, jamais une adresse hors liste) ;
//   - volume : 3 destinataires maximum, EMAIL_SIM_MAX messages max
//     (défaut 24, plafond dur 50) ;
//   - extérieur : SMTP non loopback et Resend refusés sauf
//     EMAIL_SIM_ALLOW_REMOTE=1 explicite ;
//   - aucune base, aucune file, aucune API, aucune écriture applicative
//     (le rebond dur est un simple rapport envoyé à la boîte de test).
// =====================================================================

package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/mail"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/qoefi/api/internal/workers"
)

const (
	maxSimRecipients = 3
	defaultSimMax    = 24
	hardSimMax       = 50
	defaultResetURL  = "https://qoe.fi/reset-password?token=simulation"
)

type sendFunc func(ctx context.Context, provider workers.EmailProvider, msg workers.EmailMessage) error

type reportEntry struct {
	Scenario    string `json:"scenario"`
	Label       string `json:"label"`
	MessageType string `json:"messageType"`
	To          string `json:"to"`
	Subject     string `json:"subject"`
	Status      string `json:"status"`
	Error       string `json:"error,omitempty"`
	Note        string `json:"note,omitempty"`
}

type report struct {
	GeneratedAt string        `json:"generatedAt"`
	Transport   string        `json:"transport"`
	Sender      string        `json:"sender"`
	Recipients  []string      `json:"recipients"`
	Total       int           `json:"total"`
	Sent        int           `json:"sent"`
	Failed      int           `json:"failed"`
	Entries     []reportEntry `json:"entries"`
}

type options struct {
	only     string
	dryRun   bool
	reportTo string
	list     bool
}

func main() {
	os.Exit(run(os.Args[1:], os.Getenv, defaultSend, os.Stdout, findRepoRoot()))
}

func defaultSend(ctx context.Context, provider workers.EmailProvider, msg workers.EmailMessage) error {
	return provider.Send(ctx, msg)
}

func run(args []string, getenv func(string) string, send sendFunc, out io.Writer, repoRoot string) int {
	if len(args) > 0 && args[0] == "--" {
		args = args[1:]
	}

	fs := flag.NewFlagSet("email-sim", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	var opts options
	fs.StringVar(&opts.only, "only", "", "scénarios à jouer (identifiants séparés par des virgules)")
	fs.BoolVar(&opts.dryRun, "dry-run", false, "construit et liste les messages sans envoyer")
	fs.StringVar(&opts.reportTo, "report", "", "chemin du rapport JSON (défaut : <racine>/.mail-sim/report.json)")
	fs.BoolVar(&opts.list, "list", false, "liste les scénarios disponibles et quitte")
	if err := fs.Parse(args); err != nil {
		fmt.Fprintf(out, "Options invalides : %v\n", err)
		printUsage(out)
		return 2
	}

	allIDs := workers.EmailSimScenarioIDs()
	if opts.list {
		for _, id := range allIDs {
			fmt.Fprintln(out, id)
		}
		return 0
	}

	// Sélection des scénarios.
	wanted := map[string]bool{}
	if trimmed := strings.TrimSpace(opts.only); trimmed != "" {
		for _, raw := range strings.FieldsFunc(trimmed, func(r rune) bool { return r == ',' || r == ' ' || r == ';' }) {
			id := strings.ToLower(strings.TrimSpace(raw))
			if id == "" {
				continue
			}
			found := false
			for _, known := range allIDs {
				if id == known {
					found = true
					break
				}
			}
			if !found {
				fmt.Fprintf(out, "Scénario inconnu : %q. Utilisez --list pour la liste.\n", id)
				return 2
			}
			wanted[id] = true
		}
	}
	selected := func(id string) bool {
		if len(wanted) == 0 {
			return true
		}
		return wanted[id]
	}

	// Destinataires : uniquement EMAIL_SIM_TO.
	recipients, err := parseRecipients(getenv("EMAIL_SIM_TO"))
	if err != nil {
		fmt.Fprintf(out, "Configuration refusée : %v\n", err)
		return 1
	}
	allow := map[string]bool{}
	for _, r := range recipients {
		allow[strings.ToLower(r)] = true
	}

	// Garde-fous de volume.
	maxMessages := defaultSimMax
	if raw := strings.TrimSpace(getenv("EMAIL_SIM_MAX")); raw != "" {
		parsed, convErr := strconv.Atoi(raw)
		if convErr != nil || parsed <= 0 {
			fmt.Fprintf(out, "EMAIL_SIM_MAX invalide : %q\n", raw)
			return 2
		}
		maxMessages = parsed
	}
	if maxMessages > hardSimMax {
		fmt.Fprintf(out, "EMAIL_SIM_MAX=%d dépasse le plafond dur (%d) : refusé.\n", maxMessages, hardSimMax)
		return 2
	}
	scenarioCount := 0
	for _, id := range allIDs {
		if selected(id) {
			scenarioCount++
		}
	}
	if scenarioCount == 0 {
		fmt.Fprintln(out, "Aucun scénario sélectionné.")
		return 2
	}
	if total := scenarioCount * len(recipients); total > maxMessages {
		fmt.Fprintf(out, "Volume refusé : %d e-mails (%d scénarios × %d destinataires) > EMAIL_SIM_MAX=%d.\n",
			total, scenarioCount, len(recipients), maxMessages)
		return 1
	}

	// Expéditeurs.
	from := firstNonEmpty(getenv("EMAIL_FROM"), "noreply@qoe.fi")
	bulkFrom := firstNonEmpty(getenv("EMAIL_BULK_FROM"), from)

	// Valeurs d'aperçu si l'environnement ne les fixe pas (liens signés).
	setDefaultEnv(getenv, "NEWSLETTER_UNSUB_SECRET", "sim-local-secret")
	setDefaultEnv(getenv, "QOE_PUBLIC_URL", "https://qoe.fi")
	setDefaultEnv(getenv, "QOE_CONFIRM_BASE_URL", "https://api.qoe.fi")
	setDefaultEnv(getenv, "QOE_STUDIO_URL", "https://studio.qoe.fi")

	// Modèle GoTrue recovery si présent dans le dépôt.
	resetHTML, resetText := loadGoTrueRecovery(repoRoot)

	simOpts := workers.EmailSimOptions{
		From:         from,
		BulkFrom:     bulkFrom,
		PasswordHTML: resetHTML,
		PasswordText: resetText,
		ResetURL:     firstNonEmpty(getenv("QOE_PUBLIC_URL"), "https://qoe.fi") + "/reset-password?token=simulation",
	}

	description := "dry-run (aucun envoi)"
	var provider workers.EmailProvider
	if !opts.dryRun {
		provider, description, err = buildProvider(getenv, from)
		if err != nil {
			fmt.Fprintf(out, "Configuration refusée : %v\n", err)
			return 1
		}
	}

	ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
	defer cancel()

	rep := report{
		GeneratedAt: time.Now().UTC().Format(time.RFC3339),
		Transport:   description,
		Sender:      from,
		Recipients:  recipients,
	}
	fmt.Fprintf(out, "Simulation e-mail qoe.fi — %d scénario(s), %d destinataire(s), transport : %s\n\n",
		scenarioCount, len(recipients), description)

	for _, to := range recipients {
		for _, sc := range workers.EmailSimScenarios(to, simOpts) {
			if !selected(sc.ID) {
				continue
			}
			// Double verification : jamais d'envoi hors liste autorisée.
			if !allow[strings.ToLower(strings.TrimSpace(sc.Message.To))] {
				fmt.Fprintf(out, "Refus : destinataire %q hors EMAIL_SIM_TO.\n", sc.Message.To)
				return 1
			}
			entry := reportEntry{
				Scenario:    sc.ID,
				Label:       sc.Label,
				MessageType: sc.Message.MessageType,
				To:          sc.Message.To,
				Subject:     sc.Message.Subject,
				Note:        sc.Note,
			}
			rep.Total++
			switch {
			case opts.dryRun:
				entry.Status = "DRY_RUN"
			default:
				if sendErr := send(ctx, provider, sc.Message); sendErr != nil {
					entry.Status = "FAILED"
					entry.Error = sendErr.Error()
					rep.Failed++
					fmt.Fprintf(out, "✗ %-22s %-30s → %s : %v\n", sc.ID, truncate(sc.Message.Subject, 30), sc.Message.To, sendErr)
				} else {
					entry.Status = "SENT"
					rep.Sent++
					fmt.Fprintf(out, "✓ %-22s %-30s → %s\n", sc.ID, truncate(sc.Message.Subject, 30), sc.Message.To)
				}
			}
			rep.Entries = append(rep.Entries, entry)
		}
	}

	reportPath := strings.TrimSpace(opts.reportTo)
	if reportPath == "" && repoRoot != "" {
		reportPath = filepath.Join(repoRoot, ".mail-sim", "report.json")
	}
	if reportPath != "" {
		if writeErr := writeReport(reportPath, rep); writeErr != nil {
			fmt.Fprintf(out, "⚠ Rapport non écrit (%s) : %v\n", reportPath, writeErr)
		} else if !opts.dryRun {
			fmt.Fprintf(out, "\nRapport : %s\n", reportPath)
		}
	}

	fmt.Fprintf(out, "\nTerminé : %d message(s) — %d envoyé(s), %d échec(s), %d non envoyé(s) (dry-run).\n",
		rep.Total, rep.Sent, rep.Failed, countDryRun(rep))
	if !opts.dryRun && rep.Failed > 0 {
		return 1
	}
	return 0
}

func printUsage(out io.Writer) {
	fmt.Fprintln(out, "Usage : EMAIL_SIM_TO=\"moi@gmail.com\" pnpm email:sim [--only=id,id] [--dry-run] [--list] [--report=chemin]")
	fmt.Fprintln(out, "Variables lues : EMAIL_SIM_TO (obligatoire, vos adresses de test), EMAIL_SIM_MAX (défaut 24, max 50),")
	fmt.Fprintln(out, "EMAIL_SIM_ALLOW_REMOTE=1 (obligatoire pour Stalwart/Resend), SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS,")
	fmt.Fprintln(out, "SMTP_SECURE, EMAIL_PROVIDER (smtp par défaut ; resend interdit sans autorisation), EMAIL_FROM,")
	fmt.Fprintln(out, "EMAIL_BULK_FROM, EMAIL_REPLY_TO, EMAIL_BOUNCE_FROM, RESEND_API_KEY.")
}

func parseRecipients(raw string) ([]string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, errors.New("EMAIL_SIM_TO absent : indiquez vos adresses de test (séparées par des virgules)")
	}
	seen := map[string]bool{}
	var out []string
	for _, part := range strings.FieldsFunc(trimmed, func(r rune) bool { return r == ',' || r == ';' || r == ' ' || r == '\n' || r == '\t' }) {
		addr, err := parseEmailAddress(part)
		if err != nil {
			return nil, fmt.Errorf("adresse de test invalide %q (%v)", part, err)
		}
		key := strings.ToLower(addr)
		if seen[key] {
			continue
		}
		seen[key] = true
		out = append(out, addr)
	}
	if len(out) == 0 {
		return nil, errors.New("EMAIL_SIM_TO ne contient aucune adresse valide")
	}
	if len(out) > maxSimRecipients {
		return nil, fmt.Errorf("trop de destinataires (%d) : %d maximum pour la simulation", len(out), maxSimRecipients)
	}
	return out, nil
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

func envTrue(getenv func(string) string, key string) bool {
	switch strings.ToLower(strings.TrimSpace(getenv(key))) {
	case "1", "true", "yes", "on":
		return true
	}
	return false
}

func isLoopbackSMTPHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	if h == "localhost" || h == "::1" || h == "[::1]" || h == "127.0.0.1" {
		return true
	}
	return strings.HasPrefix(h, "127.")
}

// buildProvider construit le fournisseur depuis l'environnement avec les
// garde-fous « rien vers l'extérieur sans drapeau explicite ».
func buildProvider(getenv func(string) string, from string) (workers.EmailProvider, string, error) {
	remoteAllowed := envTrue(getenv, "EMAIL_SIM_ALLOW_REMOTE")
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
			return nil, "", fmt.Errorf("SMTP_HOST=%s n'est pas une adresse locale ; refusé sans EMAIL_SIM_ALLOW_REMOTE=1", host)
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
		if isLoopbackSMTPHost(host) {
			return provider, fmt.Sprintf("SMTP local %s:%d", host, port), nil
		}
		return provider, fmt.Sprintf("SMTP distant %s:%d (autorisé explicitement)", host, port), nil
	case "resend":
		if !remoteAllowed {
			return nil, "", errors.New("EMAIL_PROVIDER=resend envoie vers Internet ; refusé sans EMAIL_SIM_ALLOW_REMOTE=1")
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

func writeReport(path string, rep report) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	payload, err := json.MarshalIndent(rep, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(payload, '\n'), 0o644)
}

func countDryRun(rep report) int {
	n := 0
	for _, e := range rep.Entries {
		if e.Status == "DRY_RUN" {
			n++
		}
	}
	return n
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func truncate(s string, max int) string {
	r := []rune(s)
	if len(r) <= max {
		return s
	}
	return string(r[:max-1]) + "…"
}

func setDefaultEnv(getenv func(string) string, key, value string) {
	if strings.TrimSpace(getenv(key)) == "" {
		_ = os.Setenv(key, value)
	}
}

// loadGoTrueRecovery lit les modèles recovery du dépôt (HTML + texte) pour
// que la simulation utilise le même contenu que GoTrue en production.
func loadGoTrueRecovery(repoRoot string) (string, string) {
	if strings.TrimSpace(repoRoot) == "" {
		return "", ""
	}
	dir := filepath.Join(repoRoot, "docker", "gotrue-templates")
	htmlBytes, err := os.ReadFile(filepath.Join(dir, "recovery.html"))
	if err != nil {
		return "", ""
	}
	textBytes, err := os.ReadFile(filepath.Join(dir, "recovery.txt"))
	if err != nil {
		return "", ""
	}
	return string(htmlBytes), string(textBytes)
}

func findRepoRoot() string {
	dir, err := os.Getwd()
	if err != nil {
		return ""
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, "docker", "gotrue-templates")); err == nil {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return ""
		}
		dir = parent
	}
}
