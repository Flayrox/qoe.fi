// Package middleware contient l'auth Supabase JWT, CORS, rate-limiting et récupération.
package middleware

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	db "github.com/qoefi/api/internal/database"
)

type ctxKey string

const UserIDKey ctxKey = "userId"

// ClaimsKey porte les claims JWT Supabase complets (sub, email,
// user_metadata…) — utilisé par POST /v1/me/sync pour créer la ligne User.
const ClaimsKey ctxKey = "claims"

// UserID extrait l'UID Supabase du contexte.
func UserID(ctx context.Context) (string, bool) {
	id, ok := ctx.Value(UserIDKey).(string)
	return id, ok
}

// Claims extrait les claims JWT du contexte (nil si absents). Le middleware
// stocke une jwt.MapClaims (alias vers map[string]interface{}) ; on accepte
// les deux formes pour rester robuste.
func Claims(ctx context.Context) map[string]any {
	switch c := ctx.Value(ClaimsKey).(type) {
	case map[string]any:
		return c
	case jwt.MapClaims:
		return map[string]any(c)
	default:
		return nil
	}
}

// Auth est un validateur de jetons Supabase (RS256/ES256 via JWKS, fallback HS256).
type Auth struct {
	jwtSecret string
	jwksURL   string
	issuer    string

	mu      sync.Mutex
	jwks    *jwkSet
	fetched time.Time
	lastErr time.Time

	// refreshMu sérialise les récupérations JWKS sans tenir `mu` pendant le
	// réseau : une panne du fournisseur d'identité ne bloque plus les autres
	// requêtes, et le client HTTP est partagé (connexions réutilisées).
	refreshMu sync.Mutex
	client    *http.Client
}

const (
	// jwksTTL durée de validité d'un jeu de clés avant relecture.
	jwksTTL = 5 * time.Minute
	// jwksRetryBackoff délai minimal entre deux tentatives après un échec :
	// sans lui, chaque requête relançait une récupération pendant la panne.
	jwksRetryBackoff = 30 * time.Second
	// jwksClientTimeout borne l'appel réseau (reste sous le délai des sondes).
	jwksClientTimeout = 5 * time.Second
)

type jwkKey struct {
	Kty string `json:"kty"`
	Kid string `json:"kid"`
	N   string `json:"n"`
	E   string `json:"e"`
	Crv string `json:"crv"`
	X   string `json:"x"`
	Y   string `json:"y"`
}
type jwkSet struct {
	Keys []jwkKey `json:"keys"`
}

func NewAuth(jwtSecret, supabaseAuthURL string) *Auth {
	issuer := issuerFromAuthURL(supabaseAuthURL)
	jwksURL := ""
	if issuer != "" {
		jwksURL = issuer + "/.well-known/jwks.json"
	}
	return &Auth{
		jwtSecret: jwtSecret,
		jwksURL:   jwksURL,
		issuer:    issuer,
		client:    &http.Client{Timeout: jwksClientTimeout},
	}
}

// issuerFromAuthURL dérive l'émetteur attendu du jeton Supabase. GoTrue
// expose ses routes sous `/auth/v1` et émet `iss` égal à cette base ; une URL
// déjà préfixée (`https://auth.qoe.fi/auth/v1`) ne doit pas être doublée.
// Une URL non absolue ou non HTTP(S) ne produit aucun émetteur : les jetons
// sont alors refusés faute d'`iss` vérifiable (jamais validés à l'aveugle).
func issuerFromAuthURL(raw string) string {
	base := strings.TrimSpace(raw)
	if base == "" {
		return ""
	}
	u, err := url.Parse(base)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return ""
	}
	u.User = nil
	u.RawQuery = ""
	u.Fragment = ""
	path := strings.TrimRight(u.Path, "/")
	if !strings.HasSuffix(path, "/auth/v1") {
		path += "/auth/v1"
	}
	u.Path = path
	u.RawPath = ""
	return strings.TrimRight(u.String(), "/")
}

