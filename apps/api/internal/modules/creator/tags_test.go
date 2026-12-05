package creator

import (
	"strings"
	"testing"
)

// normalizeTags est le seul chemin de validation des tags pour la création et
// la mise à jour. Sans ce test, le PATCH pouvait écrire des tags non assainis
// et sans borne alors que le contrat les documente (10 × 50 caractères).
func TestNormalizeTags(t *testing.T) {
	if _, err := normalizeTags(make([]string, 11)); err == nil {
		t.Fatal("11 tags acceptés, attendu une erreur (borne documentée : 10)")
	}
	if _, err := normalizeTags([]string{"<script>alert(1)</script>"}); err == nil {
		t.Fatal("tag XSS accepté, attendu une erreur")
	}
	if _, err := normalizeTags([]string{strings.Repeat("a", 51)}); err == nil {
		t.Fatal("tag de 51 caractères accepté, attendu une erreur")
	}
	got, err := normalizeTags([]string{"  go  ", "api"})
	if err != nil {
		t.Fatalf("tags valides refusés : %v", err)
	}
	if len(got) != 2 || got[0] != "go" || got[1] != "api" {
		t.Fatalf("tags normalisés = %#v", got)
	}
	if tags, err := normalizeTags(nil); err != nil || tags != nil {
		t.Fatalf("nil = %#v, %v", tags, err)
	}
}
