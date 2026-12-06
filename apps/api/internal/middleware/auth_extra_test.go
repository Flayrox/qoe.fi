package middleware

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"math/big"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// signHS crée un JWT HS256 signé avec le secret donné. Comme un jeton
// Supabase réel, il porte une expiration : le middleware l'exige désormais.
// Les tests qui veulent prouver un refus sans `exp` construisent le jeton
// directement avec jwt.NewWithClaims.
func signHS(t *testing.T, secret []byte, claims jwt.MapClaims) string {
	t.Helper()
	if _, ok := claims["exp"]; !ok {
		claims["exp"] = time.Now().Add(time.Hour).Unix()
	}
	if _, ok := claims["iss"]; !ok {
		claims["iss"] = "https://auth.test/auth/v1"
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	s, err := tok.SignedString(secret)
	if err != nil {
		t.Fatalf("sign HS256: %v", err)
	}
	return s
}

func TestAuthMiddleware_ValidHS256(t *testing.T) {
	a := NewAuth("secret-dev", "") // pas de JWKS
	var gotSub string
	h := a.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotSub, _ = UserID(r.Context())
		if Claims(r.Context()) == nil {
			t.Error("Claims absent du contexte")
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	token := signHS(t, []byte("secret-dev"), jwt.MapClaims{"sub": "uid-1", "email": "a@b"})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusNoContent || gotSub != "uid-1" {
		t.Errorf("code=%d sub=%q", rr.Code, gotSub)
	}
}

func TestAuthMiddleware_MissingHeader(t *testing.T) {
	a := NewAuth("secret", "")
	h := a.Middleware(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, httptest.NewRequest(http.MethodGet, "/", nil))
	if rr.Code != http.StatusUnauthorized {
		t.Errorf("code = %d, attendu 401", rr.Code)
	}
}

func TestAuthMiddleware_NonBearer(t *testing.T) {
	a := NewAuth("secret", "")
	h := a.Middleware(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Basic abc")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnauthorized {
		t.Errorf("code = %d, attendu 401", rr.Code)
	}
}

func TestAuthMiddleware_BadToken(t *testing.T) {
	a := NewAuth("secret", "")
	h := a.Middleware(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer not.a.jwt")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnauthorized {
		t.Errorf("code = %d, attendu 401", rr.Code)
	}
}

func TestAuthMiddleware_TokenNoSub(t *testing.T) {
	a := NewAuth("secret", "")
	h := a.Middleware(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	token := signHS(t, []byte("secret"), jwt.MapClaims{"email": "a@b"})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnauthorized {
		t.Errorf("sans sub, code = %d, attendu 401", rr.Code)
	}
}

func TestAuthMiddleware_RejectsTokenWithoutExpiration(t *testing.T) {
	a := NewAuth("secret", "")
	h := a.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	// Sans exp, un jeton volé resterait valable éternellement : refus explicite.
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{"sub": "uid"})
	signed, err := tok.SignedString([]byte("secret"))
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+signed)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnauthorized {
		t.Fatalf("jeton sans exp: code = %d, attendu 401", rr.Code)
	}
}

func TestAuthMiddleware_Expired(t *testing.T) {
	a := NewAuth("secret", "")
	h := a.Middleware(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	token := signHS(t, []byte("secret"), jwt.MapClaims{
		"sub": "uid", "email": "a@b", "exp": time.Now().Add(-time.Hour).Unix(),
	})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnauthorized {
		t.Errorf("expiré, code = %d, attendu 401", rr.Code)
	}
}

func TestAuthMiddleware_RejectsNonUserAudience(t *testing.T) {
	a := NewAuth("secret", "")
	h := a.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	for _, aud := range []any{"anon", "service_role", []any{"anon"}} {
		token := signHS(t, []byte("secret"), jwt.MapClaims{"sub": "uid", "aud": aud})
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		rr := httptest.NewRecorder()
		h.ServeHTTP(rr, req)
		if rr.Code != http.StatusUnauthorized {
			t.Fatalf("aud=%v: code = %d, attendu 401", aud, rr.Code)
		}
	}
}

func TestAuthMiddleware_RejectsServiceRole(t *testing.T) {
	a := NewAuth("secret", "")
	h := a.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	token := signHS(t, []byte("secret"), jwt.MapClaims{
		"sub": "uid", "aud": "authenticated", "role": "service_role",
	})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnauthorized {
		t.Fatalf("rôle service_role: code = %d, attendu 401", rr.Code)
	}
}

func TestAuthMiddleware_RejectsMissingIssuer(t *testing.T) {
	a := NewAuth("secret", "")
	h := a.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	// Un jeton correctement signé mais sans émetteur peut venir d'un autre
	// projet partageant le même secret : il est refusé.
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub": "uid", "exp": time.Now().Add(time.Hour).Unix(),
	})
	signed, err := tok.SignedString([]byte("secret"))
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+signed)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnauthorized {
		t.Fatalf("jeton sans iss: code = %d, attendu 401", rr.Code)
	}
}