// OptionalAuth valide le Bearer token si présent (lectures publiques paywall),
// sans exiger d'authentification. L'UID est injecté dans le contexte sinon.
func (a *Auth) OptionalAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := r.Header.Get("Authorization")
		if header == "" {
			next.ServeHTTP(w, r)
			return
		}
		token := strings.TrimPrefix(header, "Bearer ")
		if token == header {
			next.ServeHTTP(w, r)
			return
		}
		claims, err := a.parseToken(token)
		if err != nil {
			next.ServeHTTP(w, r)
			return
		}
		if sub, ok := claims["sub"].(string); ok && sub != "" {
			ctx := context.WithValue(r.Context(), UserIDKey, sub)
			ctx = context.WithValue(ctx, ClaimsKey, claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		} else {
			next.ServeHTTP(w, r)
		}
	})
}

// CombinedAuth accepte un JWT Supabase OU une clé API `qoe_live_…`.
// Injecte l'UID (+ publication pour les clés API) dans le contexte.
// Usage : protéger les routes créateur accessibles aux deux types de clients.
func (a *Auth) CombinedAuth(q *db.Queries) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if _, isAPIKey := apiKeyToken(r); isAPIKey {
				ctx, ok, err := apiKeyUserIDErr(q, r)
				if err != nil {
					// Panne de lecture : ce n'est pas « votre clé est fausse ».
					writeUnavailable(w, "Vérification de la clé API momentanément indisponible")
					return
				}
				if !ok {
					writeUnauthorized(w, "Clé API invalide ou accès révoqué")
					return
				}
				RequireWritableAPIKey(next).ServeHTTP(w, r.WithContext(ctx))
				return
			}
			a.Middleware(next).ServeHTTP(w, r)
		})
	}
}

// Middleware valide le Bearer token Supabase et injecte l'UID dans le contexte.
func (a *Auth) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := r.Header.Get("Authorization")
		if header == "" {
			writeUnauthorized(w, "Authorization header manquant")
			return
		}

		token := strings.TrimPrefix(header, "Bearer ")
		if token == header {
			writeUnauthorized(w, "Token non-Bearer")
			return
		}

		claims, err := a.parseToken(token)
		if err != nil {
			writeUnauthorized(w, "Token invalide ou expiré")
			return
		}

		sub, _ := claims["sub"].(string)
		if sub == "" {
			writeUnauthorized(w, "Token sans sujet (sub)")
			return
		}

		ctx := context.WithValue(r.Context(), UserIDKey, sub)
		ctx = context.WithValue(ctx, ClaimsKey, claims)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (a *Auth) parseToken(tokenString string) (jwt.MapClaims, error) {
	// 1) HS256 avec le secret (GoTrue legacy `sb_secret_…`).
	secret := a.hmacSecret()
	if len(secret) > 0 {
		token, err := jwt.Parse(tokenString, func(t *jwt.Token) (interface{}, error) {
			if t.Method.Alg() != jwt.SigningMethodHS256.Alg() {
				return nil, fmt.Errorf("méthode de signature inattendue: %v", t.Header["alg"])
			}
			return secret, nil
		}, jwt.WithExpirationRequired())
		if err == nil && token.Valid {
			if claims, ok := token.Claims.(jwt.MapClaims); ok {
				if err := validateUserClaims(claims, a.issuer); err != nil {
					return nil, err
				}
				return claims, nil
			}
		}
	}

	// 2) RS256/ES256 via JWKS (Supabase moderne / self-hosted).
	if a.jwksURL != "" {
		key, err := a.findJWKSKey(tokenString)
		if err == nil {
			token, err := jwt.Parse(tokenString, func(t *jwt.Token) (interface{}, error) {
				return key, nil
			}, jwt.WithValidMethods([]string{"RS256", "ES256", "ES384", "ES512"}), jwt.WithExpirationRequired())
			if err == nil && token.Valid {
				if claims, ok := token.Claims.(jwt.MapClaims); ok {
					if err := validateUserClaims(claims, a.issuer); err != nil {
						return nil, err
					}
					return claims, nil
				}
			}
		}
	}

	return nil, fmt.Errorf("token invalide")
}

