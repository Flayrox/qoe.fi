package feed

import "testing"

// Le boost branché sur le moteur utilise les coefficients chargés depuis
// SystemConfig, pas des constantes cachées.
func TestEngineConfigLanguageAffinity(t *testing.T) {
	cfg := engineConfig{languageBoost: 1.2, languagePenalty: 0.8}
	if got := cfg.languageAffinity("fr-FR", []string{"fr"}); got != 1.2 {
		t.Fatalf("boost = %v, attendu 1.2", got)
	}
	if got := cfg.languageAffinity("es", []string{"fr"}); got != 0.8 {
		t.Fatalf("pénalité = %v, attendu 0.8", got)
	}
	if got := cfg.languageAffinity("", []string{"fr"}); got != 1 {
		t.Fatalf("langue inconnue = %v, attendu 1", got)
	}
}
