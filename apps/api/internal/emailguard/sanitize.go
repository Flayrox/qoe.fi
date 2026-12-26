// Package emailguard nettoie côté serveur le HTML d'une newsletter ou d'un
// e-mail écrit par un créateur, avant stockage et avant envoi.
//
// Politique : liste blanche de balises et d'attributs, suppression des
// balises actives (script, iframe, formulaire, SVG…), des gestionnaires
// d'événements, des styles dangereux, des images locales ou de suivi (pixel
// 1x1, SVG, data:, motifs de tracking) et des liens trompeurs. Les liens
// http(s)/mailto utiles sont conservés.
package emailguard

import (
	"html"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	xhtml "golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

// Report décrit ce que le nettoyage a retiré ou conservé.
type Report struct {
	RemovedElements []string // balises retirées (script, iframe, form, svg, ...)
	BlockedLinks    int      // liens supprimés/neutralisés (schéma interdit, trompeur, etc.)
	TrackingImages  int      // images supprimées (pixels 1x1, SVG, data:, local)
	Links           []string // domaines (host) des liens http(s) conservés, uniques, ordre stable
	ImageHosts      []string // domaines des images conservées, uniques
}

// Policy permet de restreindre les hôtes d'images autorisés.
type Policy struct {
	// AllowedImageHosts : vide = tous les hôtes https autorisés (sauf règles
	// ci-dessous). Non vide : l'hôte de l'image doit correspondre exactement
	// (casse ignorée) à l'une des entrées.
	AllowedImageHosts []string
}

// dangerousTags sont supprimées avec tout leur contenu.
var dangerousTags = map[string]bool{
	"script": true, "iframe": true, "frame": true, "frameset": true,
	"object": true, "embed": true, "form": true, "input": true,
	"button": true, "select": true, "textarea": true, "meta": true,
	"link": true, "base": true, "svg": true, "math": true, "video": true,
	"audio": true, "source": true, "canvas": true, "template": true,
	"noscript": true, "style": true, "applet": true, "portal": true,
	"xmp": true, "plaintext": true, "option": true, "optgroup": true,
	"fieldset": true, "legend": true, "datalist": true, "output": true,
	"dialog": true, "marquee": true, "bgsound": true, "keygen": true,
	"param": true, "track": true, "map": true, "area": true,
}

// allowedTags sont conservées (les autres balises inertes sont « dépliées »).
var allowedTags = map[string]bool{
	"p": true, "br": true, "hr": true,
	"h1": true, "h2": true, "h3": true, "h4": true,
	"a": true, "img": true,
	"ul": true, "ol": true, "li": true,
	"blockquote": true,
	"strong": true, "b": true, "em": true, "i": true, "u": true, "s": true,
	"span": true, "div": true,
	"table": true, "thead": true, "tbody": true, "tfoot": true,
	"tr": true, "td": true, "th": true,
	"figure": true, "figcaption": true,
	"pre": true, "code": true, "small": true, "sub": true, "sup": true,
}

// voidTags n'ont pas de fermeture.
var voidTags = map[string]bool{"br": true, "hr": true, "img": true}

// allowedStyleProps : mini-liste blanche de propriétés CSS sûres.
var allowedStyleProps = map[string]bool{
	"color": true, "background-color": true, "font-weight": true,
	"font-style": true, "text-decoration": true, "text-align": true,
	"margin": true, "padding": true, "border": true, "border-radius": true,
	"font-size": true, "line-height": true, "width": true, "height": true,
	"max-width": true,
}

var (
	styleForbiddenRe = regexp.MustCompile(`(?i)(expression|url\s*\(|javascript|vbscript|behavior|@import|\\|/\*|\*/)`)
	styleValueRe     = regexp.MustCompile(`^[#a-zA-Z0-9\s.,%()_\-]+$`)
	hostLikeRe       = regexp.MustCompile(`(?i)^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(/.*)?$`)
	imageHostRe      = regexp.MustCompile(`^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$`)
	trackingImgRe    = regexp.MustCompile(`(?i)(1x1|pixel|track|open\.gif|beacon|spacer)`)
)

// SanitizeHTML nettoie avec la politique par défaut.
func SanitizeHTML(raw string) (string, Report) {
	return SanitizeHTMLWithPolicy(raw, Policy{})
}

// SanitizeHTMLWithPolicy nettoie le HTML selon la politique donnée.
func SanitizeHTMLWithPolicy(raw string, pol Policy) (string, Report) {
	rep := Report{}
	if strings.TrimSpace(raw) == "" {
		return "", rep
	}
	ctx := &xhtml.Node{Type: xhtml.ElementNode, Data: "body", DataAtom: atom.Body}
	frag, err := xhtml.ParseFragment(strings.NewReader(raw), ctx)
	if err != nil || frag == nil {
		// HTML illisible ou vide : on renvoie le texte échappé, jamais du balisage brut.
		text := html.EscapeString(stripTagsLoose(raw))
		return text, rep
	}

	allowedHosts := make(map[string]bool, len(pol.AllowedImageHosts))
	for _, h := range pol.AllowedImageHosts {
		h = strings.ToLower(strings.TrimSpace(h))
		if h != "" {
			allowedHosts[h] = true
		}
	}

	seenLinks := map[string]bool{}
	seenImages := map[string]bool{}
	cleanNodes := make([]*xhtml.Node, 0, len(frag))
	for _, n := range frag {
		cleanNodes = append(cleanNodes, sanitizeNode(n, pol, allowedHosts, &rep, seenLinks, seenImages)...)
	}

	var b strings.Builder
	for _, n := range cleanNodes {
		if err := xhtml.Render(&b, n); err != nil {
			continue
		}
	}
	return strings.TrimSpace(b.String()), rep
}

func sanitizeNode(n *xhtml.Node, pol Policy, allowedHosts map[string]bool, rep *Report,
	seenLinks, seenImages map[string]bool) []*xhtml.Node {
	switch n.Type {
	case xhtml.TextNode:
		// Copie le texte (il sera échappé au rendu).
		return []*xhtml.Node{{Type: xhtml.TextNode, Data: n.Data}}
	case xhtml.CommentNode, xhtml.DoctypeNode:
		// Les commentaires peuvent cacher des conditionnels : supprimés.
		return nil
	case xhtml.DocumentNode:
		var out []*xhtml.Node
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			out = append(out, sanitizeNode(c, pol, allowedHosts, rep, seenLinks, seenImages)...)
		}
		return out
	case xhtml.ElementNode:
		tag := strings.ToLower(n.Data)
		if dangerousTags[tag] {
			rep.RemovedElements = append(rep.RemovedElements, tag)
			return nil
		}
		if tag == "html" || tag == "head" || tag == "body" {
			return sanitizeChildren(n, pol, allowedHosts, rep, seenLinks, seenImages)
		}
		if !allowedTags[tag] {
			// Balise inerte inconnue : on garde le contenu, pas la balise.
			rep.RemovedElements = append(rep.RemovedElements, tag)
			return sanitizeChildren(n, pol, allowedHosts, rep, seenLinks, seenImages)
		}

		el := &xhtml.Node{Type: xhtml.ElementNode, Data: tag, DataAtom: n.DataAtom}
		attrs, keep := sanitizeAttrs(tag, n.Attr, pol, allowedHosts, rep, seenLinks, seenImages)
		if !keep {
			// Élément retiré (image de suivi/locale) : pas de contenu pour img.
			if tag == "img" {
				return nil
			}
			return sanitizeChildren(n, pol, allowedHosts, rep, seenLinks, seenImages)
		}
		el.Attr = attrs
		if voidTags[tag] {
			return []*xhtml.Node{el}
		}
		children := sanitizeChildren(n, pol, allowedHosts, rep, seenLinks, seenImages)
		if tag == "a" {
			// Lien trompeur : texte visible ressemblant à une URL d'un autre hôte.
			if hrefHost := hostOfHref(attrValue(attrs, "href")); hrefHost != "" && hrefHost != "mailto" {
				if shownHost := visibleURLHost(plainText(children)); shownHost != "" && shownHost != hrefHost {
					rep.BlockedLinks++
					return children // texte seul, sans <a>
				}
			}
		}
		for _, c := range children {
			el.AppendChild(c)
		}
		return []*xhtml.Node{el}
	default:
		return nil
	}
}