// validateUserClaims refuse les jetons qui ne représentent pas un utilisateur
// final : une clé anon/service_role Supabase ne doit jamais ouvrir une route
// authentifiée, même si elle est correctement signée par le projet. L'absence
// de `aud` reste tolérée pour les jetons legacy/tests, mais une audience
// présente et étrangère est un refus explicite.
func validateUserClaims(claims jwt.MapClaims, expectedIssuer string) error {
	issuer, _ := claims["iss"].(string)
	issuer = strings.TrimSpace(issuer)
	if expectedIssuer != "" {
		// GoTrue émet historiquement l'un ou l'autre selon `API_EXTERNAL_URL`
		// (base nue ou base + `/auth/v1`) : les deux désignent le MÊME hôte et
		// le MÊME projet. Tout autre émetteur est refusé.
		baseIssuer := strings.TrimSuffix(expectedIssuer, "/auth/v1")
		if issuer == "" || (issuer != expectedIssuer && issuer != baseIssuer) {
			return fmt.Errorf("émetteur JWT inattendu")
		}
	} else if issuer == "" {
		// Sans configuration d'émetteur (tests isolés), un jeton sans `iss`
		// reste indistinguable d'un jeton d'un autre projet : refus.
		return fmt.Errorf("claim iss manquant")
	}
	if raw, ok := claims["aud"]; ok {
		if !audienceContains(raw, "authenticated") {
			return fmt.Errorf("audience JWT non utilisateur")
		}
	}
	if role, _ := claims["role"].(string); role == "anon" || role == "service_role" {
		return fmt.Errorf("rôle JWT non utilisateur")
	}
	return nil
}

func audienceContains(raw any, want string) bool {
	switch v := raw.(type) {
	case string:
		return v == want
	case []any:
		for _, item := range v {
			if s, _ := item.(string); s == want {
				return true
			}
		}
	case []string:
		for _, s := range v {
			if s == want {
				return true
			}
		}
	}
	return false
}

// hmacSecret décode la clé GoTrue : si elle commence par "sb_secret_", on base64-décode la suite.
func (a *Auth) hmacSecret() []byte {
	s := a.jwtSecret
	if s == "" {
		return nil
	}
	const prefix = "sb_secret_"
	if strings.HasPrefix(s, prefix) {
		b64 := s[len(prefix):]
		if len(b64)%4 != 0 {
			b64 += strings.Repeat("=", 4-len(b64)%4)
		}
		if raw, err := base64.URLEncoding.DecodeString(b64); err == nil {
			return raw
		}
		if raw, err := base64.StdEncoding.DecodeString(b64); err == nil {
			return raw
		}
		return []byte(s)
	}
	return []byte(s)
}

// findJWKSKey retrouve la clé publique (RSA ou ECDSA) qui valide le token,
// en essayant chaque clé du JWKS. Supabase signe en ES256 (P-256) sur les
// projets récents, en RS256 sur les plus anciens — on gère les deux.
func (a *Auth) findJWKSKey(tokenString string) (interface{}, error) {
	set, err := a.getJWKS()
	if err != nil {
		return nil, err
	}
	// On essaie sans connaître le kid : on tente chaque clé.
	var lastErr error
	for _, k := range set.Keys {
		var key interface{}
		switch k.Kty {
		case "RSA":
			key, err = buildRSAKey(k)
		case "EC":
			key, err = buildECKey(k)
		default:
			lastErr = fmt.Errorf("type de clé JWKS non supporté: %s", k.Kty)
			continue
		}
		if err != nil {
			lastErr = err
			continue
		}
		token, err := jwt.Parse(tokenString, func(t *jwt.Token) (interface{}, error) {
			if !jwksAlgorithmAllowed(t.Method.Alg(), k) {
				return nil, fmt.Errorf("algorithme JWKS inattendu: %v", t.Header["alg"])
			}
			return key, nil
		})
		if err == nil && token.Valid {
			return key, nil
		}
		lastErr = err
	}
	return nil, lastErr
}

