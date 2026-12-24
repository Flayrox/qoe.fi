package admin

// =====================================================================
// 🔐 MFA staff — inventaire des comptes et exigence de preuve forte
// =====================================================================
// L'écran `/admin/access` porte deux vérités avant d'armer le refus :
//   - qui ouvre la console (rôles actifs ou promotion historique superadmin)
//     et qui possède un facteur fort vérifié (TOTP / WebAuthn) ;
//   - si l'exigence de MFA forte est active, portée par le flag
//     `authz-enforce` (un seul interrupteur pour toute la console).
//
// L'inventaire lit `auth.mfa_factors` (table GoTrue/Supabase). Cette table vit
// hors des migrations de l'app : si elle est absente (base locale de test ou
// schéma auth non monté), l'inventaire reste lisible et le dit
// (`mfaInventoryAvailable = false`) — jamais une panic ni une page blanche.
//
// La bascule passe par le service (pas d'écriture directe Next.js/Supabase) :
// capacité `admin.access.grant` + preuve N2, et la trace d'audit est écrite
// systématiquement, comme tout mouvement d'accès staff.
// =====================================================================

import (
	"context"
	"errors"
	"sort"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/qoefi/api/internal/flags"
)

// AccessMfaStaff est une personne qui ouvre la console, avec son état MFA.
type AccessMfaStaff struct {
	UserID           string   `json:"userId"`
	Email            string   `json:"email"`
	Name             *string  `json:"name"`
	Username         *string  `json:"username"`
	Roles            []string `json:"roles"`
	LegacySuperadmin bool     `json:"legacySuperadmin"`
	MfaEnabled       bool     `json:"mfaEnabled"`
	MfaMethods       []string `json:"mfaMethods"`
}

// AccessMfaOverview est ce que lit `/admin/access` : l'état de l'exigence et
// l'inventaire des comptes staff.
type AccessMfaOverview struct {
	Enforced bool `json:"enforced"`
	// MfaInventoryAvailable : faux si `auth.mfa_factors` n'est pas lisible
	// (table absente). L'écran le dit au lieu d'afficher « aucun MFA ».
	MfaInventoryAvailable bool             `json:"mfaInventoryAvailable"`
	Staff                 []AccessMfaStaff `json:"staff"`
}

// MfaEnforcementState est la réponse d'une bascule.
type MfaEnforcementState struct {
	Key     string `json:"key"`
	Enabled bool   `json:"enabled"`
}

const accessMfaStaffQuery = `
	SELECT u."id", u."email", u."name", u."username",
	       (u."role" = 'superadmin') AS legacy_superadmin,
	       COALESCE((
	           SELECT array_agg(DISTINCT ur."roleKey")
	             FROM "AdminUserRole" ur
	            WHERE ur."userId" = u."id"
	              AND (ur."expiresAt" IS NULL OR ur."expiresAt" > CURRENT_TIMESTAMP)
	       ), '{}') AS roles
	  FROM "User" u
	 WHERE u."role" = 'superadmin'
	    OR EXISTS (
	        SELECT 1 FROM "AdminUserRole" ur
	         WHERE ur."userId" = u."id"
	           AND (ur."expiresAt" IS NULL OR ur."expiresAt" > CURRENT_TIMESTAMP)
	    )
	 ORDER BY u."email" ASC
	 LIMIT 500`

const accessMfaFactorsQuery = `
	SELECT user_id::text, factor_type::text
	  FROM auth.mfa_factors
	 WHERE status = 'verified'`

const accessMfaFlagQuery = `SELECT "is_enabled" FROM feature_flags WHERE "key" = $1`

const accessMfaUpsertFlagQuery = `
	INSERT INTO feature_flags ("key", "is_enabled", "description", "target_roles", "updated_at")
	VALUES ($1, $2, NULL, '{all}', now())
	ON CONFLICT ("key") DO UPDATE
	   SET "is_enabled" = EXCLUDED."is_enabled", "updated_at" = now()`

// readMfaFlag lit l'état PERSISTÉ du flag `authz-enforce` (pas le cache, pour
// qu'un écran d'administration ne mente pas juste après une bascule).
func readMfaFlag(ctx context.Context, pool interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}) (bool, error) {
	var enabled bool
	err := pool.QueryRow(ctx, accessMfaFlagQuery, flags.AuthzEnforce).Scan(&enabled)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return enabled, err
}

