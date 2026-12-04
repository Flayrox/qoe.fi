package feed

import "testing"

// Les langues inférées favorisent ce que le lecteur lit déjà sans jamais
// retirer du contenu : une langue inconnue ou aucune préférence laisse le
// score intact.
func TestLanguageAffinity(t *testing.T) {
	cases := []struct {
		name      string
		content   string
		preferred []string
		want      float64
	}{
		{name: "aucune préférence", content: "en-US", preferred: nil, want: 1},
		{name: "langue inconnue", content: "", preferred: []string{"fr"}, want: 1},
		{name: "sous-étiquette identique", content: "fr-FR", preferred: []string{"fr"}, want: 1.08},
		{name: "autre langue déclarée", content: "en-US", preferred: []string{"fr", "en"}, want: 1.08},
		{name: "langue non lue", content: "es", preferred: []string{"fr", "en"}, want: 0.92},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := languageAffinity(tc.content, tc.preferred); got != tc.want {
				t.Fatalf("languageAffinity(%q, %v) = %v, attendu %v", tc.content, tc.preferred, got, tc.want)
			}
		})
	}
}