func jwksAlgorithmAllowed(alg string, key jwkKey) bool {
	switch key.Kty {
	case "RSA":
		return alg == "RS256"
	case "EC":
		switch key.Crv {
		case "P-256":
			return alg == "ES256"
		case "P-384":
			return alg == "ES384"
		case "P-521":
			return alg == "ES512"
		}
	}
	return false
}

func (a *Auth) getJWKS() (*jwkSet, error) {
	if a.jwksURL == "" {
		return nil, fmt.Errorf("aucun JWKS configuré")
	}

	a.mu.Lock()
	set, fetched, lastErr := a.jwks, a.fetched, a.lastErr
	a.mu.Unlock()
	if set != nil && time.Since(fetched) < jwksTTL {
		return set, nil
	}
	if err := staleJWKSError(lastErr); err != nil {
		return a.usableJWKS(set, err)
	}

	// Une seule récupération à la fois ; les autres attendent puis relisent
	// l'état (aucune sérialisation réseau sous `mu`).
	a.refreshMu.Lock()
	defer a.refreshMu.Unlock()

	a.mu.Lock()
	set, fetched, lastErr = a.jwks, a.fetched, a.lastErr
	a.mu.Unlock()
	if set != nil && time.Since(fetched) < jwksTTL {
		return set, nil
	}
	if err := staleJWKSError(lastErr); err != nil {
		return a.usableJWKS(set, err)
	}

	fresh, err := a.fetchJWKS()
	if err != nil {
		a.mu.Lock()
		a.lastErr = time.Now()
		a.mu.Unlock()
		return a.usableJWKS(set, err)
	}
	a.mu.Lock()
	a.jwks = fresh
	a.fetched = time.Now()
	a.lastErr = time.Time{}
	a.mu.Unlock()
	return fresh, nil
}

// staleJWKSError dit si la dernière tentative est trop récente pour réessayer.
func staleJWKSError(lastErr time.Time) error {
	if lastErr.IsZero() {
		return nil
	}
	if elapsed := time.Since(lastErr); elapsed < jwksRetryBackoff {
		return fmt.Errorf("jwks: dernière récupération en échec il y a %s (nouvelle tentative dans %s)",
			elapsed.Round(time.Second), (jwksRetryBackoff - elapsed).Round(time.Second))
	}
	return nil
}

// usableJWKS sert une clé encore en cache même périmée : une panne du
// fournisseur ne doit pas déconnecter tous les utilisateurs. Sans cache, l'échec
// remonte (le jeton est refusé, jamais validé à l'aveugle).
func (a *Auth) usableJWKS(set *jwkSet, err error) (*jwkSet, error) {
	if set != nil {
		return set, nil
	}
	return nil, err
}

// fetchJWKS récupère le jeu de clés (appel réseau, hors verrou d'état).
func (a *Auth) fetchJWKS() (*jwkSet, error) {
	client := a.client
	if client == nil {
		client = &http.Client{Timeout: jwksClientTimeout}
	}
	resp, err := client.Get(a.jwksURL)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("jwks status %d", resp.StatusCode)
	}

	var set jwkSet
	if err := json.NewDecoder(resp.Body).Decode(&set); err != nil {
		return nil, err
	}
	return &set, nil
}

func writeUnauthorized(w http.ResponseWriter, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusUnauthorized)
	fmt.Fprintf(w, `{"error":%q}`, msg)
}
