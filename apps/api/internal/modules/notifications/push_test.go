package notifications

import (
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestValidPushToken(t *testing.T) {
	cases := []struct {
		token string
		ok    bool
	}{
		{"ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]", true},
		{"ExpoPushToken[abc123]", true},
		{"short", false},
		{"", false},
		{"token avec espaces", false},
		{"token\nnouvelle-ligne", false},
		{string(make([]byte, 513)), false},
	}
	for _, c := range cases {
		if got := validPushToken(c.token); got != c.ok {
			t.Errorf("validPushToken(%q) = %v, attendu %v", c.token, got, c.ok)
		}
	}
}

func TestValidPushPlatform(t *testing.T) {
	for _, p := range []string{"ios", "android", "web"} {
		if !validPushPlatform(p) {
			t.Errorf("%s devrait être valide", p)
		}
	}
	for _, p := range []string{"", "windows", "IOS"} {
		if validPushPlatform(p) {
			t.Errorf("%s devrait être invalide", p)
		}
	}
}

func TestHTTP_PushTokenRoutesValidation(t *testing.T) {
	h := NewHandler(NewService(nil))
	r := chi.NewRouter()
	h.Register(r)
	userID := "00000000-0000-0000-0000-0000000000aa"

	// Anonyme : la route est derrière le middleware protégé.
	w := doReq(r, http.MethodPost, "/v1/me/push-tokens", "", `{"token":"ExponentPushToken[abc123]","platform":"ios"}`)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("POST anonyme = %d, attendu 401", w.Code)
	}
	w = doReq(r, http.MethodDelete, "/v1/me/push-tokens", "", `{"token":"ExponentPushToken[abc123]"}`)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("DELETE anonyme = %d, attendu 401", w.Code)
	}

	// JSON invalide.
	w = doReq(r, http.MethodPost, "/v1/me/push-tokens", userID, `{oops`)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("POST JSON invalide = %d, attendu 400", w.Code)
	}
	// Jeton invalide.
	w = doReq(r, http.MethodPost, "/v1/me/push-tokens", userID, `{"token":"x","platform":"ios"}`)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("POST jeton invalide = %d, attendu 400", w.Code)
	}
	// Plateforme invalide.
	w = doReq(r, http.MethodPost, "/v1/me/push-tokens", userID, `{"token":"ExponentPushToken[abc123]","platform":"windows"}`)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("POST plateforme invalide = %d, attendu 400", w.Code)
	}
	// DELETE jeton invalide.
	w = doReq(r, http.MethodDelete, "/v1/me/push-tokens", userID, `{"token":"x"}`)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("DELETE jeton invalide = %d, attendu 400", w.Code)
	}
	// DELETE JSON invalide.
	w = doReq(r, http.MethodDelete, "/v1/me/push-tokens", userID, `{oops`)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("DELETE JSON invalide = %d, attendu 400", w.Code)
	}
}
