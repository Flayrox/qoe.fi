package emailtrack

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/testutil"
)

var poolTest *pgxpool.Pool

func TestMain(m *testing.M) {
	poolTest = testutil.MustPoolMain()
	code := m.Run()
	if poolTest != nil {
		testutil.Cleanup()
	}
	os.Exit(code)
}

func requirePool(t *testing.T) {
	t.Helper()
	if poolTest == nil {
		t.Fatal("PostgreSQL de test indisponible : lancez `pnpm db:local:start` à la racine du dépôt")
	}
}

const testPubID = "pub_emailtrack_test"

func seedTrackingEnv(t *testing.T, ctx context.Context) {
	t.Helper()
	requirePool(t)
	if _, err := poolTest.Exec(ctx, `DELETE FROM "EmailClick" WHERE "publisherId" = $1`, testPubID); err != nil {
		t.Fatalf("cleanup clicks: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `DELETE FROM "EmailTrackedLink" WHERE "publisherId" = $1`, testPubID); err != nil {
		t.Fatalf("cleanup links: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `DELETE FROM "NewsletterIssue" WHERE id IN ('et_msg_1', 'et_msg_2')`); err != nil {
		t.Fatalf("cleanup issue: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `DELETE FROM "Publisher" WHERE id = $1`, testPubID); err != nil {
		t.Fatalf("cleanup publisher: %v", err)
	}
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "Publisher" (id, name, slug, "updatedAt") VALUES ($1, 'Pub Tracking', 'pub-tracking', now())`,
		testPubID); err != nil {
		t.Fatalf("publisher: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "NewsletterIssue" (id, "publisherId", subject, html, status, "createdAt", "updatedAt")
		VALUES ('et_msg_1', $1, 'Lettre de test', '<p>corps</p>', 'SENT', now(), now())`,
		testPubID); err != nil {
		t.Fatalf("issue: %v", err)
	}
	t.Cleanup(func() {
		_, _ = poolTest.Exec(context.Background(), `DELETE FROM "EmailClick" WHERE "publisherId" = $1`, testPubID)
		_, _ = poolTest.Exec(context.Background(), `DELETE FROM "EmailTrackedLink" WHERE "publisherId" = $1`, testPubID)
		_, _ = poolTest.Exec(context.Background(), `DELETE FROM "NewsletterIssue" WHERE id = 'et_msg_1'`)
		_, _ = poolTest.Exec(context.Background(), `DELETE FROM "Publisher" WHERE id = $1`, testPubID)
	})
}

func tokenFromHTML(t *testing.T, body string) string {
	t.Helper()
	idx := strings.Index(body, ClickPathPrefix)
	if idx < 0 {
		t.Fatalf("URL de suivi absente du HTML : %s", body)
	}
	rest := body[idx+len(ClickPathPrefix):]
	end := strings.IndexAny(rest, "\"' <")
	if end >= 0 {
		rest = rest[:end]
	}
	if rest == "" {
		t.Fatal("jeton vide dans le HTML")
	}
	return rest
}

func TestTrackHTMLText_RewritesContentAndSkipsSensitive(t *testing.T) {
	ctx := context.Background()
	seedTrackingEnv(t, ctx)

	body := `<p>` +
		`<a href="https://example.test/article?a=1&amp;b=2">Lire</a> ` +
		`<a href='https://example.test/autre'>Autre</a> ` +
		`<a href="mailto:hello@example.test">Mail</a> ` +
		`<a href="#haut">Haut</a> ` +
		`<a href="https://api.qoe.fi/v1/newsletters/unsubscribe?pub=p&amp;email=e@test.dev&amp;sig=x">Désabonnement</a>` +
		`</p>`
	text := "Lire : https://example.test/page. Et https://api.qoe.fi/v1/newsletters/unsubscribe?pub=p&email=e"

	ref := MessageRef{Type: TypeNewsletterIssue, ID: "et_msg_1", PublisherID: testPubID}
	outHTML, outText := TrackHTMLText(ctx, poolTest, ref, "Reader@Test.dev", "https://api.qoe.fi", body, text, nil)

	if !strings.Contains(outHTML, "https://api.qoe.fi"+ClickPathPrefix) {
		t.Fatalf("lien suivi absent du HTML : %s", outHTML)
	}
	if strings.Contains(outHTML, `href="https://example.test/article`) {
		t.Fatal("la destination d'origine ne doit plus être dans href")
	}
	// Liens sensibles et non web intacts.
	for _, want := range []string{
		`href="mailto:hello@example.test"`,
		`href="#haut"`,
		`href="https://api.qoe.fi/v1/newsletters/unsubscribe?pub=p&amp;email=e@test.dev&amp;sig=x"`,
		`href='https://example.test/autre'`, // devient suivi aussi, mais guillemets conservés
	} {
		if want == `href='https://example.test/autre'` {
			continue
		}
		if !strings.Contains(outHTML, want) {
			t.Errorf("lien à ne pas toucher modifié : %s", want)
		}
	}
	if strings.Contains(outText, "https://example.test/page") {
		t.Errorf("lien texte encore en clair : %s", outText)
	}
	textIdx := strings.Index(outText, ClickPathPrefix)
	if textIdx < 0 {
		t.Errorf("lien texte non réécrit : %s", outText)
	} else {
		rest := outText[textIdx+len(ClickPathPrefix):]
		end := strings.IndexAny(rest, " .")
		if end < 0 || rest[end] != '.' {
			t.Errorf("ponctuation finale perdue dans le texte : %s", outText)
		}
	}
	if !strings.Contains(outText, "/v1/newsletters/unsubscribe?pub=p&email=e") {
		t.Errorf("lien de désinscription texte modifié : %s", outText)
	}

	// Les deux destinations du corps sont stockées côté serveur, en minuscules.
	rows, err := poolTest.Query(ctx, `
		SELECT token, email, "destinationUrl", "messageType", "messageId", "publisherId"
		FROM "EmailTrackedLink" WHERE "messageId" = 'et_msg_1' ORDER BY "destinationUrl"`)
	if err != nil {
		t.Fatalf("query links: %v", err)
	}
	defer rows.Close()
	dests := map[string]bool{}
	tokens := map[string]string{}
	count := 0
	for rows.Next() {
		var token, email, dest, msgType, msgID, pub string
		if err := rows.Scan(&token, &email, &dest, &msgType, &msgID, &pub); err != nil {
			t.Fatalf("scan: %v", err)
		}
		count++
		if email != "reader@test.dev" || msgType != TypeNewsletterIssue || msgID != "et_msg_1" || pub != testPubID {
			t.Errorf("ligne lien inattendue : %s %s %s %s", email, msgType, msgID, pub)
		}
		if strings.Contains(token, "@") || strings.Contains(token, "example.test") {
			t.Errorf("jeton non opaque : %q", token)
		}
		dests[dest] = true
		tokens[dest] = token
	}
	if count != 3 {
		t.Fatalf("liens stockés = %d, attendu 3 (2 HTML + 1 texte)", count)
	}
	if !dests["https://example.test/article?a=1&b=2"] || !dests["https://example.test/autre"] || !dests["https://example.test/page"] {
		t.Fatalf("destinations stockées inattendues : %+v", dests)
	}

	// Réécriture idempotente : le même lien ne crée pas une nouvelle ligne
	// et garde le même jeton.
	outAgain, _ := TrackHTMLText(ctx, poolTest, ref, "reader@test.dev",
		"https://api.qoe.fi", `<a href="https://example.test/article?a=1&amp;b=2">Lire</a>`, "", nil)
	if tokenFromHTML(t, outAgain) != tokens["https://example.test/article?a=1&b=2"] {
		t.Fatal("le jeton doit être réutilisé pour le même message, e-mail et destination")
	}
	var stored int
	if err := poolTest.QueryRow(ctx, `SELECT COUNT(*)::int FROM "EmailTrackedLink" WHERE "messageId" = 'et_msg_1'`).Scan(&stored); err != nil {
		t.Fatalf("count: %v", err)
	}
	if stored != 3 {
		t.Fatalf("lignes après réécriture idempotente = %d, attendu 3", stored)
	}
}

func TestRecordClick_CountsPerLinkAndEmail(t *testing.T) {
	ctx := context.Background()
	seedTrackingEnv(t, ctx)
	ref := MessageRef{Type: TypeNewsletterIssue, ID: "et_msg_1", PublisherID: testPubID}

	htmlA, _ := TrackHTMLText(ctx, poolTest, ref, "a@test.dev", "https://api.qoe.test",
		`<a href="https://example.test/one">1</a><a href="https://example.test/two">2</a>`, "", nil)
	htmlB, _ := TrackHTMLText(ctx, poolTest, ref, "b@test.dev", "https://api.qoe.test",
		`<a href="https://example.test/one">1</a>`, "", nil)

	tokenA1 := tokenFromHTML(t, htmlA)
	// Deuxième token : on relit depuis la base par destination pour cet e-mail.
	var tokenATwo, tokenBOne string
	if err := poolTest.QueryRow(ctx, `
		SELECT token FROM "EmailTrackedLink"
		WHERE "messageId" = 'et_msg_1' AND email = 'a@test.dev' AND "destinationUrl" = 'https://example.test/two'`).Scan(&tokenATwo); err != nil {
		t.Fatalf("token A2: %v", err)
	}
	if err := poolTest.QueryRow(ctx, `
		SELECT token FROM "EmailTrackedLink"
		WHERE "messageId" = 'et_msg_1' AND email = 'b@test.dev' AND "destinationUrl" = 'https://example.test/one'`).Scan(&tokenBOne); err != nil {
		t.Fatalf("token B1: %v", err)
	}
	_ = htmlB

	// a clique deux fois sur le lien 1, une fois sur le lien 2 ; b clique une
	// fois sur le lien 1.
	for i := 0; i < 2; i++ {
		dest, err := RecordClick(ctx, poolTest, tokenA1)
		if err != nil || dest != "https://example.test/one" {
			t.Fatalf("RecordClick A1 #%d: dest=%q err=%v", i+1, dest, err)
		}
	}
	if dest, err := RecordClick(ctx, poolTest, tokenATwo); err != nil || dest != "https://example.test/two" {
		t.Fatalf("RecordClick A2: dest=%q err=%v", dest, err)
	}
	if dest, err := RecordClick(ctx, poolTest, tokenBOne); err != nil || dest != "https://example.test/one" {
		t.Fatalf("RecordClick B1: dest=%q err=%v", dest, err)
	}

	// Comptage par lien × e-mail : 3 lignes, une par couple.
	rows, err := poolTest.Query(ctx, `
		SELECT email, "destinationUrl", clicks FROM "EmailClick"
		WHERE "publisherId" = $1 ORDER BY email, "destinationUrl"`, testPubID)
	if err != nil {
		t.Fatalf("query clicks: %v", err)
	}
	defer rows.Close()
	type key struct{ email, dest string }
	got := map[key]int{}
	for rows.Next() {
		var email, dest string
		var clicks int
		if err := rows.Scan(&email, &dest, &clicks); err != nil {
			t.Fatalf("scan click: %v", err)
		}
		got[key{email, dest}] = clicks
	}
	if len(got) != 3 {
		t.Fatalf("lignes clic = %d, attendu 3 : %+v", len(got), got)
	}
	if got[key{"a@test.dev", "https://example.test/one"}] != 2 ||
		got[key{"a@test.dev", "https://example.test/two"}] != 1 ||
		got[key{"b@test.dev", "https://example.test/one"}] != 1 {
		t.Fatalf("compteurs par lien et par e-mail inattendus : %+v", got)
	}

	// Jeton inconnu → ErrLinkNotFound.
	if _, err := RecordClick(ctx, poolTest, "jeton-inconnu"); !errors.Is(err, ErrLinkNotFound) {
		t.Fatalf("jeton inconnu err=%v, attendu ErrLinkNotFound", err)
	}

	// Statistiques de la publication : totaux, par lien, par message.
	stats, err := PublisherClickStats(ctx, poolTest, testPubID)
	if err != nil {
		t.Fatalf("PublisherClickStats: %v", err)
	}
	if stats.Clicks != 4 || stats.UniqueRecipients != 2 {
		t.Fatalf("totaux = %d clics / %d destinataires, attendu 4/2", stats.Clicks, stats.UniqueRecipients)
	}
	if len(stats.Links) != 2 || stats.Links[0].URL != "https://example.test/one" ||
		stats.Links[0].Clicks != 3 || stats.Links[0].UniqueRecipients != 2 {
		t.Fatalf("liens inattendus : %+v", stats.Links)
	}
	if len(stats.Messages) != 1 || stats.Messages[0].Title != "Lettre de test" ||
		stats.Messages[0].Clicks != 4 || stats.Messages[0].UniqueRecipients != 2 {
		t.Fatalf("messages inattendus : %+v", stats.Messages)
	}

	// Une autre publication ne voit rien.
	other, err := PublisherClickStats(ctx, poolTest, "pub_autre")
	if err != nil {
		t.Fatalf("PublisherClickStats autre: %v", err)
	}
	if other.Clicks != 0 || len(other.Links) != 0 || other.Links == nil {
		t.Fatalf("stats d'une autre publication : %+v", other)
	}

	// Statistiques globales (fenêtre) : les clics comptent, une fenêtre future non.
	global, err := GlobalClickStats(ctx, poolTest, time.Now().UTC().Add(-time.Hour), 10)
	if err != nil {
		t.Fatalf("GlobalClickStats: %v", err)
	}
	if global.Clicks < 4 || global.UniqueRecipients < 2 || len(global.TopLinks) == 0 {
		t.Fatalf("stats globales inattendues : %+v", global)
	}
	future, err := GlobalClickStats(ctx, poolTest, time.Now().UTC().Add(time.Hour), 10)
	if err != nil {
		t.Fatalf("GlobalClickStats future: %v", err)
	}
	if future.Clicks != 0 || len(future.TopLinks) != 0 {
		t.Fatalf("fenêtre future doit être vide : %+v", future)
	}
}
