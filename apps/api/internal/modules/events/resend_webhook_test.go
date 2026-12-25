package events

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/comms"
)

func svixSign(secretRaw []byte, id, timestamp string, body []byte) string {
	mac := hmac.New(sha256.New, secretRaw)
	mac.Write([]byte(id + "." + timestamp + "."))
	mac.Write(body)
	return "v1," + base64.StdEncoding.EncodeToString(mac.Sum(nil))
}

func postResend(t *testing.T, mux http.Handler, payload string, now time.Time, sign bool) *httptest.ResponseRecorder {
	t.Helper()
	raw := []byte("0123456789abcdef0123456789abcdef")
	id := "msg_test_1"
	ts := strconv.FormatInt(now.Unix(), 10)
	req := httptest.NewRequest(http.MethodPost, "/internal/events/resend-webhook", strings.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("svix-id", id)
	req.Header.Set("svix-timestamp", ts)
	if sign {
		req.Header.Set("svix-signature", svixSign(raw, id, ts, []byte(payload)))
	} else {
		req.Header.Set("svix-signature", "v1,invalide")
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestResendWebhook_VerifiedRouting(t *testing.T) {
	raw := []byte("0123456789abcdef0123456789abcdef")
	secret := "whsec_" + base64.StdEncoding.EncodeToString(raw)
	now := time.Now()

	var got []comms.DeliverabilityEvent
	h := NewHandler(nil, "s3cret").SetResendWebhookSecret(secret)
	h.deliverabilityFn = func(_ context.Context, ev comms.DeliverabilityEvent) (bool, error) {
		got = append(got, ev)
		return ev.EventType == "hard_bounce" || ev.EventType == "complaint", nil
	}
	mux := chi.NewRouter()
	h.Register(mux)

	cases := []struct {
		name       string
		payload    string
		wantType   string
		wantReason string
	}{
		{
			name:       "rebond permanent",
			payload:    `{"type":"email.bounced","created_at":"2026-12-24T10:00:00Z","data":{"to":["hard@example.com"],"bounce":{"type":"Permanent","sub_type":"General","message":"550 user unknown"}}}`,
			wantType:   "hard_bounce",
			wantReason: "hard_bounce",
		},
		{
			name:     "rebond transitoire",
			payload:  `{"type":"email.bounced","data":{"to":["soft@example.com"],"bounce":{"type":"Transient","message":"421 try later"}}}`,
			wantType: "soft_bounce",
		},
		{
			name:     "livraison différée",
			payload:  `{"type":"email.delivery_delayed","data":{"to":["delay@example.com"],"response":"451"}}`,
			wantType: "soft_bounce",
		},
		{
			name:     "plainte",
			payload:  `{"type":"email.complained","data":{"to":["spam@example.com"]}}`,
			wantType: "complaint",
		},
		{
			name:     "livraison",
			payload:  `{"type":"email.delivered","data":{"to":["ok@example.com"]}}`,
			wantType: "delivered",
		},
	}

	for _, tc := range cases {
		got = nil
		rec := postResend(t, mux, tc.payload, now, true)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s: statut = %d (%s)", tc.name, rec.Code, rec.Body.String())
		}
		if len(got) != 1 || got[0].EventType != tc.wantType {
			t.Fatalf("%s: événements = %+v, attendu %s", tc.name, got, tc.wantType)
		}
		if got[0].Provider != "resend" || got[0].ProviderEventID == "" {
			t.Errorf("%s: provider=%q eventId=%q", tc.name, got[0].Provider, got[0].ProviderEventID)
		}
		if tc.wantReason != "" && !strings.Contains(rec.Body.String(), `"reason":"`+tc.wantReason+`"`) {
			t.Errorf("%s: réponse = %s, raison attendue %s", tc.name, rec.Body.String(), tc.wantReason)
		}
	}

	// Signature invalide → 401, aucun événement enregistré.
	got = nil
	if rec := postResend(t, mux, `{"type":"email.delivered","data":{"to":["x@example.com"]}}`, now, false); rec.Code != http.StatusUnauthorized {
		t.Fatalf("signature invalide = %d, attendu 401", rec.Code)
	}
	if len(got) != 0 {
		t.Fatalf("événement enregistré malgré signature invalide: %+v", got)
	}

	// Horodatage hors tolérance (6 min) → 401.
	if rec := postResend(t, mux, `{"type":"email.delivered","data":{"to":["x@example.com"]}}`, now.Add(-6*time.Minute), true); rec.Code != http.StatusUnauthorized {
		t.Fatalf("horodatage périmé = %d, attendu 401", rec.Code)
	}

	// Événement ignoré (bien signé) → 200 sans enregistrement.
	got = nil
	if rec := postResend(t, mux, `{"type":"email.opened","data":{"to":["x@example.com"]}}`, now, true); rec.Code != http.StatusOK || len(got) != 0 {
		t.Fatalf("événement ignoré = %d, events=%d", rec.Code, len(got))
	}

	// Sans secret configuré → 503.
	t.Setenv("RESEND_WEBHOOK_SECRET", "")
	hNoSecret := NewHandler(nil, "s3cret")
	muxNoSecret := chi.NewRouter()
	hNoSecret.Register(muxNoSecret)
	if rec := postResend(t, muxNoSecret, `{}`, now, true); rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("sans secret = %d, attendu 503", rec.Code)
	}
}

func TestMailEvents_SoftBounceAndDeliveredUseDeliverabilityRecorder(t *testing.T) {
	var got []comms.DeliverabilityEvent
	h := NewHandler(nil, "s3cret")
	h.deliverabilityFn = func(_ context.Context, ev comms.DeliverabilityEvent) (bool, error) {
		got = append(got, ev)
		return ev.EventType == "soft_bounce" && ev.Email == "threshold@example.com", nil
	}
	mux := chi.NewRouter()
	h.Register(mux)

	post := func(body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/internal/events/mail-events", strings.NewReader(body))
		req.Header.Set("x-qoe-internal-secret", "s3cret")
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}
	if rec := post(`{"event":"soft_bounce","email":"threshold@example.com"}`); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"suppressed":true`) || !strings.Contains(rec.Body.String(), `"reason":"soft_bounce"`) {
		t.Fatalf("soft_bounce = %d %s", rec.Code, rec.Body.String())
	}
	if rec := post(`{"event":"delivered","email":"ok@example.com"}`); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"suppressed":false`) {
		t.Fatalf("delivered = %d %s", rec.Code, rec.Body.String())
	}
	if len(got) != 2 || got[0].EventType != "soft_bounce" || got[1].EventType != "delivered" {
		t.Fatalf("événements = %+v", got)
	}
	if got[0].Provider != "stalwart" {
		t.Errorf("provider = %q, attendu stalwart", got[0].Provider)
	}
}
