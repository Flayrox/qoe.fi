package creator

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
)

// slugTestRows expose des triplets (articleId, ownerUserId, slug).
type slugTestRows struct {
	rows  [][3]string
	index int
}

func (r *slugTestRows) Close()                                       {}
func (r *slugTestRows) Err() error                                   { return nil }
func (r *slugTestRows) CommandTag() pgconn.CommandTag                { return pgconn.CommandTag{} }
func (r *slugTestRows) FieldDescriptions() []pgconn.FieldDescription { return nil }

func (r *slugTestRows) Next() bool {
	if r.index >= len(r.rows) {
		return false
	}
	r.index++
	return true
}

func (r *slugTestRows) Scan(dest ...any) error {
	row := r.rows[r.index-1]
	*(dest[0].(*string)) = row[0]
	*(dest[1].(*string)) = row[1]
	*(dest[2].(*string)) = row[2]
	return nil
}

func (r *slugTestRows) Values() ([]any, error) { return nil, nil }
func (r *slugTestRows) RawValues() [][]byte    { return nil }
func (r *slugTestRows) Conn() *pgx.Conn        { return nil }
func (r *slugTestRows) TypeMap() *pgtype.Map   { return nil }

// slugCountingPool compte les requêtes : il prouve qu'une page de N articles
// ne coûte qu'une requête, pas N.
type slugCountingPool struct {
	queries int
	args    []any
	rows    pgx.Rows
}

func (p *slugCountingPool) Exec(context.Context, string, ...any) (pgconn.CommandTag, error) {
	return pgconn.CommandTag{}, errors.New("Exec inattendu")
}

func (p *slugCountingPool) Query(_ context.Context, _ string, args ...any) (pgx.Rows, error) {
	p.queries++
	p.args = args
	return p.rows, nil
}

func (p *slugCountingPool) QueryRow(context.Context, string, ...any) pgx.Row {
	return errorRow{err: errors.New("QueryRow inattendu")}
}

func TestEffectiveSlugsByArticle_OneQueryForWholePage(t *testing.T) {
	pool := &slugCountingPool{rows: &slugTestRows{rows: [][3]string{
		{"a1", "u1", "perso-a1"},
		{"a1", "u2", "perso-a1-u2"},
		{"a2", "u2", "perso-a2"},
	}}}
	h := &Handler{pool: pool}

	overrides, err := h.effectiveSlugsByArticle(context.Background(), []string{"a1", "a2", "a3"})
	if err != nil {
		t.Fatalf("effectiveSlugsByArticle: %v", err)
	}
	if pool.queries != 1 {
		t.Fatalf("requêtes = %d, want 1 pour trois articles", pool.queries)
	}
	if len(pool.args) != 1 {
		t.Fatalf("args = %v, want le lot d'identifiants", pool.args)
	}
	ids, ok := pool.args[0].([]string)
	if !ok || len(ids) != 3 {
		t.Fatalf("args[0] = %#v, want []string de 3 identifiants", pool.args[0])
	}
	if got := overrides["a1"]["u2"]; got != "perso-a1-u2" {
		t.Fatalf("variante de u2 sur a1 = %q, want perso-a1-u2", got)
	}
	if got := overrides["a2"]["u2"]; got != "perso-a2" {
		t.Fatalf("variante de u2 sur a2 = %q, want perso-a2", got)
	}
	if _, ok := overrides["a3"]; ok {
		t.Fatalf("a3 sans variante ne doit pas apparaître : %v", overrides["a3"])
	}
}

func TestEffectiveSlugsByArticle_EmptyPageQueriesNothing(t *testing.T) {
	pool := &slugCountingPool{rows: &slugTestRows{}}
	h := &Handler{pool: pool}

	overrides, err := h.effectiveSlugsByArticle(context.Background(), nil)
	if err != nil {
		t.Fatalf("effectiveSlugsByArticle: %v", err)
	}
	if pool.queries != 0 {
		t.Fatalf("requêtes = %d, want 0 pour une page vide", pool.queries)
	}
	if len(overrides) != 0 {
		t.Fatalf("surcharges = %v, want vide", overrides)
	}
}

func TestApplyEffectiveSlugs_OverridesOnlyKnownAuthors(t *testing.T) {
	authors := []apiAuthor{{ID: "u1"}, {ID: "u2"}, {ID: "u3"}}
	got := applyEffectiveSlugs(authors, "principal", map[string]string{
		"u1": "perso",
		"u3": "", // une variante vide ne doit pas écraser le slug principal
	})
	want := []string{"perso", "principal", "principal"}
	for i := range want {
		if got[i].Slug != want[i] {
			t.Fatalf("auteur %s : slug = %q, want %q", got[i].ID, got[i].Slug, want[i])
		}
	}
}
