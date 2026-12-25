package workers

import (
	"context"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/emailtrack"
	"github.com/qoefi/api/internal/queue"
)

// TestNewsletterSend_TrackingLinks — l'envoi réel réécrit les liens du corps
// vers le redirecteur interne, laisse la désinscription directe, et un clic
// sur le lien suivi incrémente les compteurs de la publication.
func TestNewsletterSend_TrackingLinks(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	const (
		pubID   = "pub_nl_track"
		issueID = "issue_nl_track"
		subID   = "sub_nl_track"
		email   = "tracker@test.dev"
	)
	cleanup := func() {
		_, _ = poolTest.Exec(ctx, `DELETE FROM "EmailClick" WHERE "publisherId" = $1`, pubID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "EmailTrackedLink" WHERE "publisherId" = $1`, pubID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "NewsletterDelivery" WHERE "issueId" = $1`, issueID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "NewsletterIssue" WHERE id = $1`, issueID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "Subscriber" WHERE id = $1`, subID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "Publisher" WHERE id = $1`, pubID)
	}
	cleanup()
	defer cleanup()

	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "Publisher" (id, name, slug, "updatedAt") VALUES ($1, 'Pub Tracking', 'pub-nl-track', now())`, pubID); err != nil {
		t.Fatalf("publisher: %v", err)
	}
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "Subscriber" (id, email, "publisherId", "receiveArticles", "confirmedAt", "updatedAt")
		 VALUES ($1, $2, $3, true, now(), now())`, subID, email, pubID); err != nil {
		t.Fatalf("subscriber: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "NewsletterIssue" (id, "publisherId", subject, html, status, "createdAt", "updatedAt")
		VALUES ($1, $2, 'Lettre suivie', '<p><a href="https://example.test/hello">Lire la suite</a></p>', 'SENDING', now(), now())`,
		issueID, pubID); err != nil {
		t.Fatalf("issue: %v", err)
	}

	w := NewNewsletterWorker(poolTest)
	fake := &fakeProvider{}
	w.SetEmailProvider(fake, "noreply@qoe.fi")
	w.SetRatePerMinute(600)
	w.SetPacer(func() {})

	task, err := queue.NewNewsletterSendTask(queue.NewsletterSendPayload{IssueID: issueID})
	if err != nil {
		t.Fatalf("task: %v", err)
	}
	if err := w.HandleNewsletterSend(ctx, task); err != nil {
		t.Fatalf("HandleNewsletterSend: %v", err)
	}
	if len(fake.sent) != 1 {
		t.Fatalf("emails envoyés = %d, attendu 1", len(fake.sent))
	}
	msg := fake.sent[0]
	idx := strings.Index(msg.HTML, emailtrack.ClickPathPrefix)
	if idx < 0 {
		t.Fatalf("lien suivi absent du message envoyé : %s", msg.HTML)
	}
	// Le lien de désinscription reste direct (pas de redirecteur de suivi).
	if !strings.Contains(msg.HTML, `href="https://`) || !strings.Contains(msg.HTML, "/v1/newsletters/unsubscribe?") {
		t.Fatal("lien de désinscription direct absent du message")
	}
	if strings.Contains(msg.HTML, emailtrack.ClickPathPrefix+"unsub") {
		t.Fatal("le lien de désinscription ne doit pas être réécrit")
	}
	token := msg.HTML[idx+len(emailtrack.ClickPathPrefix):]
	if end := strings.IndexAny(token, "\"' <"); end >= 0 {
		token = token[:end]
	}
	dest, err := emailtrack.RecordClick(ctx, poolTest, token)
	if err != nil || dest != "https://example.test/hello" {
		t.Fatalf("RecordClick: dest=%q err=%v", dest, err)
	}
	stats, err := emailtrack.PublisherClickStats(ctx, poolTest, pubID)
	if err != nil {
		t.Fatalf("PublisherClickStats: %v", err)
	}
	if stats.Clicks != 1 || stats.UniqueRecipients != 1 || len(stats.Links) != 1 ||
		stats.Links[0].URL != "https://example.test/hello" {
		t.Fatalf("stats après clic inattendues : %+v", stats)
	}
}

