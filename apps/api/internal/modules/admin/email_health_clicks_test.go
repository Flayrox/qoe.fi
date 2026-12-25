package admin

import (
	"context"
	"testing"

	"github.com/qoefi/api/internal/emailtrack"
)

func TestEmailHealth_ClickStats(t *testing.T) {
	ctx := context.Background()
	seedAdmin(t, ctx)
	svc := newTestService()
	const (
		pubID = "pub_adm_clicks"
		email = "clic-health@test.dev"
	)
	cleanup := func() {
		_, _ = poolTest.Exec(ctx, `DELETE FROM "EmailClick" WHERE "publisherId" = $1`, pubID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "EmailTrackedLink" WHERE "publisherId" = $1`, pubID)
	}
	cleanup()
	defer cleanup()

	ref := emailtrack.MessageRef{
		Type:        emailtrack.TypeNewsletterIssue,
		ID:          "issue_adm_clicks",
		PublisherID: pubID,
	}
	htmlA, _ := emailtrack.TrackHTMLText(ctx, poolTest, ref, email, "https://api.qoe.dev",
		`<a href="https://example.test/un">Lien</a>`, "", nil)
	htmlB, _ := emailtrack.TrackHTMLText(ctx, poolTest, ref, "autre-clic@test.dev", "https://api.qoe.dev",
		`<a href="https://example.test/un">Lien</a>`, "", nil)
	extract := func(s string) string {
		i := indexOf(s, emailtrack.ClickPathPrefix)
		if i < 0 {
			t.Fatalf("lien suivi absent : %s", s)
		}
		rest := s[i+len(emailtrack.ClickPathPrefix):]
		for j, r := range rest {
			if r == '"' || r == '\'' || r == '<' || r == ' ' {
				return rest[:j]
			}
		}
		return rest
	}
	tokA, tokB := extract(htmlA), extract(htmlB)
	for i := 0; i < 2; i++ {
		if _, err := emailtrack.RecordClick(ctx, poolTest, tokA); err != nil {
			t.Fatalf("RecordClick A #%d: %v", i+1, err)
		}
	}
	if _, err := emailtrack.RecordClick(ctx, poolTest, tokB); err != nil {
		t.Fatalf("RecordClick B: %v", err)
	}

	health, err := svc.GetEmailHealth(ctx)
	if err != nil {
		t.Fatalf("GetEmailHealth: %v", err)
	}
	if health.Clicks < 3 || health.ClickedEmails < 2 {
		t.Fatalf("clics admin = %d / %d destinataires, attendu au moins 3/2", health.Clicks, health.ClickedEmails)
	}
	if len(health.TopLinks) == 0 || health.TopLinks[0].URL != "https://example.test/un" || health.TopLinks[0].Clicks < 3 {
		t.Fatalf("liens admin inattendus : %+v", health.TopLinks)
	}
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
