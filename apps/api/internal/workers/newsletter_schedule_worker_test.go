package workers

import (
	"context"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/qoefi/api/internal/queue"
)

func seedScheduledNewsletter(t *testing.T, ctx context.Context, id, status string, scheduledAt *time.Time) {
	t.Helper()
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "NewsletterIssue" (id, "publisherId", subject, html, status, "scheduledAt", "updatedAt")
		 VALUES ($1, 'pub_nl_sched', 'Programmée', '<p>Bonjour</p>', $2, $3, now())`,
		id, status, scheduledAt); err != nil {
		t.Fatalf("issue %s: %v", id, err)
	}
}

func issueScheduledState(t *testing.T, ctx context.Context, id string) (string, pgtype.Timestamp) {
	t.Helper()
	var status string
	var scheduled pgtype.Timestamp
	if err := poolTest.QueryRow(ctx,
		`SELECT status, "scheduledAt" FROM "NewsletterIssue" WHERE id = $1`, id,
	).Scan(&status, &scheduled); err != nil {
		t.Fatalf("état %s: %v", id, err)
	}
	return status, scheduled
}

func TestScheduledNewsletterSend(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	for _, table := range []string{
		`"NewsletterDelivery"`, `"NewsletterIssue"`, `"Subscriber"`, `"Publisher"`,
	} {
		if _, err := poolTest.Exec(ctx, `TRUNCATE TABLE `+table+` CASCADE`); err != nil {
			t.Fatalf("truncate %s: %v", table, err)
		}
	}
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "Publisher" (id, name, slug, "updatedAt") VALUES ('pub_nl_sched', 'Sched Pub', 'sched-pub', now())`); err != nil {
		t.Fatalf("publication: %v", err)
	}
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "Subscriber" (id, email, "receiveArticles", "confirmedAt", "updatedAt", "publisherId")
		 VALUES ('sub_nl_sched', 'sched@test.dev', true, now(), now(), 'pub_nl_sched')`); err != nil {
		t.Fatalf("subscriber: %v", err)
	}

	now := time.Now().UTC()
	due := now.Add(-time.Minute)
	future := now.Add(time.Hour)
	later := now.Add(2 * time.Hour)
	seedScheduledNewsletter(t, ctx, "issue_sched_due", "DRAFT", &due)
	seedScheduledNewsletter(t, ctx, "issue_sched_future", "DRAFT", &future)
	seedScheduledNewsletter(t, ctx, "issue_sched_none", "DRAFT", nil)
	seedScheduledNewsletter(t, ctx, "issue_sched_moved", "DRAFT", &later)

	w := NewNewsletterWorker(poolTest)
	fake := &fakeProvider{}
	w.SetEmailProvider(fake, "noreply@qoe.fi")

	run := func(issueID string, at time.Time) {
		t.Helper()
		task, err := queue.NewNewsletterScheduledSendTask(queue.NewsletterScheduledSendPayload{
			IssueID:     issueID,
			ScheduledAt: at.UTC().Format(time.RFC3339),
		})
		if err != nil {
			t.Fatalf("task %s: %v", issueID, err)
		}
		if err := w.HandleScheduledNewsletterSend(ctx, task); err != nil {
			t.Fatalf("HandleScheduledNewsletterSend(%s): %v", issueID, err)
		}
	}

	// Date due → envoi effectif, issue SENT, scheduledAt effacé.
	run("issue_sched_due", due)
	if status, scheduled := issueScheduledState(t, ctx, "issue_sched_due"); status != "SENT" || scheduled.Valid {
		t.Fatalf("issue due : status=%s scheduledAt=%+v, attendu SENT/NULL", status, scheduled)
	}
	if len(fake.sent) != 1 || fake.sent[0].To != "sched@test.dev" {
		t.Fatalf("envois = %+v, attendu 1 vers sched@test.dev", fake.sent)
	}

	// Date future → no-op.
	run("issue_sched_future", future)
	if status, scheduled := issueScheduledState(t, ctx, "issue_sched_future"); status != "DRAFT" || !scheduled.Valid {
		t.Fatalf("issue future : status=%s scheduledAt=%+v, attendu DRAFT/future", status, scheduled)
	}

	// Sans date → no-op.
	run("issue_sched_none", due)
	if status, scheduled := issueScheduledState(t, ctx, "issue_sched_none"); status != "DRAFT" || scheduled.Valid {
		t.Fatalf("issue sans date : status=%s scheduledAt=%+v, attendu DRAFT/NULL", status, scheduled)
	}

	// Tâche périmée d'une ancienne date alors que la publication a été
	// déplacée plus tard → no-op (la nouvelle tâche fera foi).
	run("issue_sched_moved", due)
	if status, scheduled := issueScheduledState(t, ctx, "issue_sched_moved"); status != "DRAFT" || !scheduled.Valid {
		t.Fatalf("issue déplacée : status=%s scheduledAt=%+v, attendu DRAFT/future", status, scheduled)
	}
	if len(fake.sent) != 1 {
		t.Fatalf("envois totaux = %d, attendu 1", len(fake.sent))
	}
}
