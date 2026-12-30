package articles

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"html"
	"net/url"
	"os"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/qoefi/api/internal/comms"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/publicurl"
)

// RenderedArticleEmail contient les métadonnées et le corps HTML rendu d'un email de parution.
type RenderedArticleEmail struct {
	FromName string
	Subject  string
	HTML     string
	// Text est l'alternative texte brut (multipart/alternative).
	Text            string
	ListUnsubscribe string
	PreviewText     string
}

// unsubscribeSecret rend le secret de signature des liens de désinscription.
// Aucun repli par défaut : un secret constant (donc public) rendrait les liens
// forgeables par n'importe qui — la forge est pire qu'une signature absente.
func unsubscribeSecret() string {
	return strings.TrimSpace(os.Getenv("NEWSLETTER_UNSUB_SECRET"))
}

// SignUnsubscribe génère une signature cryptographique HMAC-SHA256 infalsifiable
// pour la désinscription. Rend "" si le secret n'est pas configuré (fail-closed).
func SignUnsubscribe(pubID, email string) string {
	secret := unsubscribeSecret()
	if secret == "" {
		return ""
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(pubID + ":" + strings.ToLower(strings.TrimSpace(email))))
	return hex.EncodeToString(mac.Sum(nil))
}

// VerifyUnsubscribe valide de manière timing-safe (crypto/subtle) la signature de désinscription RFC 8058.
func VerifyUnsubscribe(pubID, email, sig string) bool {
	if pubID == "" || email == "" || sig == "" {
		return false
	}
	expected := SignUnsubscribe(pubID, email)
	if expected == "" {
		// Secret absent : aucune signature ne peut être valide.
		return false
	}
	return subtle.ConstantTimeCompare([]byte(expected), []byte(sig)) == 1
}

// BuildUnsubURL construit le lien de désinscription RFC 8058 One-Click.
func BuildUnsubURL(pubID, email string) string {
	sig := SignUnsubscribe(pubID, email)
	if sig == "" {
		// Sans secret, aucun lien signé : mieux vaut pas de lien qu'un lien
		// que le serveur refusera (ou qu'un lien forgeable).
		return ""
	}
	return fmt.Sprintf("%s/v1/newsletters/unsubscribe?pub=%s&email=%s&sig=%s",
		publicurl.Base(), url.QueryEscape(pubID), url.QueryEscape(email), sig)
}

// TruncateRunes coupe un texte à max caractères sans séparer un rune UTF-8.
// `preview[:140]` sur un texte accentué produit un octet invalide dans le
// preheader (« é » coupé en deux) : le client mail affiche alors un caractère
// de remplacement.
func TruncateRunes(s string, max int) string {
	if max <= 0 {
		return ""
	}
	runes := []rune(s)
	if len(runes) <= max {
		return s
	}
	return strings.TrimSpace(string(runes[:max])) + "…"
}

// PublicationPublicURL calcule l'URL racine d'un média.
func PublisherPublicURL(subdomain, customDomain pgtype.Text) string {
	if customDomain.Valid && customDomain.String != "" {
		return "https://" + customDomain.String
	}
	if subdomain.Valid && subdomain.String != "" {
		return fmt.Sprintf("https://%s.qoe.fi", subdomain.String)
	}
	return publicurl.Reader()
}

// ArticlePublicURL construit l'URL publique d'un article.
func ArticlePublicURL(subdomain, customDomain pgtype.Text, slug string) string {
	if customDomain.Valid && customDomain.String != "" {
		return "https://" + customDomain.String + "/" + url.PathEscape(slug)
	}
	if subdomain.Valid && subdomain.String != "" {
		return fmt.Sprintf("https://%s.qoe.fi/%s", subdomain.String, url.PathEscape(slug))
	}
	return publicurl.Reader() + "/p/" + url.PathEscape(slug)
}

