package articles

import (
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
	db "github.com/qoefi/api/internal/database"
)

func TestRenderEmailLayoutWithOptions_TableInlineDarkModeAndEscape(t *testing.T) {
	out := RenderEmailLayoutWithOptions(
		EmailLayoutOptions{
			Lang:        "fr",
			FooterNote:  "Merci <script>alert(1)</script> d'être là !",
			AccentColor: "#2563EB",
		},
		"Le Média Clair",
		"https://cdn.qoe.fi/logo.png",
		"https://clair.qoe.fi",
		"Un petit aperçu",
		"Titre de la lettre",
		"<p>Contenu</p>",
		"https://api.qoe.fi/v1/newsletters/unsubscribe?sig=abc",
		"https://clair.qoe.fi/lettre-1",
	)

	for _, want := range []string{
		`role="presentation"`,
		`max-width:600px`,
		`class="email-pub-link"`,
		`.email-pub-link { color: #f4f4f5 !important; }`,
		`.email-paywall-card { background-color: #18181b !important;`,
		`border-left: 3px solid #2563eb;`,
		`Merci &lt;script&gt;alert(1)&lt;/script&gt; d&#39;être là !`,
		`Se désabonner`,
		`Afficher dans le navigateur`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("RenderEmailLayoutWithOptions ne contient pas %q", want)
		}
	}
	if strings.Contains(out, "<script>alert(1)</script>") {
		t.Error("FooterNote non échappée !")
	}
}

func TestRenderEmailLayoutWithOptions_EnglishFooter(t *testing.T) {
	out := RenderEmailLayoutWithOptions(
		EmailLayoutOptions{Lang: "en"},
		"The Clear Paper",
		"",
		"https://clear.qoe.fi",
		"Preview",
		"Hello",
		"<p>Body</p>",
		"https://api.qoe.fi/v1/newsletters/unsubscribe?sig=abc",
		"https://clear.qoe.fi/issue-1",
	)

	for _, want := range []string{
		`<html lang="en">`,
		`Unsubscribe`,
		`View in browser`,
		`You are receiving this email because you subscribed to The Clear Paper.`,
		`Sent by <strong>The Clear Paper</strong> via`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("footer EN ne contient pas %q", want)
		}
	}
	for _, forbidden := range []string{
		`Se désabonner`,
		`Afficher dans le navigateur`,
		`Vous recevez cet e-mail`,
		`Envoyé par`,
	} {
		if strings.Contains(out, forbidden) {
			t.Errorf("footer EN contient encore du FR : %q", forbidden)
		}
	}
}

func TestBuildArticleReleaseEmailWithOptions_BrandingAndPaywall(t *testing.T) {
	info := db.GetArticleReleaseInfoRow{
		ID:               "art_brand_1",
		Title:            "Enquête exclusive",
		Slug:             "enquete-exclusive",
		Visibility:       "SUBSCRIBERS_ONLY",
		IsPremium:        true,
		Content:          "<p>Teaser public</p><!--paywall--><p>SECRET_PAYWALL_BODY</p>",
		PublisherId:      "pub_1",
		PublisherName:    "Média Base",
		PublisherLogoUrl: pgtype.Text{String: "https://cdn.qoe.fi/pub-logo.png", Valid: true},
	}

	rendered := BuildArticleReleaseEmailWithOptions(info, "https://media.qoe.fi/enquete-exclusive", "reader@test.dev", ArticleReleaseStyle{
		FromName:    "Média Pro",
		AccentColor: "#0F766E",
		FooterNote:  "Édition du dimanche",
	})

	if rendered.FromName != "Média Pro" {
		t.Errorf("FromName = %q, attendu Média Pro", rendered.FromName)
	}
	for _, want := range []string{
		"https://cdn.qoe.fi/pub-logo.png",
		"background:#0f766e;",
		"Édition du dimanche",
		"Teaser public",
		`class="email-paywall-card"`,
		`class="email-title"`,
	} {
		if !strings.Contains(rendered.HTML, want) {
			t.Errorf("HTML parution ne contient pas %q", want)
		}
	}
	if !strings.Contains(rendered.Text, "Édition du dimanche") {
		t.Error("Text parution ne contient pas FooterNote")
	}
	if strings.Contains(rendered.HTML, "SECRET_PAYWALL_BODY") || strings.Contains(rendered.Text, "SECRET_PAYWALL_BODY") {
		t.Error("fuite du contenu paywall dans la parution brandée !")
	}
}
