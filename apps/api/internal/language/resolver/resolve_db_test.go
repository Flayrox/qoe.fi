package resolver

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
)

type fakeQuerier struct {
	declared []string
	langCode string
	rowErr   error
	detected []string
	rowsErr  error
}

func (f fakeQuerier) QueryRow(context.Context, string, ...any) pgx.Row {
	return fakeRow{declared: f.declared, langCode: f.langCode, err: f.rowErr}
}

func (f fakeQuerier) Query(context.Context, string, ...any) (pgx.Rows, error) {
	return &fakeRows{values: f.detected, err: f.rowsErr}, nil
}

type fakeRow struct {
	declared []string
	langCode string
	err      error
}

func (r fakeRow) Scan(dest ...any) error {
	if r.err != nil {
		return r.err
	}
	*(dest[0].(*[]string)) = r.declared
	*(dest[1].(*string)) = r.langCode
	return nil
}

type fakeRows struct {
	values []string
	index  int
	err    error
}

func (r *fakeRows) Close()                                       {}
func (r *fakeRows) Err() error                                   { return r.err }
func (r *fakeRows) CommandTag() pgconn.CommandTag                { return pgconn.CommandTag{} }
func (r *fakeRows) FieldDescriptions() []pgconn.FieldDescription { return nil }
func (r *fakeRows) Next() bool {
	if r.index >= len(r.values) {
		return false
	}
	r.index++
	return true
}
func (r *fakeRows) Scan(dest ...any) error {
	*(dest[0].(*string)) = r.values[r.index-1]
	return nil
}
func (r *fakeRows) Values() ([]any, error) { return nil, nil }
func (r *fakeRows) RawValues() [][]byte    { return nil }
func (r *fakeRows) Conn() *pgx.Conn        { return nil }
func (r *fakeRows) TypeMap() *pgtype.Map   { return nil }

func TestResolve_DeclaredAndDetectedAreMerged(t *testing.T) {
	q := fakeQuerier{
		declared: []string{"fr-CA", "EN_us", "fr-ca"},
		langCode: "de",
		detected: []string{"es", "en", "it"},
	}
	prefs, err := Resolve(context.Background(), q, "9a2514c0-3a8d-5768-b084-6476eae7459f")
	if err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if want := []string{"fr-ca", "en-us"}; !reflect.DeepEqual(prefs.Declared, want) {
		t.Fatalf("Declared = %v, want %v", prefs.Declared, want)
	}
	if want := []string{"es", "en", "it"}; !reflect.DeepEqual(prefs.Detected, want) {
		t.Fatalf("Detected = %v, want %v", prefs.Detected, want)
	}
	// Déclarées d'abord (fr, en), puis inférées non couvertes (es, it).
	if want := []string{"fr-ca", "en-us", "es", "it"}; !reflect.DeepEqual(prefs.Effective, want) {
		t.Fatalf("Effective = %v, want %v", prefs.Effective, want)
	}
	if want := []string{"fr", "en"}; !reflect.DeepEqual(prefs.Filtering(), want) {
		t.Fatalf("Filtering = %v, want %v", prefs.Filtering(), want)
	}
}

func TestResolve_EmptyDeclaredFallsBackToProfileLanguage(t *testing.T) {
	q := fakeQuerier{langCode: "de-DE", detected: []string{"de", "en"}}
	prefs, err := Resolve(context.Background(), q, "9a2514c0-3a8d-5768-b084-6476eae7459f")
	if err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if want := []string{"de-de", "en"}; !reflect.DeepEqual(prefs.Effective, want) {
		t.Fatalf("Effective = %v, want %v", prefs.Effective, want)
	}
	// La langue de profil ne filtre jamais : seules les déclarées le font.
	if got := prefs.Filtering(); len(got) != 0 {
		t.Fatalf("Filtering = %v, attendu vide (aucune langue explicite)", got)
	}
}

func TestResolve_PropagatesReadErrors(t *testing.T) {
	boom := errors.New("user illisible")
	if _, err := Resolve(context.Background(), fakeQuerier{rowErr: boom}, "9a2514c0-3a8d-5768-b084-6476eae7459f"); !errors.Is(err, boom) {
		t.Fatalf("erreur attendue %v, obtenu %v", boom, err)
	}

	rowsBoom := errors.New("signaux illisibles")
	q := fakeQuerier{detected: []string{"fr"}, rowsErr: rowsBoom}
	if _, err := Resolve(context.Background(), q, "9a2514c0-3a8d-5768-b084-6476eae7459f"); !errors.Is(err, rowsBoom) {
		t.Fatalf("erreur attendue %v, obtenu %v", rowsBoom, err)
	}
}
