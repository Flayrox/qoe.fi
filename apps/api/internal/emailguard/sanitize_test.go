package emailguard

import (
	"strings"
	"testing"
)

func contains(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}

func TestSanitizeHTML_RemovesActiveContent(t *testing.T) {
	raw := `<p>Bonjour</p><script>alert(1)</script><iframe src="https://evil.test"></iframe>` +
		`<form action="https://evil.test"><input name="x"></form><svg onload="alert(2)"><circle/></svg>` +
		`<p onclick="steal()" onerror="x()">Texte</p>`
	clean, rep := SanitizeHTML(raw)
	for _, bad := range []string{"script", "iframe", "form", "input", "svg", "onclick", "onerror", "alert"} {
		if strings.Contains(strings.ToLower(clean), bad) {
			t.Fatalf("contenu dangereux conservé (%s): %s", bad, clean)
		}
	}
	if !strings.Contains(clean, "Bonjour") || !strings.Contains(clean, "Texte") {
		t.Fatalf("texte légitime perdu: %s", clean)
	}
	for _, tag := range []string{"script", "iframe", "form", "svg"} {
		if !contains(rep.RemovedElements, tag) {
			t.Fatalf("rapport ne mentionne pas %s: %+v", tag, rep)
		}
	}
}

func TestSanitizeHTML_Links(t *testing.T) {
	raw := `<a href="javascript:alert(1)">clic</a>` +
		`<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">data</a>` +
		`<a href="https://user:pass@exemple.fr/page">bon lien</a>` +
		`<a href="https://bon-site.fr/page">https://autre-site.fr/page</a>` +
		`<a href="mailto:aide@qoe.fi">écrire</a>`
	clean, rep := SanitizeHTML(raw)
	if strings.Contains(clean, "javascript:") || strings.Contains(clean, "data:text") {
		t.Fatalf("lien interdit conservé: %s", clean)
	}
	if strings.Contains(clean, "pass@") || strings.Contains(clean, "user:") {
		t.Fatalf("identifiants URL conservés: %s", clean)
	}
	// Lien trompeur : neutralisé (texte seul, sans <a>).
	if strings.Contains(clean, `href="https://bon-site.fr/page"`) {
		t.Fatalf("lien trompeur conservé: %s", clean)
	}
	if !strings.Contains(clean, "https://autre-site.fr/page") {
		t.Fatalf("texte du lien trompeur perdu: %s", clean)
	}
	if !strings.Contains(clean, `href="https://exemple.fr/page"`) {
		t.Fatalf("lien utile perdu: %s", clean)
	}
	if !strings.Contains(clean, `rel="noopener noreferrer"`) || !strings.Contains(clean, `target="_blank"`) {
		t.Fatalf("rel/target absents: %s", clean)
	}
	if !contains(rep.Links, "exemple.fr") || !contains(rep.Links, "bon-site.fr") {
		t.Fatalf("hôtes des liens absents du rapport: %+v", rep.Links)
	}
	if rep.BlockedLinks < 3 {
		t.Fatalf("BlockedLinks = %d, attendu >= 3", rep.BlockedLinks)
	}
}

func TestSanitizeHTML_Images(t *testing.T) {
	raw := `<img src="https://cdn.qoe.fi/logo.png" alt="logo" width="200" height="40">` +
		`<img src="https://track.test/open.gif?id=1" width="1" height="1">` +
		`<img src="https://cdn.qoe.fi/pix.png" style="width:1px;height:1px">` +
		`<img src="file:///etc/passwd">` +
		`<img src="/images/local.png">` +
		`<img src="data:image/png;base64,AAAA">` +
		`<img src="https://cdn.qoe.fi/logo.svg">`
	clean, rep := SanitizeHTML(raw)
	if !strings.Contains(clean, `src="https://cdn.qoe.fi/logo.png"`) {
		t.Fatalf("image légitime perdue: %s", clean)
	}
	for _, bad := range []string{"open.gif", "pix.png", "file:///", "/images/local.png", "data:image", "logo.svg"} {
		if strings.Contains(clean, bad) {
			t.Fatalf("image interdite conservée (%s): %s", bad, clean)
		}
	}
	if rep.TrackingImages < 6 {
		t.Fatalf("TrackingImages = %d, attendu >= 6", rep.TrackingImages)
	}
	if !contains(rep.ImageHosts, "cdn.qoe.fi") {
		t.Fatalf("hôte d'image absent du rapport: %+v", rep.ImageHosts)
	}
}

func TestSanitizeHTML_AllowedImageHosts(t *testing.T) {
	raw := `<img src="https://cdn.qoe.fi/a.png"><img src="https://evil.test/b.png">`
	clean, _ := SanitizeHTMLWithPolicy(raw, Policy{AllowedImageHosts: []string{"cdn.qoe.fi"}})
	if !strings.Contains(clean, "cdn.qoe.fi/a.png") {
		t.Fatalf("image autorisée perdue: %s", clean)
	}
	if strings.Contains(clean, "evil.test") {
		t.Fatalf("image d'un hôte non autorisé conservée: %s", clean)
	}
}

func TestSanitizeHTML_StyleAndComments(t *testing.T) {
	raw := `<p style="color: #ff0000; background-image: url(javascript:alert(1)); width: expression(alert(1))">Texte</p>` +
		`<!--[if mso]><script>alert(1)</script><![endif]-->` +
		`<style>body{display:none}</style>`
	clean, _ := SanitizeHTML(raw)
	if strings.Contains(clean, "expression") || strings.Contains(clean, "url(") || strings.Contains(clean, "javascript") {
		t.Fatalf("style dangereux conservé: %s", clean)
	}
	if !strings.Contains(clean, "color: #ff0000") {
		t.Fatalf("style sûr retiré: %s", clean)
	}
	if strings.Contains(clean, "<!--") || strings.Contains(clean, "display:none") {
		t.Fatalf("commentaire ou <style> conservé: %s", clean)
	}
}

func TestSanitizeHTML_LegitimateContentKept(t *testing.T) {
	raw := `<h1>Titre</h1><p style="color: #336699; text-align: center">Un <strong>paragraphe</strong>.</p>` +
		`<ul><li>Un</li><li>Deux</li></ul><blockquote>Citation</blockquote>` +
		`<a href="https://qoe.fi/article">lire</a><img src="https://cdn.qoe.fi/logo.png" alt="logo" width="120">`
	clean, rep := SanitizeHTML(raw)
	for _, want := range []string{"<h1>Titre</h1>", "<strong>paragraphe</strong>", "<li>Un</li>",
		"<blockquote>Citation</blockquote>", `href="https://qoe.fi/article"`, `src="https://cdn.qoe.fi/logo.png"`,
		"color: #336699", "text-align: center"} {
		if !strings.Contains(clean, want) {
			t.Fatalf("élément légitime perdu (%s): %s", want, clean)
		}
	}
	if rep.BlockedLinks != 0 || rep.TrackingImages != 0 {
		t.Fatalf("faux positifs: %+v", rep)
	}
}

func TestSanitizeHTML_MalformedDoesNotCrash(t *testing.T) {
	for _, raw := range []string{"<p>non fermé <script>alert(1)", "<<<>>>", "texte sans balise", ""} {
		_, _ = SanitizeHTML(raw)
	}
}