// EmailLayoutOptions complète la coquille brandée des e-mails de type
// newsletter / campagne / import sans casser les appelants historiques.
type EmailLayoutOptions struct {
	// Lang : langue déclarée dans <html lang> ("fr" par défaut, "en" accepté).
	Lang string
	// ConsentText : phrase de pied de page expliquant pourquoi la personne
	// reçoit l'e-mail (texte brut). Vide = mention abonné(e) à la publication.
	ConsentText string
	// FooterNote : note créateur affichée dans le pied de page (offre Pro).
	FooterNote string
	// AccentColor : couleur d'accent (#rgb/#rrggbb) des liens de marque (offre Pro).
	AccentColor string
}

// ArticleReleaseStyle porte le branding optionnel d'une parution d'article
// (logo gratuit, nom affiché / couleur d'accent / note de pied Pro).
type ArticleReleaseStyle struct {
	FromName    string
	LogoURL     string
	AccentColor string
	FooterNote  string
}

var safeHexColorRe = regexp.MustCompile(`^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$`)

func normalizedAccent(raw, fallback string) string {
	s := strings.TrimSpace(raw)
	if safeHexColorRe.MatchString(s) {
		return strings.ToLower(s)
	}
	return fallback
}

// RenderEmailLayout compose un template HTML responsive haute délivrabilité (Dark/Light mode).
func RenderEmailLayout(pubName, pubLogoURL, pubURL, preheader, subject, bodyHTML, unsubURL, webLink string) string {
	return RenderEmailLayoutWithOptions(EmailLayoutOptions{}, pubName, pubLogoURL, pubURL, preheader, subject, bodyHTML, unsubURL, webLink)
}

