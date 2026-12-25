package comms

import (
	"strings"
	"testing"
)

func TestHTMLToText_ParagraphsListsAndLinks(t *testing.T) {
	input := `<!DOCTYPE html><html><head><title>Titre ignoré</title><style>p{color:red}</style></head>
<body>
  <h1>Bonjour &amp; bienvenue</h1>
  <p>Premier paragraphe avec <strong>du gras</strong> et un&nbsp;lien <a href="https://qoe.fi/p/123">lire la suite</a>.</p>
  <p>Deuxième paragraphe.</p>
  <ul><li>Un</li><li>Deux</li></ul>
  <script>alert("x")</script>
  <p><a href="javascript:alert(1)">piège</a></p>
</body></html>`

	got := HTMLToText(input)

	for _, want := range []string{
		"Bonjour & bienvenue",
		"Premier paragraphe avec du gras et un lien lire la suite (https://qoe.fi/p/123).",
		"Deuxième paragraphe.",
		"- Un",
		"- Deux",
	} {
		if !strings.Contains(got, want) {
			t.Errorf("texte brut sans %q:\n%s", want, got)
		}
	}
	for _, forbidden := range []string{"Titre ignoré", "color:red", "alert(", "javascript:", "<p>", "<a "} {
		if strings.Contains(got, forbidden) {
			t.Errorf("texte brut contient du HTML/script interdit %q:\n%s", forbidden, got)
		}
	}
	if strings.Contains(got, "\n\n\n") {
		t.Errorf("trop de lignes vides consécutives:\n%q", got)
	}
}

func TestHTMLToText_BrAndEmpty(t *testing.T) {
	if got := HTMLToText("   "); got != "" {
		t.Errorf("HTML vide = %q, attendu vide", got)
	}
	got := HTMLToText("<p>Ligne 1</p><p>Ligne 2<br>Ligne 3</p>")
	if !strings.Contains(got, "Ligne 1\n\nLigne 2\nLigne 3") {
		t.Errorf("sauts de ligne inattendus: %q", got)
	}
}
