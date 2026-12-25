package notifications

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestPushPreferencesAllows(t *testing.T) {
	all := allPushAllowed()
	for _, typ := range []string{
		"LIKE", "REPLY", "COMMENT", "MENTION", "FOLLOW", "REPOST",
		"MEDIA_INVITE", "MEDIA_ARTICLE_PUBLISHED", "ARTICLE_CONTRIBUTOR_INVITED",
		"SYSTEM_ALERT", "INCONNU",
	} {
		if !all.Allows(typ) {
			t.Fatalf("préférences par défaut devraient autoriser %s", typ)
		}
	}

	none := PushPreferences{}
	for _, typ := range []string{
		"LIKE", "REPLY", "COMMENT", "MENTION", "FOLLOW", "REPOST",
		"MEDIA_INVITE", "ARTICLE_CONTRIBUTOR_INVITED",
	} {
		if none.Allows(typ) {
			t.Fatalf("préférences à false devraient refuser %s", typ)
		}
	}
	if !none.Allows("SYSTEM_ALERT") || !none.Allows("INCONNU") {
		t.Fatal("SYSTEM_ALERT et types inconnus restent autorisés")
	}

	onlyLikes := PushPreferences{Likes: true}
	if !onlyLikes.Allows("LIKE") || onlyLikes.Allows("COMMENT") || onlyLikes.Allows("MEDIA_INVITE") {
		t.Fatal("le filtrage par type push est incorrect")
	}
	media := PushPreferences{Media: true}
	if !media.Allows("MEDIA_ARTICLE_REJECTED") || media.Allows("LIKE") {
		t.Fatal("le groupe média est mal filtré")
	}
	collab := PushPreferences{Collaborations: true}
	if !collab.Allows("ARTICLE_CONTRIBUTOR_DECLINED") || collab.Allows("FOLLOW") {
		t.Fatal("le groupe collaborations est mal filtré")
	}
}

func TestPushNotificationPayload(t *testing.T) {
	if title, body := PushNotificationPayload("LIKE", ""); title != "Qoe" || body == "" {
		t.Fatalf("payload LIKE = %q / %q", title, body)
	}
	if _, body := PushNotificationPayload("FOLLOW", "FOLLOW_REQUEST"); !strings.Contains(body, "demande d'abonnement") {
		t.Fatalf("payload FOLLOW_REQUEST = %q", body)
	}
	if _, body := PushNotificationPayload("FOLLOW", ""); !strings.Contains(body, "abonné") {
		t.Fatalf("payload FOLLOW = %q", body)
	}
	if _, body := PushNotificationPayload("TYPE_INCONNU", ""); body != "Nouvelle notification" {
		t.Fatalf("payload inconnu = %q", body)
	}
}

