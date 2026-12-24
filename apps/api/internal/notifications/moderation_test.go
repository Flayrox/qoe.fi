package notifications

import (
	"context"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type moderationTestDB struct {
	duplicate bool
	emails    []string
	execSQL   []string
	execArgs  [][]any
}

func (m *moderationTestDB) Exec(_ context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	m.execSQL = append(m.execSQL, sql)
	m.execArgs = append(m.execArgs, args)
	return pgconn.CommandTag{}, nil
}

func (m *moderationTestDB) Query(context.Context, string, ...any) (pgx.Rows, error) {
	return nil, nil
}

func (m *moderationTestDB) QueryRow(_ context.Context, sql string, _ ...any) pgx.Row {
	switch {
	case strings.Contains(sql, "SELECT EXISTS"):
		return &moderationTestRow{boolVal: m.duplicate}
	case strings.Contains(sql, `FROM "User"`):
		email := ""
		if len(m.emails) > 0 {
			email = m.emails[0]
		}
		return &moderationTestRow{strVal: email}
	default:
		return &moderationTestRow{}
	}
}

type moderationTestRow struct {
	boolVal bool
	strVal  string
}

func (r *moderationTestRow) Scan(dest ...any) error {
	for _, d := range dest {
		switch v := d.(type) {
		case *bool:
			*v = r.boolVal
		case *string:
			*v = r.strVal
		}
	}
	return nil
}

func TestNotifyModerationCreatesInAppAndEmail(t *testing.T) {
	recipient := uuid.New().String()
	db := &moderationTestDB{emails: []string{"auteur@example.test"}}
	err := NotifyModeration(context.Background(), db, ModerationNotice{
		Kind:        ModerationKindSanction,
		RecipientID: recipient,
		Title:       "Votre compte a été suspendu",
		Message:     "Motif : spam. Durée : jusqu'à nouvel examen.",
		URL:         "/appeals",
	})
	if err != nil {
		t.Fatalf("NotifyModeration: %v", err)
	}
	if len(db.execSQL) != 2 {
		t.Fatalf("attendu 2 insertions (notification + livraison e-mail), obtenu %d", len(db.execSQL))
	}
	if !strings.Contains(db.execSQL[0], `INSERT INTO "Notification"`) {
		t.Fatalf("première insertion = notification attendue: %s", db.execSQL[0])
	}
	if !strings.Contains(db.execSQL[1], `INSERT INTO "NotificationDelivery"`) {
		t.Fatalf("seconde insertion = livraison attendue: %s", db.execSQL[1])
	}
	// Métadonnées : type, titre, message et lien de recours présents.
	if len(db.execArgs[0]) < 8 {
		t.Fatalf("arguments notification incomplets: %d", len(db.execArgs[0]))
	}
	if got := db.execArgs[0][3]; got != "SYSTEM_ALERT" {
		t.Fatalf("type = %v, attendu SYSTEM_ALERT", got)
	}
	meta, _ := db.execArgs[0][8].([]byte)
	for _, want := range []string{ModerationKindSanction, "Votre compte a été suspendu", "/appeals"} {
		if !strings.Contains(string(meta), want) {
			t.Fatalf("metadata %q ne contient pas %q", string(meta), want)
		}
	}
}

func TestNotifyModerationDeDoublonnéeNIePasDeLivraison(t *testing.T) {
	db := &moderationTestDB{duplicate: true, emails: []string{"auteur@example.test"}}
	err := NotifyModeration(context.Background(), db, ModerationNotice{
		Kind:        ModerationKindReportReceived,
		RecipientID: uuid.New().String(),
		Title:       "Signalement reçu",
		URL:         "/notifications",
	})
	if err != nil {
		t.Fatalf("NotifyModeration: %v", err)
	}
	if len(db.execSQL) != 0 {
		t.Fatalf("doublon non lu ne doit rien insérer (e-mail compris), obtenu %d", len(db.execSQL))
	}
}
