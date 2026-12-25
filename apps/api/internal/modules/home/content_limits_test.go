package home

import (
	"encoding/json"
	"os"
	"regexp"
	"strconv"
	"testing"

	"github.com/qoefi/api/internal/antispam"
)

// La clé CONTENT_LIMITS exposée par /v1/home/config doit rester alignée sur
// les constantes uniques d'antispam (source de vérité des bornes métier).
func TestPublicContentLimitsReflectAntispam(t *testing.T) {
	raw, err := json.Marshal(PublicContentLimits())
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	var decoded map[string]int
	if err := json.Unmarshal(raw, &decoded); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	checks := map[string]int{
		"penseeCharLimit":      antispam.MaxPenseeChars,
		"maxThoughtRunes":      antispam.MaxThoughtRunes,
		"maxThoughtTags":       antispam.MaxThoughtTags,
		"maxTagRunes":          antispam.MaxTagRunes,
		"maxCommentRunes":      antispam.MaxCommentRunes,
		"maxDMRunes":           antispam.MaxDMRunes,
		"maxArticleTitleRunes": antispam.MaxArticleTitleRunes,
		"maxArticleBodyBytes":  antispam.MaxArticleBodyBytes,
	}
	for field, want := range checks {
		if got := decoded[field]; got != want {
			t.Errorf("%s = %d, attendu %d", field, got, want)
		}
	}
}

// Parité client/serveur : la constante PENSEE_CHAR_LIMIT de @qoe/schemas doit
// rester égale à la borne Go exposée par l'API.
func TestPenseeCharLimitParityWithSchemas(t *testing.T) {
	raw, err := os.ReadFile("../../../../../packages/schemas/src/limits.ts")
	if err != nil {
		t.Fatalf("lecture limits.ts: %v", err)
	}
	m := regexp.MustCompile(`PENSEE_CHAR_LIMIT\s*=\s*(\d+)`).FindSubmatch(raw)
	if m == nil {
		t.Fatal("PENSEE_CHAR_LIMIT introuvable dans packages/schemas/src/limits.ts")
	}
	clientLimit, err := strconv.Atoi(string(m[1]))
	if err != nil {
		t.Fatalf("PENSEE_CHAR_LIMIT illisible: %v", err)
	}
	if clientLimit != antispam.MaxPenseeChars {
		t.Errorf("PENSEE_CHAR_LIMIT TS = %d, Go MaxPenseeChars = %d", clientLimit, antispam.MaxPenseeChars)
	}
	if antispam.MaxPenseeChars != 500 {
		t.Errorf("MaxPenseeChars = %d, attendu 500", antispam.MaxPenseeChars)
	}
}
