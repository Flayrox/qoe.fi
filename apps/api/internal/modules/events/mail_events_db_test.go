package events

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/testutil"
)

func TestMailEvents_StalwartBatch_ResolvesPublisherFromSenderIdentity(t *testing.T) {
	ctx := context.Background()
	pool := testutil.MustPool(t)

	const (
		pubID     = "pub_ev_sender_attr"
		slug      = "pub-ev-sender-attr"
		localPart = "p-a1b2c3d4"
		recipient = "bounce-attr@example.test"
	)

	cleanup := func() {
		_, _ = pool.Exec(ctx, `DELETE FROM "EmailDeliverabilityEvent" WHERE LOWER(email) = LOWER($1)`, recipient)
		_, _ = pool.Exec(ctx, `DELETE FROM "EmailSuppression" WHERE LOWER(email) = LOWER($1)`, recipient)
		_, _ = pool.Exec(ctx, `DELETE FROM "EmailSenderIdentity" WHERE "localPart" = $1`, localPart)
		_, _ = pool.Exec(ctx, `DELETE FROM "Publisher" WHERE id = $1`, pubID)
	}
	cleanup()
	t.Cleanup(cleanup)

	if _, err := pool.Exec(ctx, `
		INSERT INTO "Publisher" (id, name, slug, "updatedAt")
		VALUES ($1, 'Journal Test', $2, now())`, pubID, slug); err != nil {
		t.Fatalf("insertion Publisher: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO "EmailSenderIdentity" (id, "publisherId", "localPart", status)
		VALUES ('esi_ev_attr_1', $1, $2, 'active')`, pubID, localPart); err != nil {
		t.Fatalf("insertion EmailSenderIdentity: %v", err)
	}

	h := NewHandler(nil, "s3cret").SetPool(pool)
	mux := chi.NewRouter()
	h.Register(mux)

	body := `{"events":[
		{"id":"ev-1","type":"delivery.dsn-perm-fail","data":{"from":"Journal Test <p-a1b2c3d4@send.qoe.fi>","to":["bounce-attr@example.test"],"details":"550 user unknown"}}
	]}`
	w := post(mux, "/internal/events/mail-events", "s3cret", body)
	if w.Code != http.StatusOK {
		t.Fatalf("mail-events = %d %s, attendu 200", w.Code, w.Body.String())
	}

	var storedPub, eventType string
	if err := pool.QueryRow(ctx, `
		SELECT COALESCE("publisherId", ''), "eventType"
		FROM "EmailDeliverabilityEvent"
		WHERE LOWER(email) = LOWER($1)
		ORDER BY "createdAt" DESC LIMIT 1`, recipient).Scan(&storedPub, &eventType); err != nil {
		t.Fatalf("lecture EmailDeliverabilityEvent: %v", err)
	}
	if eventType != "hard_bounce" || storedPub != pubID {
		t.Fatalf("événement = (eventType=%q, publisherId=%q), attendu (hard_bounce, %q)", eventType, storedPub, pubID)
	}

	var supReason string
	if err := pool.QueryRow(ctx, `
		SELECT reason FROM "EmailSuppression"
		WHERE LOWER(email) = LOWER($1) AND scope = 'global'
		LIMIT 1`, recipient).Scan(&supReason); err != nil {
		t.Fatalf("lecture EmailSuppression: %v", err)
	}
	if supReason != "hard_bounce" {
		t.Fatalf("suppression reason = %q, attendu hard_bounce", supReason)
	}
}