// AccessMfaOverview rend l'état de l'exigence MFA et l'inventaire des comptes
// staff. Lecture seule (`admin.access.read`).
func (s *Service) AccessMfaOverview(ctx context.Context) (AccessMfaOverview, error) {
	pool, err := s.requirePool()
	if err != nil {
		return AccessMfaOverview{}, err
	}

	out := AccessMfaOverview{Staff: []AccessMfaStaff{}}
	enforced, err := readMfaFlag(ctx, pool)
	if err != nil {
		return AccessMfaOverview{}, err
	}
	out.Enforced = enforced

	rows, err := pool.Query(ctx, accessMfaStaffQuery)
	if err != nil {
		return AccessMfaOverview{}, err
	}
	for rows.Next() {
		var (
			item     AccessMfaStaff
			name     pgtype.Text
			username pgtype.Text
			roles    []string
		)
		if err := rows.Scan(&item.UserID, &item.Email, &name, &username, &item.LegacySuperadmin, &roles); err != nil {
			rows.Close()
			return AccessMfaOverview{}, err
		}
		item.Name = textPtr(name)
		item.Username = textPtr(username)
		if roles == nil {
			roles = []string{}
		}
		item.Roles = roles
		item.MfaMethods = []string{}
		out.Staff = append(out.Staff, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return AccessMfaOverview{}, err
	}
	rows.Close()

	// Facteurs vérifiés : requête séparée pour qu'une table auth absente ne
	// rende pas l'inventaire des comptes illisible.
	factorRows, err := pool.Query(ctx, accessMfaFactorsQuery)
	if err != nil {
		out.MfaInventoryAvailable = false
		return out, nil
	}
	byUser := map[string]map[string]bool{}
	for factorRows.Next() {
		var userID, factorType string
		if err := factorRows.Scan(&userID, &factorType); err != nil {
			factorRows.Close()
			out.MfaInventoryAvailable = false
			return out, nil
		}
		factorType = strings.TrimSpace(factorType)
		if factorType == "" {
			continue
		}
		if byUser[userID] == nil {
			byUser[userID] = map[string]bool{}
		}
		byUser[userID][factorType] = true
	}
	if err := factorRows.Err(); err != nil {
		factorRows.Close()
		out.MfaInventoryAvailable = false
		return out, nil
	}
	factorRows.Close()
	out.MfaInventoryAvailable = true

	for i := range out.Staff {
		methods := byUser[out.Staff[i].UserID]
		if len(methods) == 0 {
			continue
		}
		list := make([]string, 0, len(methods))
		for m := range methods {
			list = append(list, m)
		}
		sort.Strings(list)
		out.Staff[i].MfaMethods = list
		out.Staff[i].MfaEnabled = true
	}
	return out, nil
}

// SetMfaEnforcement active ou désactive l'exigence de MFA forte (flag
// `authz-enforce`). Chaque changement est écrit dans le journal d'audit
// (`access.mfa_enforcement`), avec l'ancien et le nouvel état. Le cache des
// flags est invalidé pour que la bascule s'applique sans attendre le TTL.
func (s *Service) SetMfaEnforcement(ctx context.Context, staffID string, enabled bool, reason string) (MfaEnforcementState, error) {
	pool, err := s.requirePool()
	if err != nil {
		return MfaEnforcementState{}, err
	}
	previous, err := readMfaFlag(ctx, pool)
	if err != nil {
		return MfaEnforcementState{}, err
	}
	state := MfaEnforcementState{Key: flags.AuthzEnforce, Enabled: previous}
	if previous == enabled {
		return state, nil
	}
	if _, err := pool.Exec(ctx, accessMfaUpsertFlagQuery, flags.AuthzEnforce, enabled); err != nil {
		return MfaEnforcementState{}, err
	}
	reason = strings.TrimSpace(reason)
	metadata := map[string]any{
		"enabled":  enabled,
		"previous": previous,
	}
	if reason != "" {
		metadata["reason"] = reason
	}
	s.logAudit(ctx, staffID, "access.mfa_enforcement", "platform", flags.AuthzEnforce, metadata)
	if s.flags != nil {
		s.flags.Invalidate()
	}
	return MfaEnforcementState{Key: flags.AuthzEnforce, Enabled: enabled}, nil
}