func TestAuthMiddleware_RejectsForeignIssuer(t *testing.T) {
	a := NewAuth("secret", "https://auth.qoe.fi")
	h := a.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))

	foreign := signHS(t, []byte("secret"), jwt.MapClaims{
		"sub": "uid", "iss": "https://auth.attaquant.test/auth/v1",
	})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+foreign)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnauthorized {
		t.Fatalf("émetteur étranger: code = %d, attendu 401", rr.Code)
	}

	legit := signHS(t, []byte("secret"), jwt.MapClaims{
		"sub": "uid", "iss": "https://auth.qoe.fi/auth/v1",
	})
	req = httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+legit)
	rr = httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusNoContent {
		t.Fatalf("émetteur légitime: code = %d, attendu 204", rr.Code)
	}

	// Variante GoTrue auto-hébergée : `iss` sans le suffixe de route.
	baseIssuer := signHS(t, []byte("secret"), jwt.MapClaims{
		"sub": "uid", "iss": "https://auth.qoe.fi",
	})
	req = httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+baseIssuer)
	rr = httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusNoContent {
		t.Fatalf("émetteur base légitime: code = %d, attendu 204", rr.Code)
	}
}

func TestIssuerFromAuthURL(t *testing.T) {
	cases := map[string]string{
		"":                                      "",
		"pas une url":                          "",
		"ftp://auth.qoe.fi":                    "",
		"https://auth.qoe.fi":                  "https://auth.qoe.fi/auth/v1",
		"https://auth.qoe.fi/":                 "https://auth.qoe.fi/auth/v1",
		"https://auth.qoe.fi/auth/v1":          "https://auth.qoe.fi/auth/v1",
		"https://auth.qoe.fi/auth/v1/":         "https://auth.qoe.fi/auth/v1",
		"http://127.0.0.1:54321":               "http://127.0.0.1:54321/auth/v1",
		"https://exemple.test/supabase?x=1":     "https://exemple.test/supabase/auth/v1",
		"https://user:pass@auth.qoe.fi/auth/v1": "https://auth.qoe.fi/auth/v1",
	}
	for input, want := range cases {
		if got := issuerFromAuthURL(input); got != want {
			t.Errorf("issuerFromAuthURL(%q) = %q, attendu %q", input, got, want)
		}
	}
}

func TestAuthMiddleware_AcceptsAuthenticatedAudience(t *testing.T) {
	a := NewAuth("secret", "")
	h := a.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	token := signHS(t, []byte("secret"), jwt.MapClaims{
		"sub": "uid", "aud": []any{"authenticated"}, "role": "authenticated",
	})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusNoContent {
		t.Fatalf("audience utilisateur: code = %d, attendu 204", rr.Code)
	}
}

