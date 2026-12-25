// Jetons de notification push (Expo) : enregistrement et retrait par appareil.
package notifications

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"unicode"

	"github.com/qoefi/api/internal/response"
)

const (
	pushTokenMinLen = 8
	pushTokenMaxLen = 512
	// maxPushTokensPerUser borne le nombre d'appareils actifs d'un compte.
	maxPushTokensPerUser = 20
)

type pushTokenInput struct {
	Token    string `json:"token"`
	Platform string `json:"platform"`
}

func validPushToken(token string) bool {
	if len(token) < pushTokenMinLen || len(token) > pushTokenMaxLen {
		return false
	}
	for _, r := range token {
		if r > unicode.MaxASCII || r < 0x21 || r == 0x7f {
			return false
		}
	}
	return true
}

func validPushPlatform(platform string) bool {
	return platform == "ios" || platform == "android" || platform == "web"
}

// registerPushToken : POST /v1/me/push-tokens {token, platform}
// Upsert par jeton : le même appareil change de propriétaire au changement de compte.
func (h *Handler) registerPushToken(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userID(w, r)
	if !ok {
		return
	}
	var in pushTokenInput
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10)).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	token := strings.TrimSpace(in.Token)
	platform := strings.ToLower(strings.TrimSpace(in.Platform))
	if !validPushToken(token) {
		response.BadRequest(w, "jeton push invalide")
		return
	}
	if !validPushPlatform(platform) {
		response.BadRequest(w, "plateforme push invalide")
		return
	}
	if err := h.svc.RegisterPushToken(r.Context(), userID, token, platform); err != nil {
		response.Internal(w)
		return
	}
	response.OK(w, map[string]bool{"success": true})
}

// unregisterPushToken : DELETE /v1/me/push-tokens {token}
func (h *Handler) unregisterPushToken(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userID(w, r)
	if !ok {
		return
	}
	var in pushTokenInput
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10)).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	token := strings.TrimSpace(in.Token)
	if !validPushToken(token) {
		response.BadRequest(w, "jeton push invalide")
		return
	}
	if err := h.svc.UnregisterPushToken(r.Context(), userID, token); err != nil {
		response.Internal(w)
		return
	}
	response.OK(w, map[string]bool{"success": true})
}

// RegisterPushToken enregistre (ou transfère) le jeton d'appareil du compte.
func (s *Service) RegisterPushToken(ctx context.Context, userID, token, platform string) error {
	uid := toUUID(userID)
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("push token: begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `
		INSERT INTO "PushToken" ("id", "userId", "token", "platform", "createdAt", "updatedAt")
		VALUES (gen_random_uuid()::text, $1, $2, $3, now(), now())
		ON CONFLICT ("token") DO UPDATE
		SET "userId" = EXCLUDED."userId",
		    "platform" = EXCLUDED."platform",
		    "updatedAt" = now()
	`, uid, token, platform); err != nil {
		return fmt.Errorf("push token: upsert: %w", err)
	}
	// Purge des plus anciens appareils au-delà de la limite.
	if _, err := tx.Exec(ctx, `
		DELETE FROM "PushToken"
		WHERE "userId" = $1
		  AND "id" NOT IN (
			SELECT "id" FROM "PushToken"
			WHERE "userId" = $1
			ORDER BY "updatedAt" DESC
			LIMIT $2
		  )
	`, uid, maxPushTokensPerUser); err != nil {
		return fmt.Errorf("push token: purge: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("push token: commit: %w", err)
	}
	return nil
}

// UnregisterPushToken retire le jeton de l'appareil pour ce compte uniquement.
func (s *Service) UnregisterPushToken(ctx context.Context, userID, token string) error {
	_, err := s.pool.Exec(ctx, `
		DELETE FROM "PushToken" WHERE "token" = $1 AND "userId" = $2
	`, token, toUUID(userID))
	if err != nil {
		return fmt.Errorf("push token: delete: %w", err)
	}
	return nil
}