func sanitizeChildren(n *xhtml.Node, pol Policy, allowedHosts map[string]bool, rep *Report,
	seenLinks, seenImages map[string]bool) []*xhtml.Node {
	var out []*xhtml.Node
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		out = append(out, sanitizeNode(c, pol, allowedHosts, rep, seenLinks, seenImages)...)
	}
	return out
}

// sanitizeAttrs filtre les attributs d'une balise autorisée. keep=false
// signifie que l'élément entier doit être retiré (image refusée).
func sanitizeAttrs(tag string, attrs []xhtml.Attribute, pol Policy, allowedHosts map[string]bool,
	rep *Report, seenLinks, seenImages map[string]bool) ([]xhtml.Attribute, bool) {

	out := make([]xhtml.Attribute, 0, len(attrs))
	attrMap := map[string]string{}
	for _, a := range attrs {
		key := strings.ToLower(a.Key)
		if key == "" || strings.HasPrefix(key, "on") || key == "srcdoc" || key == "formaction" || key == "xlink:href" {
			continue
		}
		attrMap[key] = a.Val
	}

	// Style filtré (commun à toutes les balises autorisées).
	if rawStyle, ok := attrMap["style"]; ok {
		if clean, hasDimOne := sanitizeStyle(rawStyle); clean != "" {
			if tag == "img" && hasDimOne {
				rep.TrackingImages++
				rep.RemovedElements = append(rep.RemovedElements, "img")
				return nil, false
			}
			out = append(out, xhtml.Attribute{Key: "style", Val: clean})
		} else if tag == "img" && hasDimOne {
			rep.TrackingImages++
			rep.RemovedElements = append(rep.RemovedElements, "img")
			return nil, false
		}
	}

	if title := strings.TrimSpace(attrMap["title"]); title != "" {
		out = append(out, xhtml.Attribute{Key: "title", Val: clampRunes(title, 300)})
	}

	switch tag {
	case "a":
		rawHref := strings.TrimSpace(attrMap["href"])
		cleanHref, host, allowed := sanitizeLinkHref(rawHref)
		if !allowed || host == "" {
			rep.BlockedLinks++
			return nil, false // l'appelant « déplie » l'ancre : texte seul
		}
		if !seenLinks[host] {
			seenLinks[host] = true
			rep.Links = append(rep.Links, host)
		}
		out = append(out,
			xhtml.Attribute{Key: "href", Val: cleanHref},
			xhtml.Attribute{Key: "rel", Val: "noopener noreferrer"},
			xhtml.Attribute{Key: "target", Val: "_blank"},
		)
	case "img":
		rawSrc := strings.TrimSpace(attrMap["src"])
		cleanSrc, host, ok := sanitizeImageSrc(rawSrc, pol, allowedHosts)
		if !ok {
			rep.TrackingImages++
			rep.RemovedElements = append(rep.RemovedElements, "img")
			return nil, false
		}
		// Dimensions : <= 1 px = pixel espion.
		for _, dimKey := range []string{"width", "height"} {
			if v, ok := attrMap[dimKey]; ok {
				if px, parsed := parsePx(v); parsed {
					if px <= 1 {
						rep.TrackingImages++
						rep.RemovedElements = append(rep.RemovedElements, "img")
						return nil, false
					}
					if px <= 2000 {
						out = append(out, xhtml.Attribute{Key: dimKey, Val: strconv.Itoa(int(px))})
					}
				}
			}
		}
		if alt, ok := attrMap["alt"]; ok {
			out = append(out, xhtml.Attribute{Key: "alt", Val: clampRunes(alt, 200)})
		}
		if !seenImages[host] {
			seenImages[host] = true
			rep.ImageHosts = append(rep.ImageHosts, host)
		}
		out = append(out, xhtml.Attribute{Key: "src", Val: cleanSrc})
	case "td", "th":
		for _, k := range []string{"colspan", "rowspan"} {
			if v, ok := attrMap[k]; ok {
				if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n > 0 && n <= 100 {
					out = append(out, xhtml.Attribute{Key: k, Val: strconv.Itoa(n)})
				}
			}
		}
	case "ol":
		if v, ok := attrMap["start"]; ok {
			if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n >= -10000 && n <= 10000 {
				out = append(out, xhtml.Attribute{Key: "start", Val: strconv.Itoa(n)})
			}
		}
	}
	return out, true
}