func TestAuthMiddleware_WrongSecret(t *testing.T) {
	a := NewAuth("secret-A", "")
	h := a.Middleware(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	token := signHS(t, []byte("secret-B"), jwt.MapClaims{"sub": "uid"})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnauthorized {
		t.Errorf("mauvais secret, code = %d, attendu 401", rr.Code)
	}
}

func TestHmacSecret(t *testing.T) {
	// sb_secret_ + base64 sans padding → décodé.
	a := NewAuth("sb_secret_dGVzdA", "")
	got := a.hmacSecret()
	if string(got) != "test" {
		t.Errorf("sb_secret_ b64 sans padding = %q, attendu test", got)
	}
	// Secret brut retourné tel quel.
	a2 := NewAuth("raw-secret", "")
	if string(a2.hmacSecret()) != "raw-secret" {
		t.Errorf("secret brut = %q", a2.hmacSecret())
	}
	// Vide.
	a3 := NewAuth("", "")
	if a3.hmacSecret() != nil {
		t.Error("secret vide → nil")
	}
	// b64 avec padding explicite.
	a4 := NewAuth("sb_secret_"+base64.StdEncoding.EncodeToString([]byte("hello")), "")
	if string(a4.hmacSecret()) != "hello" {
		t.Errorf("bd64 padding = %q", a4.hmacSecret())
	}
}

func TestJwksAlgorithmAllowed(t *testing.T) {
	if !jwksAlgorithmAllowed("RS256", jwkKey{Kty: "RSA"}) {
		t.Error("RS256/RSA doit être autorisé")
	}
	if jwksAlgorithmAllowed("HS256", jwkKey{Kty: "RSA"}) {
		t.Error("HS256/RSA doit être refusé")
	}
	if !jwksAlgorithmAllowed("ES256", jwkKey{Kty: "EC", Crv: "P-256"}) {
		t.Error("ES256/P-256 doit être autorisé")
	}
	if !jwksAlgorithmAllowed("ES384", jwkKey{Kty: "EC", Crv: "P-384"}) {
		t.Error("ES384/P-384 doit être autorisé")
	}
	if !jwksAlgorithmAllowed("ES512", jwkKey{Kty: "EC", Crv: "P-521"}) {
		t.Error("ES512/P-521 doit être autorisé")
	}
	if jwksAlgorithmAllowed("RS256", jwkKey{Kty: "EC", Crv: "P-256"}) {
		t.Error("RS256/P-256 doit être refusé")
	}
	if jwksAlgorithmAllowed("ES256", jwkKey{Kty: "ED"}) {
		t.Error("type ED doit être refusé")
	}
}

func TestGetJWKS_FetchAndCache(t *testing.T) {
	var hits int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		hits++
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"keys":[{"kty":"RSA","kid":"k1","n":"","e":""}]}`))
	}))
	defer srv.Close()

	a := &Auth{jwksURL: srv.URL}
	s1, err := a.getJWKS()
	if err != nil {
		t.Fatalf("getJWKS: %v", err)
	}
	if len(s1.Keys) != 1 {
		t.Fatalf("keys = %d", len(s1.Keys))
	}
	// Second appel → cache (pas de hit HTTP).
	s2, _ := a.getJWKS()
	if hits != 1 {
		t.Errorf("hits = %d, attendu 1 (cache)", hits)
	}
	if s1 != s2 {
		t.Error("le JWKS caché doit être la même instance")
	}
}

func TestGetJWKS_BadStatus(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer srv.Close()
	a := &Auth{jwksURL: srv.URL}
	if _, err := a.getJWKS(); err == nil {
		t.Error("status 500 doit échouer")
	}
}

func TestGetJWKS_NetworkError(t *testing.T) {
	a := &Auth{jwksURL: "http://127.0.0.1:0/invalid"}
	if _, err := a.getJWKS(); err == nil {
		t.Error("erreur réseau doit échouer")
	}
}

func TestOptionalAuth(t *testing.T) {
	a := NewAuth("secret", "")
	// Sans header → passe (pas d'auth).
	var hasUser bool
	h := a.OptionalAuth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, hasUser = UserID(r.Context())
		w.WriteHeader(http.StatusNoContent)
	}))
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, httptest.NewRequest(http.MethodGet, "/", nil))
	if rr.Code != http.StatusNoContent || hasUser {
		t.Errorf("code=%d hasUser=%v", rr.Code, hasUser)
	}

	// Token valide → UID injecté.
	hasUser = false
	var gotSub string
	h2 := a.OptionalAuth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotSub, hasUser = UserID(r.Context())
	}))
	token := signHS(t, []byte("secret"), jwt.MapClaims{"sub": "uid-opt"})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	h2.ServeHTTP(httptest.NewRecorder(), req)
	if !hasUser || gotSub != "uid-opt" {
		t.Errorf("sub=%q hasUser=%v", gotSub, hasUser)
	}

	// Token invalide → passe quand même (optionnel).
	hasUser = true
	bad := httptest.NewRequest(http.MethodGet, "/", nil)
	bad.Header.Set("Authorization", "Bearer invalid.jwt")
	h2.ServeHTTP(httptest.NewRecorder(), bad)
	if hasUser {
		t.Error("token invalide optionnel → pas d'UID")
	}
	// "Bearer " littéral sans token → passe.
	noTok := httptest.NewRequest(http.MethodGet, "/", nil)
	noTok.Header.Set("Authorization", "Bearer ")
	h2.ServeHTTP(httptest.NewRecorder(), noTok)
}

func TestJWKSFromToken_RSA(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, minRSABits)
	if err != nil {
		t.Fatalf("rsa: %v", err)
	}
	n := base64.RawURLEncoding.EncodeToString(key.PublicKey.N.Bytes())
	e := base64.RawURLEncoding.EncodeToString(big.NewInt(int64(key.PublicKey.E)).Bytes())
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"keys":[{"kty":"RSA","kid":"k1","n":"` + n + `","e":"` + e + `"}]}`))
	}))
	defer srv.Close()
	a := &Auth{jwksURL: srv.URL}

	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{
		"sub": "ku", "exp": time.Now().Add(time.Hour).Unix(), "iss": "https://auth.test/auth/v1",
	})
	signed, err := tok.SignedString(key)
	if err != nil {
		t.Fatalf("sign RS256: %v", err)
	}
	claims, err := a.parseToken(signed)
	if err != nil {
		t.Fatalf("parseToken RS256: %v", err)
	}
	if claims == nil || claims["sub"] != "ku" {
		t.Errorf("sub = %v", claims["sub"])
	}
}
func TestNewAuth_BuildsJWKSURL(t *testing.T) {
	a := NewAuth("", "https://supabase.project.co/")
	if a.jwksURL != "https://supabase.project.co/auth/v1/.well-known/jwks.json" {
		t.Errorf("jwksURL = %q", a.jwksURL)
	}
	a2 := NewAuth("", "")
	if a2.jwksURL != "" {
		t.Errorf("sans URL auth, jwksURL = %q, attendu vide", a2.jwksURL)
	}
}

