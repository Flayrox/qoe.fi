package antispam

import (
	"os"
	"regexp"
	"strconv"
	"testing"
)

// Parité client/serveur : la constante PENSEE_CHAR_LIMIT de @qoe/schemas doit
// rester égale à MaxPenseeChars. Ce test vit dans antispam (sans base de
// données) pour être exécutable partout ; home vérifie aussi la charge exposée.
func TestPenseeCharLimitParityWithSchemas(t *testing.T) {
	raw, err := os.ReadFile("../../../../packages/schemas/src/limits.ts")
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
	if clientLimit != MaxPenseeChars {
		t.Errorf("PENSEE_CHAR_LIMIT TS = %d, Go MaxPenseeChars = %d", clientLimit, MaxPenseeChars)
	}
	if MaxPenseeChars != 500 {
		t.Errorf("MaxPenseeChars = %d, attendu 500", MaxPenseeChars)
	}
}
