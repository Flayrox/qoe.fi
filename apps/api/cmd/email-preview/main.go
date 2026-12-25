// Commande email-preview : génère des aperçus locaux de tous les modèles
// d'e-mails qoe.fi dans .mail-preview/ (HTML + texte + index), sans base ni
// réseau. Usage depuis la racine : `pnpm email:preview`.
package main

import (
	"flag"
	"fmt"
	"html"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	"github.com/qoefi/api/internal/workers"
)

type previewEntry struct {
	ID       string
	Name     string
	Category string
	Notes    string
	Subject  string
	From     string
	To       string
	HTMLFile string
	TextFile string
	Text     string
}

var gotrueVars = regexp.MustCompile(`\{\{[^}]*\}\}`)

func main() {
	outFlag := flag.String("out", "", "dossier de sortie (défaut : <racine>/.mail-preview)")
	templatesFlag := flag.String("templates", "", "dossier des modèles GoTrue (défaut : <racine>/docker/gotrue-templates)")
	flag.Parse()

	root := findRepoRoot()
	outDir := strings.TrimSpace(*outFlag)
	if outDir == "" {
		outDir = filepath.Join(root, ".mail-preview")
	}
	tplDir := strings.TrimSpace(*templatesFlag)
	if tplDir == "" {
		tplDir = filepath.Join(root, "docker", "gotrue-templates")
	}

	// Valeurs de prévisualisation : uniquement si l'environnement ne les fixe
	// pas déjà, pour que les liens signés apparaissent dans les aperçus.
	setDefaultEnv("NEWSLETTER_UNSUB_SECRET", "preview-local-secret")
	setDefaultEnv("QOE_PUBLIC_URL", "https://qoe.fi")
	setDefaultEnv("QOE_CONFIRM_BASE_URL", "https://api.qoe.fi")
	setDefaultEnv("QOE_STUDIO_URL", "https://studio.qoe.fi")

	if err := os.MkdirAll(outDir, 0o755); err != nil {
		log.Fatalf("création de %s : %v", outDir, err)
	}

	var entries []previewEntry
	for _, s := range workers.EmailPreviewSamples() {
		e := previewEntry{
			ID: s.ID, Name: s.Name, Category: s.Category, Notes: s.Notes,
			Subject: s.Subject, From: s.From, To: s.To,
			HTMLFile: s.ID + ".html", TextFile: s.ID + ".txt", Text: s.Text,
		}
		if err := os.WriteFile(filepath.Join(outDir, e.HTMLFile), []byte(s.HTML), 0o644); err != nil {
			log.Fatalf("écriture %s : %v", e.HTMLFile, err)
		}
		if err := os.WriteFile(filepath.Join(outDir, e.TextFile), []byte(s.Text), 0o644); err != nil {
			log.Fatalf("écriture %s : %v", e.TextFile, err)
		}
		entries = append(entries, e)
	}

	gotrueEntries, err := buildGoTrueEntries(tplDir, outDir)
	if err != nil {
		log.Printf("modèles GoTrue ignorés (%s) : %v", tplDir, err)
	} else {
		entries = append(entries, gotrueEntries...)
	}

	sort.SliceStable(entries, func(i, j int) bool {
		if entries[i].Category != entries[j].Category {
			return entries[i].Category < entries[j].Category
		}
		return entries[i].Name < entries[j].Name
	})

	if err := os.WriteFile(filepath.Join(outDir, "index.html"), []byte(renderIndex(entries)), 0o644); err != nil {
		log.Fatalf("écriture index.html : %v", err)
	}
	fmt.Printf("✅ %d modèles prévisualisés dans %s\n", len(entries), outDir)
	fmt.Printf("Ouvrez : %s\n", filepath.Join(outDir, "index.html"))
}

func setDefaultEnv(key, value string) {
	if strings.TrimSpace(os.Getenv(key)) == "" {
		_ = os.Setenv(key, value)
	}
}

// findRepoRoot remonte depuis le dossier courant jusqu'à trouver
// docker/gotrue-templates (ou apps/api/go.mod).
func findRepoRoot() string {
	dir, err := os.Getwd()
	if err != nil {
		return "."
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, "docker", "gotrue-templates")); err == nil {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return "."
		}
		dir = parent
	}
}

