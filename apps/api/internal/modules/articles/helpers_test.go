package articles

import (
	"testing"
	"time"
)

func TestIsValidContentFormat2(t *testing.T) {
	for _, ok := range []string{"", "html", "markdown"} {
		if !IsValidContentFormat(ok) {
			t.Errorf("%q doit être valide", ok)
		}
	}
	if IsValidContentFormat("xml") {
		t.Error("xml ne doit pas être valide")
	}
}

func TestPageToOffsetU(t *testing.T) {
	if PageToOffset(1, 10) != 0 {
		t.Error("page 1 → offset 0")
	}
	if PageToOffset(3, 10) != 20 {
		t.Error("page 3 → offset 20")
	}
	if PageToOffset(0, 10) != 0 {
		t.Error("page 0 → clamp 1 → 0")
	}
}

func TestParsePageLimitU(t *testing.T) {
	page, limit := ParsePageLimit("", "")
	if page != 1 || limit != 10 {
		t.Errorf("defaults = (%d,%d), attendu (1,10)", page, limit)
	}
	page, limit = ParsePageLimit("2", "25")
	if page != 2 || limit != 25 {
		t.Errorf("parse = (%d,%d), attendu (2,25)", page, limit)
	}
	page, limit = ParsePageLimit("0", "500")
	if page != 1 || limit != 100 {
		t.Errorf("clamp = (%d,%d), attendu (1,100)", page, limit)
	}
	page, limit = ParsePageLimit("abc", "xyz")
	if page != 1 || limit != 10 {
		t.Errorf("non numérique = (%d,%d)", page, limit)
	}
}

func TestPeriodCutoffU(t *testing.T) {
	for _, p := range []string{"7d", "30d", "90d", "bogus"} {
		c := periodCutoff(p)
		if c == nil {
			t.Errorf("%q doit donner une date", p)
		}
		if c.Before(time.Now().Add(-1000 * 24 * time.Hour)) {
			t.Errorf("%q cutoff trop ancien: %v", p, c)
		}
	}
	if c := periodCutoff("all"); c != nil {
		t.Errorf("all doit être nil, reçu %v", c)
	}
}

func TestResolveCategoryForAuthor_EmptyOrInvalid(t *testing.T) {
	s := &Service{}
	// Empty categoryID on service without DB fails gracefully
	_, _, err := s.resolveCategoryForAuthor(t.Context(), "pub_1", "usr_1", strPtr(""))
	if err == nil {
		t.Error("sans DB, EnsureDefaultCategory doit retourner une erreur")
	}
}

func TestNormalizeArticleLanguage(t *testing.T) {
	if got := normalizeArticleLanguage(nil); got != "" {
		t.Fatalf("nil attendu vide, obtenu %q", got)
	}
	if got := normalizeArticleLanguage(strPtr("  FR-fr  ")); got != "fr-fr" {
		t.Fatalf("obtenu %q, attendu fr-fr", got)
	}
	if got := normalizeArticleLanguage(strPtr("abcdefghijklmno")); got != "abcdefghij" {
		t.Fatalf("troncature max 10 chars attendue, obtenu %q", got)
	}
}
