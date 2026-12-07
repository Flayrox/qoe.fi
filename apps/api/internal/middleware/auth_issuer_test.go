package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/golang-jwt/jwt/v5"
)

// Régression du 2026-12-07 : un poste atteint GoTrue par un relais
// (`127.0.0.1:54321`) alors que GoTrue signe ses jetons avec son origine
// publique (`http://116.203.158.47:54321`). Comparer `iss` à la seule URL
// configurée refusait **tous** les jetons — y compris frais — et le client
// recevait « Token invalide ou expiré » à chaque requête /home.
const (
	relayAuthURL        = "http://127.0.0.1:54321"
	canonicalIssuer     = "http://116.203.158.47:54321/auth/v1"
	canonicalIssuerBase = "http://116.203.158.47:54321"
)

func issuedToken(t *testing.T, secret, issuer string) string {
	t.Helper()
	return signHS(t, []byte(secret), jwt.MapClaims{
		"sub":  "uid-relay",
		"role": "authenticated",
		"aud":  "authenticated",
		"iss":  issuer,
	})
}

func statusFor(a *Auth, token string) int {
	h := a.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	return rr.Code
}

func TestAuth_IssuerFromRelayAcceptedWhenListed(t *testing.T) {
	a := NewAuth("secret-relay", relayAuthURL, canonicalIssuer)
	if code := statusFor(a, issuedToken(t, "secret-relay", canonicalIssuer)); code != http.StatusNoContent {
		t.Fatalf("code = %d, attendu 204 (émetteur public du relais)", code)
	}
}

func TestAuth_IssuerFromRelayRejectedWithoutConfiguration(t *testing.T) {
	// La liste reste stricte : sans l'émetteur déclaré, un jeton de ce relais
	// est refusé. C'est la reproduction exacte du défaut corrigé.
	a := NewAuth("secret-relay", relayAuthURL)
	if code := statusFor(a, issuedToken(t, "secret-relay", canonicalIssuer)); code != http.StatusUnauthorized {
		t.Fatalf("code = %d, attendu 401 sans émetteur déclaré", code)
	}
}

func TestAuth_IssuerAcceptsBaseFormWithoutAuthPath(t *testing.T) {
	// GoTrue émet `…/auth/v1` ou la base nue selon `API_EXTERNAL_URL` : même
	// hôte, même projet, donc même acceptation.
	a := NewAuth("secret-relay", relayAuthURL, canonicalIssuer)
	if code := statusFor(a, issuedToken(t, "secret-relay", canonicalIssuerBase)); code != http.StatusNoContent {
		t.Fatalf("code = %d, attendu 204 (variante sans /auth/v1)", code)
	}
}

func TestAuth_IssuerForeignStillRejected(t *testing.T) {
	a := NewAuth("secret-relay", relayAuthURL, canonicalIssuer)
	if code := statusFor(a, issuedToken(t, "secret-relay", "https://auth.autre-projet.test/auth/v1")); code != http.StatusUnauthorized {
		t.Fatalf("code = %d, attendu 401 pour un émetteur étranger", code)
	}
}

func TestAuth_IssuerListDeduplicatesAndIgnoresEmpty(t *testing.T) {
	a := NewAuth("secret-relay", relayAuthURL, "", "  ", canonicalIssuer, canonicalIssuer+"/", relayAuthURL)
	if len(a.issuers) != 2 {
		t.Fatalf("issuers = %v, attendu 2 entrées normalisées", a.issuers)
	}
	if code := statusFor(a, issuedToken(t, "secret-relay", canonicalIssuer)); code != http.StatusNoContent {
		t.Fatalf("code = %d, attendu 204", code)
	}
}