func buildGoTrueEntries(tplDir, outDir string) ([]previewEntry, error) {
	names := []struct {
		file, id, label string
	}{
		{"confirmation", "gotrue-confirmation", "GoTrue — confirmation d'inscription"},
		{"email_change", "gotrue-email-change", "GoTrue — changement d'e-mail"},
		{"invite", "gotrue-invite", "GoTrue — invitation"},
		{"magic_link", "gotrue-magic-link", "GoTrue — lien de connexion"},
		{"password_changed", "gotrue-password-changed", "GoTrue — mot de passe modifié"},
		{"reauthentication", "gotrue-reauthentication", "GoTrue — réauthentification"},
		{"recovery", "gotrue-recovery", "GoTrue — réinitialisation du mot de passe"},
	}
	const sampleURL = "https://qoe.fi/auth/confirm?token=apercu-local&type=signup"
	const sampleEmail = "lecteur@example.com"
	var entries []previewEntry
	for _, n := range names {
		htmlPath := filepath.Join(tplDir, n.file+".html")
		textPath := filepath.Join(tplDir, n.file+".txt")
		rawHTML, err := os.ReadFile(htmlPath)
		if err != nil {
			continue
		}
		rawText, err := os.ReadFile(textPath)
		if err != nil {
			rawText = []byte("")
		}
		subHTML := substituteGoTrue(string(rawHTML), sampleURL, sampleEmail)
		subText := substituteGoTrue(string(rawText), sampleURL, sampleEmail)
		e := previewEntry{
			ID: n.id, Name: n.label, Category: "GoTrue (auth Supabase)",
			Notes:    "Rendu statique avec des variables d'exemple ; modèle réel dans docker/gotrue-templates/.",
			Subject:  n.label,
			From:     "auth@qoe.fi",
			To:       sampleEmail,
			HTMLFile: n.id + ".html",
			TextFile: n.id + ".txt",
			Text:     subText,
		}
		if err := os.WriteFile(filepath.Join(outDir, e.HTMLFile), []byte(subHTML), 0o644); err != nil {
			return nil, err
		}
		if err := os.WriteFile(filepath.Join(outDir, e.TextFile), []byte(subText), 0o644); err != nil {
			return nil, err
		}
		entries = append(entries, e)
	}
	if len(entries) == 0 {
		return nil, fmt.Errorf("aucun modèle trouvé")
	}
	return entries, nil
}

func substituteGoTrue(src, url, email string) string {
	src = strings.ReplaceAll(src, "{{ .ConfirmationURL }}", url)
	src = strings.ReplaceAll(src, "{{ .Email }}", email)
	return gotrueVars.ReplaceAllString(src, "[variable GoTrue]")
}

func renderIndex(entries []previewEntry) string {
	var b strings.Builder
	b.WriteString(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>qoe.fi — aperçus des e-mails</title>
<style>
:root{color-scheme:light dark}body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;margin:0;background:#f4f4f5;color:#18181b;line-height:1.5}
main{max-width:960px;margin:0 auto;padding:32px 20px 64px}h1{font-size:24px;margin:0 0 6px}p.lead{color:#52525b;margin:0 0 24px}
section{margin:28px 0 0}h2{font-size:15px;text-transform:uppercase;letter-spacing:.06em;color:#71717a;margin:0 0 12px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:14px}
article{background:#fff;border:1px solid #e4e4e7;border-radius:12px;padding:16px;display:flex;flex-direction:column;gap:8px}
article h3{font-size:15px;margin:0}article .meta{font-size:12px;color:#71717a;word-break:break-word}
article .subj{font-size:13px;font-weight:600}article .note{font-size:12px;color:#52525b}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}.actions a{font-size:12px;font-weight:600;text-decoration:none;padding:6px 10px;border-radius:9999px;background:#18181b;color:#fff}
.actions a.secondary{background:#f4f4f5;color:#18181b;border:1px solid #e4e4e7}
details summary{cursor:pointer;font-size:12px;color:#52525b}pre{white-space:pre-wrap;font-size:12px;background:#fafafa;border:1px solid #e4e4e7;border-radius:8px;padding:10px;max-height:220px;overflow:auto;margin:8px 0 0}
@media(prefers-color-scheme:dark){body{background:#09090b;color:#f4f4f5}article{background:#121215;border-color:#27272a}p.lead,article .meta,article .note,h2{color:#a1a1aa}details summary{color:#a1a1aa}pre{background:#18181b;border-color:#27272a}.actions a.secondary{background:#27272a;color:#f4f4f5;border-color:#3f3f46}}
</style></head><body><main>
<h1>qoe.fi — aperçus des e-mails</h1>
<p class="lead">Généré localement par <code>pnpm email:preview</code>, sans base ni réseau. Les liens sont des exemples (bases configurables via <code>QOE_PUBLIC_URL</code>, <code>QOE_CONFIRM_BASE_URL</code>, <code>QOE_STUDIO_URL</code>).</p>`)

	var cats []string
	seen := map[string]bool{}
	for _, e := range entries {
		if !seen[e.Category] {
			seen[e.Category] = true
			cats = append(cats, e.Category)
		}
	}
	for _, cat := range cats {
		b.WriteString(`<section><h2>` + html.EscapeString(cat) + `</h2><div class="grid">`)
		for _, e := range entries {
			if e.Category != cat {
				continue
			}
			b.WriteString(`<article><h3>` + html.EscapeString(e.Name) + `</h3>`)
			b.WriteString(`<div class="subj">` + html.EscapeString(e.Subject) + `</div>`)
			if e.From != "" || e.To != "" {
				b.WriteString(`<div class="meta">De : ` + html.EscapeString(e.From) + `<br>À : ` + html.EscapeString(e.To) + `</div>`)
			}
			if e.Notes != "" {
				b.WriteString(`<div class="note">` + html.EscapeString(e.Notes) + `</div>`)
			}
			b.WriteString(`<div class="actions"><a href="` + html.EscapeString(e.HTMLFile) + `" target="_blank" rel="noopener">Ouvrir le HTML</a><a class="secondary" href="` + html.EscapeString(e.TextFile) + `" target="_blank" rel="noopener">Voir le texte</a></div>`)
			b.WriteString(`<details><summary>Aperçu texte</summary><pre>` + html.EscapeString(e.Text) + `</pre></details></article>`)
		}
		b.WriteString(`</div></section>`)
	}
	b.WriteString(`</main></body></html>`)
	return b.String()
}