func TestCombinedAuth_APIKeyNeedsDB(t *testing.T) {
	// APIKeyAuth / CombinedAuth exigent un *db.Queries (base réelle).
	// On vérifie seulement que la construction ne panique pas et que le
	// chemin JWT fonctionne via CombinedAuth sans clé API.
	a := NewAuth("secret", "")
	inner := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if sub, ok := UserID(r.Context()); !ok || sub != "uid-comb" {
			t.Errorf("CombinedAuth JWT: sub=%q ok=%v", sub, ok)
		}
		w.WriteHeader(http.StatusNoContent)
	})
	h := a.CombinedAuth(nil)(inner)
	token := signHS(t, []byte("secret"), jwt.MapClaims{"sub": "uid-comb"})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusNoContent {
		t.Errorf("CombinedAuth JWT code = %d", rr.Code)
	}

	// Sans header d'authentification -> 401
	rrNoAuth := httptest.NewRecorder()
	h.ServeHTTP(rrNoAuth, httptest.NewRequest(http.MethodGet, "/", nil))
	if rrNoAuth.Code != http.StatusUnauthorized {
		t.Errorf("CombinedAuth sans header code = %d", rrNoAuth.Code)
	}

	// Header invalide -> 401
	rrBad := httptest.NewRecorder()
	reqBad := httptest.NewRequest(http.MethodGet, "/", nil)
	reqBad.Header.Set("Authorization", "Bearer bad.token")
	h.ServeHTTP(rrBad, reqBad)
	if rrBad.Code != http.StatusUnauthorized {
		t.Errorf("CombinedAuth token invalide code = %d", rrBad.Code)
	}

	// Clé API sans base de données configurée -> 503 Service Unavailable
	rrKey := httptest.NewRecorder()
	reqKey := httptest.NewRequest(http.MethodGet, "/", nil)
	reqKey.Header.Set("Authorization", "Bearer qoe_live_12345678901234567890123456789012")
	h.ServeHTTP(rrKey, reqKey)
	if rrKey.Code != http.StatusServiceUnavailable {
		t.Errorf("CombinedAuth clé API sans DB code = %d", rrKey.Code)
	}
}
