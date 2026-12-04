package resolver

import (
	"context"
	"testing"
)

// TestResolveFailOpen vérifie qu'un viewer absent ou invalide rend des listes
// vides sans toucher la base : le filtre ne doit jamais vider un flux.
func TestResolveFailOpen(t *testing.T) {
	ctx := context.Background()
	for _, userID := range []string{"", "   ", "pas-un-uuid"} {
		prefs, err := Resolve(ctx, nil, userID)
		if err != nil {
			t.Fatalf("Resolve(%q) erreur: %v", userID, err)
		}
		if len(prefs.Declared) != 0 || len(prefs.Detected) != 0 || len(prefs.Effective) != 0 {
			t.Fatalf("Resolve(%q) = %+v, attendu listes vides", userID, prefs)
		}
		if got := prefs.Filtering(); len(got) != 0 {
			t.Fatalf("Filtering(%q) = %v, attendu vide", userID, got)
		}
	}
}