// RenderEmailLayoutWithOptions est la coquille commune des e-mails de type
// newsletter / campagne / import. Utilise une table 600 px avec styles inline
// pour un rendu fiable sur Outlook Windows, Gmail et Apple Mail, plus un bloc
// @media (prefers-color-scheme: dark) pour les clients compatibles.
// Tout ce qui vient du créateur est du TEXTE échappé ici ; le corps (bodyHTML)
// reste du HTML assumé. Un lien de désabonnement vide n'est jamais rendu.
func RenderEmailLayoutWithOptions(opts EmailLayoutOptions, pubName, pubLogoURL, pubURL, preheader, subject, bodyHTML, unsubURL, webLink string) string {
	lang := strings.ToLower(strings.TrimSpace(opts.Lang))
	if lang != "en" {
		lang = "fr"
	}
	isEN := lang == "en"

	rawPubName := strings.TrimSpace(pubName)
	pubName = html.EscapeString(pubName)
	pubLogoURL = html.EscapeString(pubLogoURL)
	pubURL = html.EscapeString(pubURL)
	preheader = html.EscapeString(preheader)
	subject = html.EscapeString(subject)
	unsubURL = html.EscapeString(unsubURL)
	webLink = html.EscapeString(webLink)
	readerBase := html.EscapeString(publicurl.Reader())
	supportURL := html.EscapeString(publicurl.Reader() + "/support")
	// Le lien d'en-tête ne pointe jamais vers href="" (campagnes globales ou
	// imports sans publication) : repli sur l'origine publique qoe.fi.
	if strings.TrimSpace(pubURL) == "" {
		pubURL = readerBase
	}

	unsubLabel := "Se désabonner"
	webLabel := "Afficher dans le navigateur"
	if isEN {
		unsubLabel = "Unsubscribe"
		webLabel = "View in browser"
	}

	logoHTML := ""
	if pubLogoURL != "" {
		logoHTML = fmt.Sprintf(`<img src="%s" alt="%s" width="48" height="48" style="border-radius:10px;object-fit:cover;display:block;margin-bottom:12px;border:0;" />`, pubLogoURL, pubName)
	}

	links := make([]string, 0, 2)
	if unsubURL != "" {
		links = append(links, fmt.Sprintf(`<a href="%s" style="color:#71717a;text-decoration:underline;">%s</a>`, unsubURL, unsubLabel))
	}
	if webLink != "" {
		links = append(links, fmt.Sprintf(`<a href="%s" style="color:#71717a;text-decoration:underline;">%s</a>`, webLink, webLabel))
	}
	linksHTML := ""
	if len(links) > 0 {
		linksHTML = `<p style="margin:8px 0 0;">` + strings.Join(links, " · ") + `</p>`
	}

	footerNoteHTML := ""
	if note := strings.TrimSpace(opts.FooterNote); note != "" {
		footerNoteHTML = fmt.Sprintf(`<p style="margin:0 0 12px;color:#52525b;">%s</p>`, html.EscapeString(note))
	}

	consent := strings.TrimSpace(opts.ConsentText)
	if consent == "" {
		if isEN {
			if rawPubName != "" {
				consent = "You are receiving this email because you subscribed to " + rawPubName + "."
			} else {
				consent = "You are receiving this email because you subscribed to a publication on qoe.fi."
			}
		} else {
			if rawPubName != "" {
				consent = "Vous recevez cet e-mail car vous êtes abonné(e) à " + rawPubName + "."
			} else {
				consent = "Vous recevez cet e-mail car vous êtes abonné(e) à une publication sur qoe.fi."
			}
		}
	}

	senderLine := fmt.Sprintf(`Envoyé via <a href="%s" style="color:#71717a;text-decoration:underline;">qoe.fi</a>`, readerBase)
	if isEN {
		senderLine = fmt.Sprintf(`Sent via <a href="%s" style="color:#71717a;text-decoration:underline;">qoe.fi</a>`, readerBase)
	}
	if rawPubName != "" && !strings.EqualFold(rawPubName, "qoe.fi") {
		if isEN {
			senderLine = fmt.Sprintf(`Sent by <strong>%s</strong> via <a href="%s" style="color:#71717a;text-decoration:underline;">qoe.fi</a>`, pubName, readerBase)
		} else {
			senderLine = fmt.Sprintf(`Envoyé par <strong>%s</strong> via <a href="%s" style="color:#71717a;text-decoration:underline;">qoe.fi</a>`, pubName, readerBase)
		}
	}

	accent := normalizedAccent(opts.AccentColor, "#18181b")

	return fmt.Sprintf(`<!DOCTYPE html>
<html lang="%s">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>%s</title>
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    body { margin: 0; padding: 0; -webkit-text-size-adjust: 100%%; background-color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
    .email-body h1, .email-body h2 { color: #09090b; }
    .email-body p { margin: 0 0 18px; color: #27272a; }
    .email-body img { max-width: 100%%; height: auto; border-radius: 8px; margin: 16px 0; }
    .email-body blockquote { border-left: 3px solid %s; margin: 20px 0; padding-left: 18px; font-style: italic; color: #52525b; }
    @media (prefers-color-scheme: dark) {
      body, .email-bg { background-color: #09090b !important; }
      .email-container { background-color: #121215 !important; border-color: #27272a !important; }
      .email-header { border-bottom-color: #27272a !important; }
      .email-pub-link { color: #f4f4f5 !important; }
      .email-body, .email-body p, .email-body div { color: #d4d4d8 !important; }
      .email-body h1, .email-body h2, .email-title { color: #f4f4f5 !important; }
      .email-body blockquote { border-left-color: #f4f4f5 !important; color: #a1a1aa !important; }
      .email-paywall-card { background-color: #18181b !important; border-color: #27272a !important; }
      .email-paywall-card p { color: #d4d4d8 !important; }
      .email-footer { background-color: #0c0c0e !important; border-top-color: #27272a !important; color: #a1a1aa !important; }
      .email-footer p { color: #a1a1aa !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;-webkit-text-size-adjust:100%%;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <!-- Preheader caché RFC compliant -->
  <div style="display:none;font-size:1px;color:#f4f4f5;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">
    %s
  </div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%%" class="email-bg" style="background-color:#f4f4f5;width:100%%;margin:0;padding:24px 12px;">
    <tr>
      <td align="center" style="padding:0;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%%" class="email-container" style="max-width:600px;width:100%%;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e4e4e7;">
          <tr>
            <td class="email-header" style="padding:32px 36px 20px;border-bottom:1px solid #f4f4f5;">
              %s
              <a href="%s" class="email-pub-link" style="font-size:14px;font-weight:700;letter-spacing:-0.01em;text-decoration:none;color:#18181b;">%s</a>
            </td>
          </tr>
          <tr>
            <td class="email-body" style="padding:32px 36px;color:#18181b;font-size:16px;line-height:1.7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
              %s
            </td>
          </tr>
          <tr>
            <td class="email-footer" style="padding:24px 36px;border-top:1px solid #f4f4f5;font-size:13px;color:#71717a;line-height:1.6;background-color:#fafafa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
              %s
              <p style="margin:0;">%s</p>
              %s
              <p style="margin:16px 0 0;font-size:12px;color:#a1a1aa;">%s · <a href="%s" style="color:#71717a;text-decoration:underline;">Support</a></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
		lang,
		subject,
		accent,
		preheader,
		logoHTML,
		pubURL,
		pubName,
		bodyHTML,
		footerNoteHTML,
		html.EscapeString(consent),
		linksHTML,
		senderLine,
		supportURL,
	)
}

// StripHTML enlève les balises et compresse les espaces pour un aperçu texte propre.
func StripHTML(html string) string {
	re := regexp.MustCompile(`<[^>]*>`)
	text := re.ReplaceAllString(html, " ")
	spaces := regexp.MustCompile(`\s+`)
	return strings.TrimSpace(spaces.ReplaceAllString(text, " "))
}

// releaseVisibility normalise la visibilité d'un article pour l'e-mail.
func releaseVisibility(info db.GetArticleReleaseInfoRow) string {
	if v := string(info.Visibility); v != "" {
		return v
	}
	return VisPublic
}

// emailTeaser renvoie le contenu précédant le premier marqueur de coupure
// connu (mêmes marqueurs que SliceContentAtPaywall). Sans marqueur : "".
func emailTeaser(content string) string {
	cut := -1
	for _, marker := range paywallMarkers {
		if idx := strings.Index(content, marker); idx != -1 && (cut == -1 || idx < cut) {
			cut = idx
		}
	}
	if cut == -1 {
		return ""
	}
	return strings.TrimSpace(content[:cut])
}

// BuildArticleReleaseEmail compose l'email de parution d'un article façon Substack :
// titre, contenu complet formaté pour email ou teaser + CTA paywall si article premium.
func BuildArticleReleaseEmail(info db.GetArticleReleaseInfoRow, link, email string) RenderedArticleEmail {
	return BuildArticleReleaseEmailWithOptions(info, link, email, ArticleReleaseStyle{})
}

// BuildArticleReleaseEmailWithOptions applique en plus le branding de la
// publication (logo gratuit, nom affiché / couleur d'accent / note de pied Pro).
func BuildArticleReleaseEmailWithOptions(info db.GetArticleReleaseInfoRow, link, email string, style ArticleReleaseStyle) RenderedArticleEmail {
	pubName := strings.TrimSpace(style.FromName)
	if pubName == "" {
		pubName = info.PublisherName
	}
	logoURL := strings.TrimSpace(style.LogoURL)
	if logoURL == "" && info.PublisherLogoUrl.Valid {
		logoURL = strings.TrimSpace(info.PublisherLogoUrl.String)
	}
	btnBg := normalizedAccent(style.AccentColor, "#09090b")
	pubURL := PublisherPublicURL(info.Subdomain, info.CustomDomain)
	unsub := BuildUnsubURL(info.PublisherId, email)

	subject := info.Title
	if info.EmailSubject.Valid && strings.TrimSpace(info.EmailSubject.String) != "" {
		subject = info.EmailSubject.String
	}

	// Verrou : `isPremium` n'est qu'un des signaux. Un article réservé aux
	// MEMBRES/ABONNÉS/PALIER part lui aussi vers des boîtes mail sans
	// entitlement — il ne doit jamais y partir en clair.
	gated := info.IsPremium || !CheckContentAccess(releaseVisibility(info), UserEntitlements{}, nil)
	teaser := ""
	if gated {
		teaser = emailTeaser(info.Content)
	}

	body := fmt.Sprintf(`<h1 class="email-title" style="margin:0 0 20px;font-size:26px;line-height:1.25;color:#09090b;font-weight:700;">%s</h1>`, html.EscapeString(info.Title))
	gatedTitle := "Cet article est réservé aux abonnés payants"
	if releaseVisibility(info) == VisMembersOnly {
		gatedTitle = "Cet article est réservé aux membres"
	}

	if !gated {
		// Article libre : distribution intégrale du contenu façon Substack
		articleHTML := strings.TrimSpace(info.Content)
		if articleHTML != "" {
			body += fmt.Sprintf(`<div style="color:#27272a;line-height:1.75;font-size:16px;">%s</div>`, articleHTML)
		}
		body += fmt.Sprintf(`<div style="margin:36px 0 16px;text-align:center;"><a href="%s" style="display:inline-block;background:%s;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;font-size:14px;">Lire l'article sur %s →</a></div>`, html.EscapeString(link), btnBg, html.EscapeString(pubName))
	} else {
		// Teaser borné par un marqueur explicite ; sans marqueur, zéro contenu
		// verrouillé n'est exposé par email (jamais de repli « 2 paragraphes »).
		if teaser != "" {
			body += fmt.Sprintf(`<div style="color:#27272a;line-height:1.75;font-size:16px;">%s</div>`, teaser)
		}
		body += fmt.Sprintf(`
<div class="email-paywall-card" style="margin:28px 0;padding:24px;background:#f8f9fa;border-radius:12px;text-align:center;border:1px solid #e4e4e7;">
  <p style="margin:0 0 8px;font-weight:700;color:#18181b;font-size:16px;">%s</p>
  <p style="margin:0 0 20px;color:#71717a;font-size:14px;line-height:1.5;">Pour lire l'intégralité et soutenir %s, rejoignez les membres Premium.</p>
  <a href="%s" style="display:inline-block;background:%s;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;font-size:14px;">Lire l'article sur %s →</a>
</div>`, gatedTitle, html.EscapeString(pubName), html.EscapeString(link), btnBg, html.EscapeString(pubName))
	}

	preview := ""
	if info.EmailPreviewText.Valid && strings.TrimSpace(info.EmailPreviewText.String) != "" {
		preview = info.EmailPreviewText.String
	} else if gated {
		preview = TruncateRunes(StripHTML(teaser), 140)
		if preview == "" {
			preview = "Nouvel article réservé aux abonnés : " + info.Title
		}
	} else {
		preview = TruncateRunes(StripHTML(info.Content), 140)
		if preview == "" {
			preview = "Nouvel article : " + info.Title
		}
	}

	htmlPart := RenderEmailLayoutWithOptions(
		EmailLayoutOptions{
			FooterNote:  style.FooterNote,
			AccentColor: style.AccentColor,
		},
		pubName, logoURL, pubURL, preview, subject, body, unsub, link,
	)

	// Version texte : même contenu que le HTML (jamais le paywall en clair),
	// lisible sans images et appréciée des filtres anti-spam.
	var textBody strings.Builder
	textBody.WriteString(info.Title)
	textBody.WriteString("\n\n")
	if !gated {
		if plain := comms.HTMLToText(info.Content); plain != "" {
			textBody.WriteString(plain)
			textBody.WriteString("\n\n")
		}
	} else {
		if plain := comms.HTMLToText(teaser); plain != "" {
			textBody.WriteString(plain)
			textBody.WriteString("\n\n")
		}
		textBody.WriteString(gatedTitle)
		textBody.WriteString("\n\n")
		textBody.WriteString("Pour lire l'intégralité et soutenir " + pubName + ", rejoignez les membres Premium.\n\n")
	}
	textBody.WriteString("Lire l'article sur " + pubName + " : " + link + "\n\n")
	if note := strings.TrimSpace(style.FooterNote); note != "" {
		textBody.WriteString(note + "\n\n")
	}
	textBody.WriteString("Vous recevez cet e-mail car vous êtes abonné(e) à " + pubName + ".\n")
	if unsub != "" {
		textBody.WriteString("Se désabonner : " + unsub + "\n")
	}
	textBody.WriteString("Envoyé par " + pubName + " via qoe.fi — " + publicurl.Reader() + "")

	return RenderedArticleEmail{
		FromName:        pubName,
		Subject:         subject,
		HTML:            htmlPart,
		Text:            textBody.String(),
		ListUnsubscribe: unsub,
		PreviewText:     preview,
	}
}
