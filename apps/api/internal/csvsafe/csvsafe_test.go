package csvsafe

import "testing"

func TestCellNeutralisesFormulaPrefixes(t *testing.T) {
	for _, in := range []string{"=2+2", "+SUM(A1)", "-1+1", "@cmd", "\t=1", "\r=1"} {
		got := Cell(in)
		if got != "'"+in {
			t.Fatalf("Cell(%q) = %q, attendu préfixe apostrophe", in, got)
		}
	}
	for _, in := range []string{"", "alice@example.com", "texte normal", "'déjà préfixé"} {
		if got := Cell(in); got != in {
			t.Fatalf("Cell(%q) modifié en %q", in, got)
		}
	}
}

func TestRowNeutralisesEachCell(t *testing.T) {
	got := Row([]string{"a@b.fr", "=HYPERLINK(\"x\")", "ok"})
	want := []string{"a@b.fr", "'=HYPERLINK(\"x\")", "ok"}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("cellule %d = %q, attendu %q", i, got[i], want[i])
		}
	}
}
