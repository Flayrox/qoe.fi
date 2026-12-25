package emailguard

import (
	"os"
	"path/filepath"
	"regexp"
	"testing"
)

// La liste TS de packages/moderation est la source unique. Le fichier Go
// disposable.go est un miroir généré (scripts/sync-disposable-domains.mjs) :
// ce test échoue dès que les deux listes divergent.
func TestListeGoAligneeSurLaSourceTS(t *testing.T) {
	tsPath := filepath.Join("..", "..", "..", "..", "packages", "moderation", "src", "email", "disposable-domains.ts")
	raw, err := os.ReadFile(tsPath)
	if err != nil {
		t.Fatalf("lecture de la source TS %s: %v", tsPath, err)
	}
	re := regexp.MustCompile(`'([a-z0-9.-]+)'`)
	tsDomains := map[string]struct{}{}
	for _, m := range re.FindAllStringSubmatch(string(raw), -1) {
		tsDomains[m[1]] = struct{}{}
	}
	if len(tsDomains) == 0 {
		t.Fatal("aucun domaine lu dans la source TS")
	}
	if len(tsDomains) != len(disposableDomains) {
		t.Fatalf("listes divergentes : TS=%d domaines, Go=%d domaines — relancez scripts/sync-disposable-domains.mjs", len(tsDomains), len(disposableDomains))
	}
	for domain := range tsDomains {
		if _, ok := disposableDomains[domain]; !ok {
			t.Fatalf("domaine TS absent du miroir Go : %s — relancez scripts/sync-disposable-domains.mjs", domain)
		}
	}
	for domain := range disposableDomains {
		if _, ok := tsDomains[domain]; !ok {
			t.Fatalf("domaine Go absent de la source TS : %s — relancez scripts/sync-disposable-domains.mjs", domain)
		}
	}
}
