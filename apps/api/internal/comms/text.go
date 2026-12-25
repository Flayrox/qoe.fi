package comms

import (
	"strings"

	"golang.org/x/net/html"
)

// HTMLToText convertit un corps HTML en alternative texte brut lisible
// (multipart/alternative). Raisons : les filtres anti-spam pénalisent un
// message HTML sans version texte, et certains lecteurs n'affichent que le
// texte. Le rendu garde les paragraphes, les listes et les liens utiles
// (texte + URL), et ignore les styles, scripts et le <head>.
func HTMLToText(input string) string {
	if strings.TrimSpace(input) == "" {
		return ""
	}

	tokenizer := html.NewTokenizer(strings.NewReader(input))
	out := make([]byte, 0, len(input)/2)
	skipDepth := 0
	pendingSpace := false

	type linkFrame struct {
		href  string
		start int
	}
	var links []linkFrame

	trimTrailingSpaces := func() {
		for len(out) > 0 && out[len(out)-1] == ' ' {
			out = out[:len(out)-1]
		}
	}

	// addBreaks garantit au moins n retours ligne entre deux blocs, sans
	// jamais dépasser deux (pas de respiration excessive).
	addBreaks := func(n int) {
		pendingSpace = false
		trimTrailingSpaces()
		if len(out) == 0 {
			return
		}
		have := 0
		for i := len(out) - 1; i >= 0 && out[i] == '\n'; i-- {
			have++
		}
		for ; have < n; have++ {
			out = append(out, '\n')
		}
	}

	appendText := func(text string) {
		for _, r := range text {
			switch r {
			case ' ', '\t', '\n', '\r', '\u00a0':
				pendingSpace = true
			default:
				if pendingSpace {
					trimTrailingSpaces()
					if len(out) > 0 && out[len(out)-1] != '\n' {
						out = append(out, ' ')
					}
					pendingSpace = false
				}
				out = append(out, string(r)...)
			}
		}
	}

	isSkippedTag := func(tag string) bool {
		switch tag {
		case "head", "script", "style", "title", "noscript", "template":
			return true
		}
		return false
	}

	for {
		tt := tokenizer.Next()
		switch tt {
		case html.ErrorToken:
			return strings.TrimSpace(string(out))

		case html.TextToken:
			if skipDepth > 0 {
				continue
			}
			appendText(string(tokenizer.Text()))

		case html.StartTagToken, html.SelfClosingTagToken:
			nameBytes, hasAttr := tokenizer.TagName()
			tag := strings.ToLower(string(nameBytes))
			if isSkippedTag(tag) {
				if tt == html.StartTagToken {
					skipDepth++
				}
				continue
			}
			if skipDepth > 0 {
				continue
			}
			if tag == "br" || tag == "hr" {
				addBreaks(1)
				continue
			}
			if tag == "li" {
				addBreaks(1)
				pendingSpace = false
				out = append(out, "- "...)
				continue
			}
			if isBlockTag(tag) {
				if tag == "td" || tag == "th" {
					addBreaks(1)
				} else {
					addBreaks(2)
				}
			}
			if tag == "a" {
				href := ""
				if hasAttr {
					for {
						key, val, more := tokenizer.TagAttr()
						if strings.EqualFold(string(key), "href") {
							href = sanitizeTextHref(string(val))
						}
						if !more {
							break
						}
					}
				}
				trimTrailingSpaces()
				links = append(links, linkFrame{href: href, start: len(out)})
			}

		case html.EndTagToken:
			nameBytes, _ := tokenizer.TagName()
			tag := strings.ToLower(string(nameBytes))
			if isSkippedTag(tag) {
				if skipDepth > 0 {
					skipDepth--
				}
				continue
			}
			if skipDepth > 0 {
				continue
			}
			if tag == "a" && len(links) > 0 {
				frame := links[len(links)-1]
				links = links[:len(links)-1]
				pendingSpace = false
				visible := strings.TrimSpace(string(out[frame.start:]))
				if frame.href != "" && visible != "" && !strings.Contains(visible, frame.href) {
					out = append(out, []byte(" ("+frame.href+")")...)
				}
				continue
			}
			if tag == "li" {
				addBreaks(1)
				continue
			}
			if isBlockTag(tag) {
				if tag == "td" || tag == "th" {
					addBreaks(1)
				} else {
					addBreaks(2)
				}
			}
		}
	}
}

func isBlockTag(tag string) bool {
	switch tag {
	case "p", "div", "section", "article", "header", "footer", "main",
		"table", "thead", "tbody", "tfoot", "tr", "td", "th",
		"ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre":
		return true
	}
	return false
}

// sanitizeTextHref n'expose en texte que les liens utiles et sûrs
// (http/https/mailto) : pas de javascript: ni de data: dans la version texte.
func sanitizeTextHref(href string) string {
	h := strings.TrimSpace(href)
	lower := strings.ToLower(h)
	if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") || strings.HasPrefix(lower, "mailto:") {
		return h
	}
	return ""
}
