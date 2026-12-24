// Package emailverify vérifie qu'une adresse e-mail est confirmée côté
// fournisseur d'identité (GoTrue) avant d'autoriser une première publication.
package emailverify

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Verifier dit si le compte a une adresse e-mail confirmée.
type Verifier interface {
	IsVerified(ctx context.Context, userID string) (bool, error)
}

// Service interroge l'API admin GoTrue (service role).
type Service struct {
	baseURL string
	secret  string
	http    *http.Client
}

// New construit un vérificateur. Une configuration vide reste un vérificateur
// non nil : en production, une erreur de configuration doit refuser la
// publication (fail-closed), jamais laisser passer sans vérifier.
func New(baseURL, serviceRoleKey string) *Service {
	return &Service{
		baseURL: strings.TrimSuffix(strings.TrimSpace(baseURL), "/"),
		secret:  strings.TrimSpace(serviceRoleKey),
		http:    &http.Client{Timeout: 8 * time.Second},
	}
}

// IsVerified lit `email_confirmed_at` de l'utilisateur GoTrue.
func (s *Service) IsVerified(ctx context.Context, userID string) (bool, error) {
	if s == nil || s.baseURL == "" || s.secret == "" {
		return false, errors.New("vérification d'e-mail non configurée")
	}
	if strings.TrimSpace(userID) == "" {
		return false, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		s.baseURL+"/auth/v1/admin/users/"+url.PathEscape(userID), nil)
	if err != nil {
		return false, err
	}
	req.Header.Set("apikey", s.secret)
	req.Header.Set("Authorization", "Bearer "+s.secret)
	res, err := s.http.Do(req)
	if err != nil {
		return false, err
	}
	defer res.Body.Close()
	var out map[string]any
	_ = json.NewDecoder(res.Body).Decode(&out)
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return false, fmt.Errorf("fournisseur d'identité: statut %d", res.StatusCode)
	}
	confirmed, _ := out["email_confirmed_at"].(string)
	return strings.TrimSpace(confirmed) != "", nil
}
