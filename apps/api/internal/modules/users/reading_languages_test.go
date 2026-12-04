package users

import (
	"reflect"
	"testing"
)

func TestNormalizeReadingLanguages(t *testing.T) {
	got, err := normalizeReadingLanguages([]string{" FR ", "en-US", "fr", "", "PT_br"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	want := []string{"fr", "en-us", "pt-br"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}

	if _, err := normalizeReadingLanguages([]string{"invalid!lang"}); err == nil {
		t.Fatal("expected error for invalid language code")
	}

	tooMany := []string{"fr", "en", "es", "de", "it", "pt", "nl", "sv", "no", "da", "fi"}
	if _, err := normalizeReadingLanguages(tooMany); err == nil {
		t.Fatal("expected error for >10 reading languages")
	}
}

func TestMergeReadingLanguages(t *testing.T) {
	// Sans readingLanguages explicites : repli sur languageCode + inférées
	got := mergeReadingLanguages(nil, "fr-FR", []string{"en", "fr", "es"})
	want := []string{"fr-fr", "en", "es"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}

	// Avec readingLanguages explicites : ignore languageCode, fusionne avec inférées
	got = mergeReadingLanguages([]string{"en", "de"}, "fr", []string{"de", "ja"})
	want = []string{"en", "de", "ja"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}

	// Aucune langue connue → tranche vide
	got = mergeReadingLanguages(nil, "", nil)
	if len(got) != 0 {
		t.Fatalf("expected empty slice, got %v", got)
	}
}