func TestSendExpoPushBatches(t *testing.T) {
	var mu sync.Mutex
	var batches [][]ExpoPushMessage
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Errorf("méthode = %s, attendu POST", r.Method)
		}
		var batch []ExpoPushMessage
		if err := json.NewDecoder(r.Body).Decode(&batch); err != nil {
			t.Errorf("décodage lot: %v", err)
		}
		mu.Lock()
		batches = append(batches, batch)
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"data":[]}`))
	}))
	defer server.Close()

	messages := make([]ExpoPushMessage, 0, 250)
	for i := 0; i < 250; i++ {
		messages = append(messages, ExpoPushMessage{
			To:    fmt.Sprintf("ExponentPushToken[device-%d]", i),
			Title: "Qoe",
			Body:  "Nouveau like sur votre contenu",
			Data:  map[string]any{"type": "LIKE"},
		})
	}
	if err := SendExpoPush(context.Background(), server.URL, messages); err != nil {
		t.Fatalf("envoi: %v", err)
	}
	if len(batches) != 3 {
		t.Fatalf("lots = %d, attendu 3", len(batches))
	}
	if len(batches[0]) != 100 || len(batches[1]) != 100 || len(batches[2]) != 50 {
		t.Fatalf("tailles des lots = %d/%d/%d", len(batches[0]), len(batches[1]), len(batches[2]))
	}
	first := batches[0][0]
	if first.To != "ExponentPushToken[device-0]" || first.Data["type"] != "LIKE" {
		t.Fatalf("premier message altéré: %+v", first)
	}
}

func TestSendExpoPushErrorStatus(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer server.Close()
	err := SendExpoPush(context.Background(), server.URL, []ExpoPushMessage{{To: "ExponentPushToken[x]"}})
	if err == nil {
		t.Fatal("un statut 500 doit remonter une erreur")
	}
}

// ─── Mock DB pour vérifier le déclenchement depuis Dispatch ──────────

type pushMockDB struct {
	allowPush       bool
	tokens          []string
	prefsRow        bool
	execCalls       int
	lastInsertSQL   string
	tokenQueryCount int
}

func (m *pushMockDB) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	m.execCalls++
	if strings.Contains(sql, `INSERT INTO "Notification"`) {
		m.lastInsertSQL = sql
	}
	return pgconn.CommandTag{}, nil
}

func (m *pushMockDB) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	if strings.Contains(sql, `"PushToken"`) {
		m.tokenQueryCount++
		return &fakePushRows{tokens: m.tokens, idx: -1}, nil
	}
	return nil, nil
}

func (m *pushMockDB) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	switch {
	case strings.Contains(sql, "is_blocked_bidirectional"), strings.Contains(sql, "is_muted_by"),
		strings.Contains(sql, "SELECT EXISTS"):
		return &pushBoolRow{val: false}
	case strings.Contains(sql, "NotificationPreference"):
		return &pushPrefsRow{prefsRow: m.prefsRow, allowPush: m.allowPush}
	default:
		return &pushBoolRow{}
	}
}

type pushBoolRow struct {
	val bool
	err error
}

func (r *pushBoolRow) Scan(dest ...any) error {
	if r.err != nil {
		return r.err
	}
	if len(dest) > 0 {
		if b, ok := dest[0].(*bool); ok {
			*b = r.val
		}
	}
	return nil
}

type pushPrefsRow struct {
	prefsRow  bool
	allowPush bool
}

func (r *pushPrefsRow) Scan(dest ...any) error {
	if !r.prefsRow {
		return pgx.ErrNoRows
	}
	// allowsNotification lit 16 colonnes (email + push mêlés) : l'in-app reste
	// autorisé. Le filtre push lit 8 colonnes push* : on applique allowPush.
	for i, d := range dest {
		if b, ok := d.(*bool); ok {
			if len(dest) == 8 {
				*b = r.allowPush
			} else {
				*b = true
			}
			_ = i
		}
	}
	return nil
}

type fakePushRows struct {
	tokens []string
	idx    int
	closed bool
}

func (r *fakePushRows) Close()                                       { r.closed = true }
func (r *fakePushRows) Err() error                                   { return nil }
func (r *fakePushRows) CommandTag() pgconn.CommandTag                { return pgconn.CommandTag{} }
func (r *fakePushRows) FieldDescriptions() []pgconn.FieldDescription { return nil }
func (r *fakePushRows) Next() bool {
	r.idx++
	return r.idx < len(r.tokens)
}
func (r *fakePushRows) Scan(dest ...any) error {
	if len(dest) != 1 {
		return fmt.Errorf("scan inattendu (%d dests)", len(dest))
	}
	if s, ok := dest[0].(*string); ok {
		s1 := r.tokens[r.idx]
		*s = s1
		return nil
	}
	return fmt.Errorf("dest non *string")
}
func (r *fakePushRows) Values() ([]any, error) { return []any{r.tokens[r.idx]}, nil }
func (r *fakePushRows) RawValues() [][]byte    { return nil }
func (r *fakePushRows) Conn() *pgx.Conn        { return nil }
func (r *fakePushRows) TypeMap() *pgtype.Map   { return nil }

func TestDispatchSendsExpoPush(t *testing.T) {
	received := make(chan []ExpoPushMessage, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var batch []ExpoPushMessage
		if err := json.NewDecoder(r.Body).Decode(&batch); err != nil {
			t.Errorf("décodage push: %v", err)
		}
		select {
		case received <- batch:
		default:
		}
		_, _ = w.Write([]byte(`{"data":[]}`))
	}))
	defer server.Close()
	t.Setenv("EXPO_PUSH_ENDPOINT", server.URL)

	db := &pushMockDB{
		allowPush: true,
		prefsRow:  true,
		tokens:    []string{"ExponentPushToken[device-1]", "ExponentPushToken[device-2]"},
	}
	recipient := uuid.NewString()
	sender := uuid.NewString()
	thoughtID := "thought-1"
	if err := Dispatch(context.Background(), db, DispatchInput{
		RecipientID: recipient,
		SenderID:    sender,
		Type:        "LIKE",
		ThoughtID:   &thoughtID,
	}); err != nil {
		t.Fatalf("Dispatch: %v", err)
	}
	if db.lastInsertSQL == "" {
		t.Fatal("la notification in-app n'a pas été insérée")
	}
	select {
	case batch := <-received:
		if len(batch) != 2 {
			t.Fatalf("messages push = %d, attendu 2", len(batch))
		}
		msg := batch[0]
		if msg.To != "ExponentPushToken[device-1]" {
			t.Fatalf("jeton = %q", msg.To)
		}
		if msg.Title != "Qoe" || msg.Body != "Nouveau like sur votre contenu" {
			t.Fatalf("contenu = %q / %q", msg.Title, msg.Body)
		}
		if msg.Data["type"] != "LIKE" || msg.Data["thoughtId"] != "thought-1" {
			t.Fatalf("data = %+v", msg.Data)
		}
		if id, _ := msg.Data["notificationId"].(string); !strings.HasPrefix(id, "notif_") {
			t.Fatalf("notificationId = %v", msg.Data["notificationId"])
		}
	case <-time.After(3 * time.Second):
		t.Fatal("aucun push reçu dans le délai")
	}
}

func TestDispatchSkipsPushWhenPreferenceOff(t *testing.T) {
	db := &pushMockDB{
		allowPush: false,
		prefsRow:  true,
		tokens:    []string{"ExponentPushToken[device-1]"},
	}
	recipient := uuid.NewString()
	sender := uuid.NewString()
	if err := Dispatch(context.Background(), db, DispatchInput{
		RecipientID: recipient,
		SenderID:    sender,
		Type:        "LIKE",
	}); err != nil {
		t.Fatalf("Dispatch: %v", err)
	}
	if db.tokenQueryCount != 0 {
		t.Fatalf("les jetons ne doivent pas être lus quand pushLikes=false (lus %d fois)", db.tokenQueryCount)
	}
}

func TestDispatchNoTokenNoPush(t *testing.T) {
	db := &pushMockDB{allowPush: true, prefsRow: true, tokens: nil}
	if err := Dispatch(context.Background(), db, DispatchInput{
		RecipientID: uuid.NewString(),
		SenderID:    uuid.NewString(),
		Type:        "FOLLOW",
	}); err != nil {
		t.Fatalf("Dispatch: %v", err)
	}
	if db.tokenQueryCount != 1 {
		t.Fatalf("lecture des jetons = %d, attendu 1", db.tokenQueryCount)
	}
}
