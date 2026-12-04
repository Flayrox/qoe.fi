package language

import (
	"strings"
	"testing"
)

// Même sémantique que Excluded : sous-étiquette BCP-47, fail-open sur une
// langue inconnue ou une absence de préférence déclarée.
func TestPredicate_BaseTagAndFailOpen(t *testing.T) {
	sql := Predicate("a", "$2")
	for _, needle := range []string{
		`v.id = $2`,
		`EXISTS (`,
		`FROM unnest(v."readingLanguages") l WHERE btrim(l) <> ''`,
		`COALESCE(a."language", '') <> ''`,
		`language_base(a."language")`,
		`language_base(l)`,
		`NOT EXISTS (`,
		`FROM unnest(v."readingLanguages") l`,
	} {
		if !strings.Contains(sql, needle) {
			t.Fatalf("prédicat de langue incomplet (%q) :\n%s", needle, sql)
		}
	}
	// Une préférence vide ne doit jamais activer le filtre : l'ancien
	// `cardinality > 0` comptait les chaînes vides.
	if strings.Contains(sql, `cardinality(v."readingLanguages") > 0`) {
		t.Fatalf("le prédicat ne doit pas filtrer sur cardinality seule :\n%s", sql)
	}
}