// attrValue retourne la valeur d'un attribut dans une liste.
func attrValue(attrs []xhtml.Attribute, key string) string {
	for _, a := range attrs {
		if a.Key == key {
			return a.Val
		}
	}
	return ""
}

// hostOfHref extrait l'hôte d'une URL http(s) déjà validée (mailto → "mailto").
func hostOfHref(href string) string {
	if strings.HasPrefix(strings.ToLower(href), "mailto:") {
		return "mailto"
	}
	u, err := url.Parse(href)
	if err != nil {
		return ""
	}
	return strings.ToLower(u.Hostname())
}

// plainText concatène le texte visible de nœuds reconstruits.
func plainText(nodes []*xhtml.Node) string {
	var b strings.Builder
	var walk func(n *xhtml.Node)
	walk = func(n *xhtml.Node) {
		if n.Type == xhtml.TextNode {
			b.WriteString(n.Data)
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	for _, n := range nodes {
		walk(n)
	}
	return strings.TrimSpace(b.String())
}

// sanitizeLinkHref valide un href de lien : http(s) ou mailto uniquement,
// sans identifiants (user:pass@). Retourne l'URL propre et son hôte.
func sanitizeLinkHref(raw string) (href, host string, ok bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", "", false
	}
	// Refuse les caractères de contrôle et espaces internes évidents.
	if strings.ContainsAny(raw, "\x00\r\n\t") {
		return "", "", false
	}
	lower := strings.ToLower(raw)
	if strings.HasPrefix(lower, "mailto:") {
		addr := strings.TrimSpace(raw[len("mailto:"):])
		if addr == "" || strings.ContainsAny(addr, " \t\r\n<>\"") || !strings.Contains(addr, "@") {
			return "", "", false
		}
		return "mailto:" + addr, "mailto", true
	}
	u, err := url.Parse(raw)
	if err != nil {
		return "", "", false
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "http" && scheme != "https" {
		return "", "", false
	}
	if u.Host == "" || u.Hostname() == "" {
		return "", "", false
	}
	// Identifiants dans l'URL : retirés (user:pass@host).
	u.User = nil
	host = strings.ToLower(u.Hostname())
	if host == "" || strings.ContainsAny(host, " \t\r\n") {
		return "", "", false
	}
	return u.String(), host, true
}

// sanitizeImageSrc valide une image : http(s) uniquement, pas de SVG, pas de
// motif de pixel espion, hôte autorisé si la politique le restreint.
func sanitizeImageSrc(raw string, _ Policy, allowedHosts map[string]bool) (src, host string, ok bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" || strings.ContainsAny(raw, "\x00\r\n\t") {
		return "", "", false
	}
	lower := strings.ToLower(raw)
	if strings.HasPrefix(lower, "data:") || strings.HasPrefix(lower, "cid:") ||
		strings.HasPrefix(lower, "file:") || strings.HasPrefix(lower, "javascript:") ||
		strings.HasPrefix(lower, "vbscript:") || strings.HasPrefix(lower, "blob:") {
		return "", "", false
	}
	u, err := url.Parse(raw)
	if err != nil {
		return "", "", false
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "http" && scheme != "https" {
		return "", "", false
	}
	if u.Host == "" || u.Hostname() == "" {
		return "", "", false
	}
	u.User = nil
	host = strings.ToLower(u.Hostname())
	if !imageHostRe.MatchString(host) {
		return "", "", false
	}
	if strings.HasSuffix(strings.ToLower(u.Path), ".svg") || strings.Contains(lower, "image/svg") {
		return "", "", false
	}
	if trackingImgRe.MatchString(lower) {
		return "", "", false
	}
	if len(allowedHosts) > 0 && !allowedHosts[host] {
		return "", "", false
	}
	return u.String(), host, true
}

// sanitizeStyle filtre l'attribut style : propriétés de la liste blanche,
// valeurs sans expression/url()/javascript/etc. Retourne aussi si une
// dimension width/height <= 1 px a été demandée (pixel espion).
func sanitizeStyle(raw string) (clean string, dimOne bool) {
	parts := strings.Split(raw, ";")
	kept := make([]string, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		idx := strings.Index(p, ":")
		if idx <= 0 {
			continue
		}
		prop := strings.ToLower(strings.TrimSpace(p[:idx]))
		val := strings.TrimSpace(p[idx+1:])
		if !allowedStyleProps[prop] || val == "" {
			continue
		}
		if styleForbiddenRe.MatchString(val) || !styleValueRe.MatchString(val) {
			continue
		}
		if prop == "width" || prop == "height" || prop == "max-width" {
			if px, ok := parsePx(val); ok && px <= 1 {
				dimOne = true
			}
		}
		kept = append(kept, prop+": "+val)
	}
	return strings.Join(kept, "; "), dimOne
}

// parsePx lit une dimension CSS/HTML simple (« 1 », « 1px », « 0 »).
func parsePx(raw string) (float64, bool) {
	s := strings.ToLower(strings.TrimSpace(raw))
	if strings.HasSuffix(s, "px") {
		s = strings.TrimSpace(strings.TrimSuffix(s, "px"))
	}
	if s == "" {
		return 0, false
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0, false
	}
	return f, true
}

// visibleURLHost reconnaît un texte d'ancre qui ressemble à une URL et
// retourne son hôte, sinon "".
func visibleURLHost(text string) string {
	t := strings.TrimSpace(text)
	if t == "" || strings.ContainsAny(t, " \t\r\n") {
		return ""
	}
	lower := strings.ToLower(t)
	if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") {
		u, err := url.Parse(t)
		if err != nil || u.Hostname() == "" {
			return ""
		}
		return strings.ToLower(u.Hostname())
	}
	// Domaine nu ou domaine/chemin (bon-site.fr/chemin).
	if hostLikeRe.MatchString(lower) {
		if i := strings.IndexAny(lower, "/:"); i > 0 {
			lower = lower[:i]
		}
		return lower
	}
	return ""
}

// clampRunes borne une chaîne en runes.
func clampRunes(s string, max int) string {
	r := []rune(s)
	if len(r) > max {
		return string(r[:max])
	}
	return s
}

// stripTagsLoose retire les balises d'un HTML illisible (repli texte).
func stripTagsLoose(raw string) string {
	var b strings.Builder
	inTag := false
	for _, r := range raw {
		switch r {
		case '<':
			inTag = true
		case '>':
			inTag = false
		default:
			if !inTag {
				b.WriteRune(r)
			}
		}
	}
	return b.String()
}
