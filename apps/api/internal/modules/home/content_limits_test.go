package home

import (
	"encoding/json"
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
