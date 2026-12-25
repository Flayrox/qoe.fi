package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBuildGoTrueEntries_CoversAllTemplates(t *testing.T) {
	outDir := t.TempDir()
	tplDir := filepath.Join(findRepoRoot(), "docker", "gotrue-templates")
	entries, err := buildGoTrueEntries(tplDir, outDir)
	if err != nil {
		t.Fatalf("buildGoTrueEntries: %v", err)
	}
	if len(entries) != 7 {
		t.Fatalf("modèles GoTrue = %d, attendu 7", len(entries))
	}
	byID := map[string]previewEntry{}
	for _, e := range entries {
		byID[e.ID] = e
		if e.Subject == "" || e.Text == "" {
			t.Errorf("%s: sujet ou texte vide", e.ID)
		}
		raw, err := os.ReadFile(filepath.Join(outDir, e.HTMLFile))
		if err != nil {
			t.Fatalf("lecture %s: %v", e.HTMLFile, err)
		}
		html := string(raw)
		if !strings.Contains(strings.ToLower(html), "<!doctype html") {
			t.Errorf("%s: HTML sans doctype", e.ID)
		}
		if strings.Contains(html, "{{ .") || strings.Contains(e.Text, "{{ .") {
			t.Errorf("%s: variable GoTrue non remplacée", e.ID)
		}
		if strings.Contains(html, "href=\"\"") || strings.Contains(html, "qoefi") {
			t.Errorf("%s: lien vide ou ancienne identité", e.ID)
		}
	}
	for _, id := range []string{"gotrue-invite", "gotrue-password-changed"} {
		if _, ok := byID[id]; !ok {
			t.Errorf("modèle GoTrue manquant: %s", id)
		}
	}
}

func TestGoTrueInviteAndPasswordChangedTemplates(t *testing.T) {
	dir := filepath.Join(findRepoRoot(), "docker", "gotrue-templates")
	cases := []struct {
		file string
		want []string
	}{
		{"invite.html", []string{"{{ .ConfirmationURL }}", "qoe.fi", "https://qoe.fi/support"}},
		{"invite.txt", []string{"{{ .ConfirmationURL }}", "qoe.fi", "https://qoe.fi/support"}},
		{"password_changed.html", []string{"{{ .Email }}", "https://qoe.fi/settings/security", "support@qoe.fi"}},
		{"password_changed.txt", []string{"{{ .Email }}", "https://qoe.fi/settings/security", "support@qoe.fi"}},
	}
	for _, tc := range cases {
		raw, err := os.ReadFile(filepath.Join(dir, tc.file))
		if err != nil {
			t.Fatalf("lecture %s: %v", tc.file, err)
		}
		body := string(raw)
		for _, want := range tc.want {
			if !strings.Contains(body, want) {
				t.Errorf("%s: %q absent", tc.file, want)
			}
		}
		if strings.Contains(strings.ToLower(body), "qoefi") {
			t.Errorf("%s: ancienne identité qoefi", tc.file)
		}
	}
}
