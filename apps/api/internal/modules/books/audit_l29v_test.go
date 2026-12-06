package books

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"io"
	"regexp"
	"strings"
	"testing"
	"time"
)

// readEPUB rend le contenu des fichiers de l'archive, indexé par nom.
func readEPUB(t *testing.T, data []byte) map[string]string {
	t.Helper()
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatalf("zip: %v", err)
	}
	files := map[string]string{}
	for _, file := range reader.File {
		rc, err := file.Open()
		if err != nil {
			t.Fatalf("open %s: %v", file.Name, err)
		}
		body, err := io.ReadAll(rc)
		_ = rc.Close()
		if err != nil {
			t.Fatalf("read %s: %v", file.Name, err)
		}
		files[file.Name] = string(body)
	}
	return files
}

// TestAuditL29V_EpubIdentifierIsUUID : `dc:identifier` valait
// `urn:uuid:<nanos>` — ce n'est pas un UUID (RFC 4122) : epubcheck le rejette
// et les bibliothèques de lecture ne peuvent pas rapprocher l'ouvrage.
func TestAuditL29V_EpubIdentifierIsUUID(t *testing.T) {
	data, err := BuildEPUB("Mon livre", "Jeanne",
		[]Chapter{{Title: "Un", HTML: "<p>Texte</p>"}},
		time.Date(2026, 11, 22, 10, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatalf("BuildEPUB: %v", err)
	}
	opf := readEPUB(t, data)["OEBPS/content.opf"]
	m := regexp.MustCompile(`<dc:identifier id="bookid">([^<]+)</dc:identifier>`).FindStringSubmatch(opf)
	if m == nil {
		t.Fatalf("dc:identifier absent : %s", opf)
	}
	valid := regexp.MustCompile(`^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
	if !valid.MatchString(m[1]) {
		t.Fatalf("dc:identifier = %q, attendu un UUID RFC 4122", m[1])
	}
}

// TestAuditL29V_EpubChaptersAreWellFormedXHTML : les entités HTML nommées
// (`&nbsp;`, `&laquo;`…) et un `&` nu restaient tels quels ; en XHTML/XML ce
// sont des entités non déclarées, donc chaque chapitre importé est illisible.
// TestAuditL29V_EpubChapterHTMLIsSanitized : le corps d'article partait brut
// dans le XHTML de l'EPUB ; un script ou un gestionnaire d'événement pouvait
// donc être exécuté par un lecteur de livres, hors du navigateur et de sa CSP.
func TestAuditL29V_EpubChapterHTMLIsSanitized(t *testing.T) {
	data, err := BuildEPUB("Mon livre", "Jeanne",
		[]Chapter{{Title: "Un", HTML: `<p onclick="alert(1)">ok</p><script>alert(1)</script><img src="https://cdn.qoe.fi/a.jpg" onerror="alert(1)"><a href="javascript:alert(1)">lien</a>`}},
		time.Date(2026, 12, 6, 10, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatalf("BuildEPUB: %v", err)
	}
	page := readEPUB(t, data)["OEBPS/chap001.xhtml"]
	for _, forbidden := range []string{"<script", "onclick", "onerror", "javascript:"} {
		if strings.Contains(page, forbidden) {
			t.Fatalf("EPUB contient %q : %s", forbidden, page)
		}
	}
	if !strings.Contains(page, "https://cdn.qoe.fi/a.jpg") {
		t.Fatalf("image légitime retirée : %s", page)
	}
}

func TestAuditL29V_EpubChaptersAreWellFormedXHTML(t *testing.T) {
	data, err := BuildEPUB("Mon livre", "Jeanne",
		[]Chapter{{Title: "Un", HTML: `<p>Un&nbsp;mot &amp; &laquo; cité &raquo; — AT&T</p>`}},
		time.Date(2026, 11, 22, 10, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatalf("BuildEPUB: %v", err)
	}
	page := readEPUB(t, data)["OEBPS/chap001.xhtml"]
	if page == "" {
		t.Fatal("chap001.xhtml absent")
	}
	decoder := xml.NewDecoder(strings.NewReader(page))
	for {
		_, err := decoder.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			t.Fatalf("chapitre XHTML mal formé : %v", err)
		}
	}
}
