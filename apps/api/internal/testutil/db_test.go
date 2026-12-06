package testutil

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestValidateTestDatabaseURL(t *testing.T) {
	tests := []struct {
		name    string
		url     string
		wantErr bool
	}{
		{
			name: "test database",
			url:  "postgresql://qoe:qoe@127.0.0.1:55432/qoe_test?sslmode=disable",
		},
		{
			name: "ci database",
			url:  "postgresql://qoe:qoe@postgres:5432/ci_test?sslmode=disable",
		},
		{
			name:    "dev database",
			url:     "postgresql://qoe:qoe@127.0.0.1:5433/qoe?sslmode=disable",
			wantErr: true,
		},
		{
			name:    "supabase database",
			url:     "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
			wantErr: true,
		},
		{
			name:    "missing database",
			url:     "postgresql://qoe:qoe@127.0.0.1:55432/",
			wantErr: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := validateTestDatabaseURL(tt.url)
			if (err != nil) != tt.wantErr {
				t.Fatalf("validateTestDatabaseURL() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}

// TestServerURL_DefaultsToLocalCluster verrouille le chemin par défaut : sans
// TEST_DATABASE_URL, les tests Go visent le cluster de scripts/db-local.sh.
func TestServerURL_DefaultsToLocalCluster(t *testing.T) {
	t.Setenv("TEST_DATABASE_URL", "")
	if got := ServerURL(); got != DefaultTestDatabaseURL {
		t.Fatalf("ServerURL() = %q, want %q", got, DefaultTestDatabaseURL)
	}
}

func TestServerURL_UsesExplicitTestDatabase(t *testing.T) {
	const explicit = "postgresql://qoe@127.0.0.1:55432/qoe_ci_test?sslmode=disable"
	t.Setenv("TEST_DATABASE_URL", explicit)
	if got := ServerURL(); got != explicit {
		t.Fatalf("ServerURL() = %q, want %q", got, explicit)
	}
}

func TestWithUTCTimezone(t *testing.T) {
	got, err := withUTCTimezone("postgresql://qoe:qoe@127.0.0.1:55432/qoe_test?sslmode=disable")
	if err != nil {
		t.Fatalf("withUTCTimezone: %v", err)
	}
	cfg, err := pgxpool.ParseConfig(got)
	if err != nil {
		t.Fatalf("parse du résultat: %v", err)
	}
	if cfg.ConnConfig.RuntimeParams["timezone"] != "UTC" {
		t.Fatalf("timezone = %q, want UTC", cfg.ConnConfig.RuntimeParams["timezone"])
	}
	if cfg.ConnConfig.Database != "qoe_test" {
		t.Fatalf("base = %q, want qoe_test", cfg.ConnConfig.Database)
	}
}

// TestPoolSessionUsesUTC prouve que le harnais de test parle à PostgreSQL dans
// le même fuseau que l'application : sans cela, un article programmé à +1 h
// UTC est publié en avance en Europe/Paris (défaut F-scheduled-publisher).
func TestPoolSessionUsesUTC(t *testing.T) {
	p := MustPool(t)
	var tz string
	if err := p.QueryRow(context.Background(), "SHOW TimeZone").Scan(&tz); err != nil {
		t.Fatalf("SHOW TimeZone: %v", err)
	}
	if tz != "UTC" {
		t.Fatalf("TimeZone de session = %q, want UTC", tz)
	}
}