// TestArticleReleaseTrackingLinks — même garantie pour une parution d'article :
// le lien de l'article et le contenu sont suivis, le pied de page (racine de
// la publication, support, désinscription) reste direct.
func TestArticleReleaseTrackingLinks(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	const (
		pubID = "pub_art_track"
		artID = "art_track_1"
		email = "art-reader@test.dev"
	)
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "secret-de-test-article-tracking-32")
	cleanup := func() {
		_, _ = poolTest.Exec(ctx, `DELETE FROM "EmailClick" WHERE "publisherId" = $1`, pubID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "EmailTrackedLink" WHERE "publisherId" = $1`, pubID)
	}
	cleanup()
	defer cleanup()

	info := db.GetArticleReleaseInfoRow{
		ID:               artID,
		Title:            "Article suivi",
		Slug:             "article-suivi",
		Visibility:       db.ContentVisibility("PUBLIC"),
		Content:          `<p>Contenu avec <a href="https://example.test/source">une source</a>.</p>`,
		PublisherId:      pubID,
		EmailSubject:     pgtype.Text{String: "Article suivi", Valid: true},
		PublisherName:    "Pub Tracking",
		Subdomain:        pgtype.Text{String: "pubtrack", Valid: true},
		EmailPreviewText: pgtype.Text{String: "Aperçu", Valid: true},
	}
	link := "https://pubtrack.qoe.fi/article-suivi"
	w := &NewsletterWorker{pool: poolTest, from: "noreply@qoe.fi"}
	msg := w.buildArticleReleaseEmailTracked(ctx, info, link, email)

	if !strings.Contains(msg.HTML, emailtrack.ClickPathPrefix) || !strings.Contains(msg.Text, emailtrack.ClickPathPrefix) {
		t.Fatalf("lien suivi absent de la parution (HTML ou texte)")
	}
	if !strings.Contains(msg.HTML, "/v1/newsletters/unsubscribe?") {
		t.Fatal("lien de désinscription direct absent de la parution")
	}
	// Le lien de désinscription n'est jamais passé dans le redirecteur.
	unsubIdx := strings.Index(msg.HTML, "/v1/newsletters/unsubscribe?")
	if unsubIdx < 0 {
		t.Fatal("désinscription absente")
	}
	if strings.Contains(msg.HTML[:unsubIdx], emailtrack.ClickPathPrefix) &&
		strings.LastIndex(msg.HTML[:unsubIdx], "href=") < strings.LastIndex(msg.HTML[:unsubIdx], emailtrack.ClickPathPrefix) {
		// Le lien de désinscription lui-même doit pointer directement vers l'API.
		if !strings.Contains(msg.HTML, `href="https://api.qoe.fi/v1/newsletters/unsubscribe?`) {
			t.Fatal("désinscription réécrite")
		}
	}
	// La racine de la publication (en-tête) n'est pas suivie.
	if !strings.Contains(msg.HTML, `href="https://pubtrack.qoe.fi"`) {
		t.Fatal("la racine de la publication doit rester un lien direct")
	}

	rows, err := poolTest.Query(ctx, `
		SELECT token, "destinationUrl" FROM "EmailTrackedLink"
		WHERE "publisherId" = $1 AND "messageType" = 'article_release' AND "messageId" = $2`, pubID, artID)
	if err != nil {
		t.Fatalf("query links: %v", err)
	}
	defer rows.Close()
	found := map[string]string{}
	for rows.Next() {
		var token, dest string
		if err := rows.Scan(&token, &dest); err != nil {
			t.Fatalf("scan: %v", err)
		}
		found[dest] = token
	}
	if found[link] == "" || found["https://example.test/source"] == "" {
		t.Fatalf("destinations suivies attendues absentes : %+v", found)
	}
	if _, ok := found["https://pubtrack.qoe.fi"]; ok {
		t.Fatal("la racine de la publication ne doit pas être stockée comme lien suivi")
	}
	dest, err := emailtrack.RecordClick(ctx, poolTest, found[link])
	if err != nil || dest != link {
		t.Fatalf("RecordClick article: dest=%q err=%v", dest, err)
	}
	stats, err := emailtrack.PublisherClickStats(ctx, poolTest, pubID)
	if err != nil {
		t.Fatalf("PublisherClickStats: %v", err)
	}
	if stats.Clicks != 1 || len(stats.Messages) != 1 || stats.Messages[0].MessageType != emailtrack.TypeArticleRelease {
		t.Fatalf("stats parution inattendues : %+v", stats)
	}
}
