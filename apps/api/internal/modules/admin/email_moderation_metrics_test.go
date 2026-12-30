package admin

import (
	"context"
	"testing"
)

func TestListEmailPublishers_UsesDeliverabilityEventsAndReleases(t *testing.T) {
	ctx := context.Background()
	seedAdmin(t, ctx)
	svc := newTestService()

	const (
		pubID     = "pub_email_mod_metrics"
		slug      = "pub-email-mod-metrics"
		issueID   = "ni_email_mod_metrics"
		articleID = "art_email_mod_metrics"
		authorID  = "00000000-0000-0000-0000-00000000e127"
	)

	cleanup := func() {
		_, _ = poolTest.Exec(ctx, `DELETE FROM "EmailDeliverabilityEvent" WHERE "publisherId" = $1`, pubID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "NewsletterDelivery" WHERE "issueId" = $1`, issueID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "NewsletterIssue" WHERE id = $1`, issueID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "ArticleReleaseDelivery" WHERE "articleId" = $1`, articleID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "Article" WHERE id = $1`, articleID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "Publisher" WHERE id = $1`, pubID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "User" WHERE id = $1::uuid`, authorID)
	}
	cleanup()
	defer cleanup()

	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "User" (id, email, name, "updatedAt")
		VALUES ($1::uuid, 'author-mod-metrics@test.dev', 'Auteur Metrics', now())
		ON CONFLICT (id) DO NOTHING`, authorID); err != nil {
		t.Fatalf("insertion User: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Publisher" (id, name, slug, "updatedAt")
		VALUES ($1, 'Revue Metrics', $2, now())`, pubID, slug); err != nil {
		t.Fatalf("insertion Publisher: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "NewsletterIssue" (id, "publisherId", subject, html, status, "updatedAt")
		VALUES ($1, $2, 'Numéro 1', '<p>hi</p>', 'SENT', now())`, issueID, pubID); err != nil {
		t.Fatalf("insertion NewsletterIssue: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "NewsletterDelivery" (id, "issueId", email, status, "sentAt", "updatedAt")
		VALUES ('nd_mod_1', $1, 'n1@test.dev', 'SENT', now(), now())`, issueID); err != nil {
		t.Fatalf("insertion NewsletterDelivery: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Article" (id, title, slug, content, published, status, "publisherId", "authorId", "updatedAt")
		VALUES ($1, 'Article Metrics', 'article-metrics', '<p>ok</p>', true, 'PUBLISHED', $2, $3::uuid, now())`,
		articleID, pubID, authorID); err != nil {
		t.Fatalf("insertion Article: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "ArticleReleaseDelivery" (id, "articleId", email, status, "sentAt", "updatedAt")
		VALUES ('ard_mod_1', $1, 'a1@test.dev', 'SENT', now(), now())`, articleID); err != nil {
		t.Fatalf("insertion ArticleReleaseDelivery: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "EmailDeliverabilityEvent" (id, email, "eventType", provider, "providerEventId", "publisherId", "occurredAt")
		VALUES
			('dle_mod_h1', 'h1@test.dev', 'hard_bounce', 'stalwart', 'mod_h1', $1, now()),
			('dle_mod_s1', 's1@test.dev', 'soft_bounce', 'stalwart', 'mod_s1', $1, now()),
			('dle_mod_c1', 'c1@test.dev', 'complaint', 'stalwart', 'mod_c1', $1, now()),
			('dle_mod_old', 'old@test.dev', 'hard_bounce', 'stalwart', 'mod_old', $1, now() - interval '45 days')`,
		pubID); err != nil {
		t.Fatalf("insertion EmailDeliverabilityEvent: %v", err)
	}

	pubs, err := svc.ListEmailPublishers(ctx, slug)
	if err != nil {
		t.Fatalf("ListEmailPublishers: %v", err)
	}
	if len(pubs) != 1 {
		t.Fatalf("attendu 1 publication, obtenu %d", len(pubs))
	}
	st := pubs[0]
	if st.SentToday != 2 || st.Sent30d != 2 {
		t.Errorf("envois = (today=%d, 30d=%d), attendu (2, 2)", st.SentToday, st.Sent30d)
	}
	if st.HardBounces != 1 || st.SoftBounces != 1 || st.Complaints != 1 {
		t.Errorf("événements = (hard=%d, soft=%d, complaints=%d), attendu (1, 1, 1)",
			st.HardBounces, st.SoftBounces, st.Complaints)
	}
}
