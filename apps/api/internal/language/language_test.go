package language

import (
	"errors"
	"reflect"
	"strings"
	"testing"
)

func TestNormalizeAll(t *testing.T) {
	got, err := NormalizeAll([]string{" FR ", "en-US", "fr", "", "PT_br"})
	if err != nil {
		t.Fatalf("erreur inattendue : %v", err)
	}
	want := []string{"fr", "en-us", "pt-br"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}

	if _, err := NormalizeAll([]string{"invalid!lang"}); !errors.Is(err, ErrInvalidCode) {
		t.Fatalf("code invalide : erreur = %v, attendu ErrInvalidCode", err)
	}

	tooMany := []string{"fr", "en", "es", "de", "it", "pt", "nl", "sv", "no", "da", "fi"}
	if _, err := NormalizeAll(tooMany); !errors.Is(err, ErrTooMany) {
		t.Fatalf("plus de %d langues : erreur = %v, attendu ErrTooMany", MaxReading, err)
	}
}

func TestMerge(t *testing.T) {
	// Sans déclaration : repli sur languageCode + inférées.
	got := Merge(nil, "fr-FR", []string{"en", "fr", "es"})
	want := []string{"fr-fr", "en", "es"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}

	// Déclarées : la langue de profil est ignorée, les inférées complètent.
	got = Merge([]string{"en", "de"}, "fr", []string{"de", "ja"})
	want = []string{"en", "de", "ja"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}

	// Aucune langue connue → tranche vide, jamais nil.
	got = Merge(nil, "", nil)
	if got == nil || len(got) != 0 {
		t.Fatalf("attendu tranche vide non nil, got %#v", got)
	}
}

func TestMatchAndExcluded(t *testing.T) {
	cases := []struct {
		content  string
		langs    []string
		known    bool
		matched  bool
		excluded bool
	}{
		{content: "", langs: []string{"fr"}, known: false, matched: false, excluded: false},
		{content: "fr-FR", langs: []string{"fr"}, known: true, matched: true, excluded: false},
		{content: "EN_us", langs: []string{"fr", "en"}, known: true, matched: true, excluded: false},
		{content: "es", langs: []string{"fr", "en"}, known: true, matched: false, excluded: true},
		{content: "fr", langs: nil, known: true, matched: false, excluded: false},
		{content: "", langs: nil, known: false, matched: false, excluded: false},
	}
	for _, tc := range cases {
		known, matched := Match(tc.content, tc.langs)
		if known != tc.known || matched != tc.matched {
			t.Fatalf("Match(%q, %v) = (%v, %v), attendu (%v, %v)",
				tc.content, tc.langs, known, matched, tc.known, tc.matched)
		}
		if got := Excluded(tc.content, tc.langs); got != tc.excluded {
			t.Fatalf("Excluded(%q, %v) = %v, attendu %v", tc.content, tc.langs, got, tc.excluded)
		}
	}
}

func TestAffinity(t *testing.T) {
	weights := DefaultRankingWeights()
	cases := []struct {
		name      string
		content   string
		preferred []string
		want      float64
	}{
		{name: "aucune préférence", content: "en-US", preferred: nil, want: 1},
		{name: "préférences vides", content: "en-US", preferred: []string{"", "  "}, want: 1},
		{name: "langue inconnue", content: "", preferred: []string{"fr"}, want: 1},
		{name: "sous-étiquette identique", content: "fr-FR", preferred: []string{"fr"}, want: 1.08},
		{name: "autre langue déclarée", content: "en-US", preferred: []string{"fr", "en"}, want: 1.08},
		{name: "langue non lue", content: "es", preferred: []string{"fr", "en"}, want: 0.92},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := Affinity(tc.content, tc.preferred, weights); got != tc.want {
				t.Fatalf("Affinity(%q, %v) = %v, attendu %v", tc.content, tc.preferred, got, tc.want)
			}
		})
	}

	// Les poids sont ceux du SystemConfig, pas des constantes cachées.
	custom := RankingWeights{Boost: 1.2, Penalty: 0.8}
	if got := Affinity("fr", []string{"fr"}, custom); got != 1.2 {
		t.Fatalf("boost personnalisé = %v, attendu 1.2", got)
	}
	if got := Affinity("es", []string{"fr"}, custom); got != 0.8 {
		t.Fatalf("pénalité personnalisée = %v, attendu 0.8", got)
	}
}

func TestPreferencesFilteringUsesBase(t *testing.T) {
	p := Preferences{Declared: []string{"fr-CA", "EN_us"}, Effective: []string{"fr-CA", "en"}}
	if got, want := p.Filtering(), []string{"fr", "en"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("Filtering = %v, want %v", got, want)
	}
	if got, want := p.Ranking(), []string{"fr-CA", "en"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("Ranking = %v, want %v", got, want)
	}
	if got := (Preferences{}).Filtering(); got == nil || len(got) != 0 {
		t.Fatalf("Filtering vide = %#v, attendu tranche vide", got)
	}
}

func TestBaseList(t *testing.T) {
	got := BaseList([]string{"fr-CA", "FR", "en_us", "", "de"})
	want := []string{"fr", "en", "de"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	if got := BaseList(nil); got == nil || len(got) != 0 {
		t.Fatalf("attendu tranche vide non nil, got %#v", got)
	}
}

func TestSearchFilter(t *testing.T) {
	if got := SearchFilter("language", nil); got != "" {
		t.Fatalf("aucune langue doit rendre un filtre vide, got %q", got)
	}
	got := SearchFilter("language", []string{"fr", "en-US", "fr", ""})
	want := "(language IN ['fr', 'en'] OR language NOT EXISTS)"
	if got != want {
		t.Fatalf("filtre = %q, attendu %q", got, want)
	}
	if strings.Contains(got, "fr-fr") {
		t.Fatalf("le filtre doit utiliser la sous-étiquette : %q", got)
	}
}
