package workers

import (
	"strings"
	"testing"

	"github.com/qoefi/api/internal/publicurl"
)

func TestInjectConfirmLink_replacesEscapedPlaceholderInHTML(t *testing.T) {
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "confirm-test-secret")
	t.Setenv("QOE_CONFIRM_BASE_URL", "https://api.qoe.test")
	base := publicurl.Base()
	pubID, email := "pub_test", "moi@example.test"
	placeholder := buildConfirmURL(base, pubID, email, "TOKEN")

	// La coquille échappe l'URL dans le HTML (&amp;) et la garde brute en texte.
	htmlPart := `<a href="` + strings.ReplaceAll(placeholder, "&", "&amp;") + `">Confirmer</a>`
	textPart := "Confirmer : " + placeholder

	gotHTML, gotText := injectConfirmLink(htmlPart, textPart, base, pubID, email, "real-token")
	if strings.Contains(gotHTML, "TOKEN") {
		t.Fatalf("placeholder TOKEN restant dans le HTML : %s", gotHTML)
	}
	if strings.Contains(gotText, "TOKEN") {
		t.Fatalf("placeholder TOKEN restant dans le texte : %s", gotText)
	}
	if !strings.Contains(gotHTML, "token=real-token") {
		t.Errorf("vrai jeton absent du HTML : %s", gotHTML)
	}
	if !strings.Contains(gotText, "token=real-token") {
		t.Errorf("vrai jeton absent du texte : %s", gotText)
	}
	if !strings.Contains(gotHTML, "&amp;") {
		t.Errorf("le HTML doit garder les & échappés : %s", gotHTML)
	}
}
