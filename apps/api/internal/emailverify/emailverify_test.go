package emailverify

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestIsVerified(t *testing.T) {
	cases := []struct {
		name      string
		status    int
		confirmed string
		want      bool
		wantErr   bool
	}{
		{"confirmée", 200, "2026-12-01T10:00:00Z", true, false},
		{"non confirmée", 200, "", false, false},
		{"erreur GoTrue", 500, "", false, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/auth/v1/admin/users/u-1" {
					t.Errorf("chemin inattendu: %s", r.URL.Path)
				}
				if r.Header.Get("apikey") != "secret" {
					t.Errorf("apikey manquant")
				}
				w.WriteHeader(tc.status)
				_ = json.NewEncoder(w).Encode(map[string]any{"email_confirmed_at": tc.confirmed})
			}))
			defer srv.Close()
			v := New(srv.URL, "secret")
			got, err := v.IsVerified(context.Background(), "u-1")
			if (err != nil) != tc.wantErr {
				t.Fatalf("erreur = %v, attendu erreur=%v", err, tc.wantErr)
			}
			if got != tc.want {
				t.Fatalf("IsVerified = %v, attendu %v", got, tc.want)
			}
		})
	}
}

func TestNewSansConfigurationRefuse(t *testing.T) {
	v := New("", "")
	ok, err := v.IsVerified(context.Background(), "u-1")
	if err == nil || ok {
		t.Fatalf("config vide doit échouer (fail-closed), ok=%v err=%v", ok, err)
	}
}

type fakeVerifier struct {
	ok  bool
	err error
}

func (f fakeVerifier) IsVerified(context.Context, string) (bool, error) { return f.ok, f.err }

func TestRequire(t *testing.T) {
	// Vérificateur nil (tests unitaires sans fournisseur) : laisse passer.
	if !Require(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/", nil), nil, "u") {
		t.Fatal("verifier nil doit laisser passer")
	}
	// Non vérifié : 403 EMAIL_NOT_VERIFIED.
	w := httptest.NewRecorder()
	if Require(w, httptest.NewRequest(http.MethodPost, "/", nil), fakeVerifier{ok: false}, "u") {
		t.Fatal("adresse non vérifiée doit être refusée")
	}
	if w.Code != http.StatusForbidden {
		t.Fatalf("code = %d, attendu 403", w.Code)
	}
	// Panne : 503 explicite, pas de contournement.
	w = httptest.NewRecorder()
	if Require(w, httptest.NewRequest(http.MethodPost, "/", nil), fakeVerifier{err: context.DeadlineExceeded}, "u") {
		t.Fatal("panne de vérification doit être refusée")
	}
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("code = %d, attendu 503", w.Code)
	}
	// Vérifiée : autorisé.
	w = httptest.NewRecorder()
	if !Require(w, httptest.NewRequest(http.MethodPost, "/", nil), fakeVerifier{ok: true}, "u") {
		t.Fatal("adresse vérifiée doit être autorisée")
	}
}
