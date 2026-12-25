package users

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hibiken/asynq"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/antispam"
	"github.com/qoefi/api/internal/shared/identifier"
	"github.com/qoefi/api/internal/subscriptions"
	"github.com/qoefi/api/internal/trust"
)

// ValidationError marque une erreur corrigeable par le client (400). Toute
// autre erreur d'un service est une panne (500) : le handler ne confond plus
// « nom d'utilisateur déjà pris » et « base indisponible ».
type ValidationError struct {
	Message string
}

func (e ValidationError) Error() string { return e.Message }

func invalid(msg string) error { return ValidationError{Message: msg} }

type Service struct {
	pool     pooler
	gotrue   *goTrueClient
	consent  SignupConsentRecorder
	trustSvc *trust.Service
	asynq    *asynq.Client
}

// SetTrustService branche le cache Trust pour invalidation temps réel.
func (s *Service) SetTrustService(ts *trust.Service) { s.trustSvc = ts }

// SetAsynqClient branche le client asynq pour l'envoi d'alertes de sécurité.
func (s *Service) SetAsynqClient(c *asynq.Client) { s.asynq = c }

type Identity struct {
	Email string `json:"email"`
}

func (s *Service) Identity(ctx context.Context, userID string) (Identity, error) {
	var out Identity
	err := s.pool.QueryRow(ctx, `SELECT email FROM "User" WHERE id = $1`, toUUID(userID)).Scan(&out.Email)
	if err != nil {
		return out, err
	}
	return out, nil
}

func (s *Service) MFA(ctx context.Context, userID, authorization string) (map[string]any, error) {
	return s.gotrueRequest(ctx, userID, authorization, http.MethodGet, "/auth/v1/factors", nil)
}
func (s *Service) MFARequest(ctx context.Context, userID, authorization, method, path string, payload map[string]any) (map[string]any, error) {
	return s.gotrueRequest(ctx, userID, authorization, method, path, payload)
}

// defaultFactorName est le nom lisible du premier facteur TOTP.
const defaultFactorName = "qoefi"

// NextFactorName choisit un `friendly_name` libre pour un nouveau facteur TOTP.
//
// GoTrue refuse deux facteurs du même nom sur un même compte (`422`
// `mfa_factor_name_conflict`). Une inscription interrompue — l'utilisateur
// ferme l'onglet avant de saisir son code — laisse derrière elle un facteur
// non vérifié, et toute nouvelle tentative échouait alors définitivement :
// impossible de configurer la MFA, donc impossible de débloquer une action
// sensible. Ici on numérote simplement le nom jusqu'à en trouver un libre.
func (s *Service) NextFactorName(ctx context.Context, userID, authorization string) string {
	return s.nextFactorName(ctx, userID, authorization, defaultFactorName, s.MFA)
}

// nextFactory permet de tester la numérotation sans appeler GoTrue.
func (s *Service) nextFactorName(
	ctx context.Context,
	userID, authorization, base string,
	list func(context.Context, string, string) (map[string]any, error),
) string {
	used := map[string]bool{}
	if data, err := list(ctx, userID, authorization); err == nil {
		collect := func(value any) {
			items, ok := value.([]any)
			if !ok {
				return
			}
			for _, item := range items {
				factor, ok := item.(map[string]any)
				if !ok {
					continue
				}
				if name, ok := factor["friendly_name"].(string); ok && name != "" {
					used[name] = true
				}
			}
		}
		collect(data["all"])
		collect(data["totp"])
		collect(data["phone"])
	} else {
		// Liste indisponible : on garde un nom stable plutôt que d'inventer un
		// suffixe aléatoire qui s'accumulerait à chaque tentative.
		return base
	}

	if !used[base] {
		return base
	}
	for i := 2; i < 1000; i++ {
		candidate := fmt.Sprintf("%s %d", base, i)
		if !used[candidate] {
			return candidate
		}
	}
	return fmt.Sprintf("%s %d", base, time.Now().Unix())
}
func (s *Service) MFADelete(ctx context.Context, userID, authorization, path string) error {
	_, err := s.gotrueRequest(ctx, userID, authorization, http.MethodDelete, path, nil)
	if err == nil {
		s.RecordSecurityEvent(ctx, userID, "", "mfa_removed", "", "", nil, true)
	}
	return err
}
func (s *Service) gotrueRequest(ctx context.Context, userID, authorization, method, path string, payload map[string]any) (map[string]any, error) {
	return s.identityClient().requestWithAuthorization(ctx, userID, authorization, method, path, payload)
}

// identityClient renvoie le client GoTrue sans muter le Service : l'ancien
// assignement paresseux (`s.gotrue = …`) écrivait le même champ depuis
// plusieurs requêtes concurrentes (course de données).
func (s *Service) identityClient() *goTrueClient {
	if s.gotrue != nil {
		return s.gotrue
	}
	return newGoTrueClient(os.Getenv("SUPABASE_AUTH_URL"), os.Getenv("SUPABASE_SERVICE_ROLE_KEY"))
}

// Sentinelles de réauthentification : une panne de lecture n'est pas un mot
// de passe faux (les handlers distinguaient mal les deux : un 400 «
// Réauthentification échouée » cachait l'incident).
var (
	ErrCurrentPasswordRequired = errors.New("Le mot de passe actuel est requis.")
	ErrPasswordMismatch        = errors.New("Réauthentification échouée.")
)

// validEmailShape borne l'adresse avant l'envoi au fournisseur d'identité.
func validEmailShape(email string) bool {
	if len(email) < 3 || len(email) > 320 {
		return false
	}
	at := strings.LastIndex(email, "@")
	if at <= 0 || at == len(email)-1 {
		return false
	}
	if strings.ContainsAny(email, " \t\r\n,") {
		return false
	}
	return strings.Contains(email[at+1:], ".")
}

func (s *Service) reauthenticate(ctx context.Context, userID, currentPassword string) error {
	var email string
	if err := s.pool.QueryRow(ctx, `SELECT email FROM "User" WHERE id = $1`, toUUID(userID)).Scan(&email); err != nil {
		return err
	}
	if strings.TrimSpace(currentPassword) == "" {
		return ErrCurrentPasswordRequired
	}
	return s.identityClient().verifyPassword(ctx, email, currentPassword)
}

func (s *Service) ChangeEmail(ctx context.Context, userID, currentPassword, newEmail string) error {
	if err := s.reauthenticate(ctx, userID, currentPassword); err != nil {
		// Mot de passe faux = 400 côté handler ; panne DB = 500.
		return err
	}
	newEmail = strings.ToLower(strings.TrimSpace(newEmail))
	if !validEmailShape(newEmail) {
		return invalid("Adresse email invalide.")
	}
	if err := s.identityClient().updateUser(ctx, userID, map[string]any{"email": newEmail, "email_confirm": false}); err != nil {
		return err
	}
	_, err := s.pool.Exec(ctx, `UPDATE "User" SET email = $1, "updatedAt" = now() WHERE id = $2`, newEmail, toUUID(userID))
	if err != nil {
		return err
	}
	s.RecordSecurityEvent(ctx, userID, newEmail, "email_changed", "", "", map[string]any{"newEmail": newEmail}, true)
	// Les abonnements NE SUIVENT PAS ici (fiche 01 §4) : basculer les envois
	// vers une adresse non vérifiée exposerait les newsletters à une adresse
	// que personne n'a prouvée. La migration passe par
	// POST /v1/me/email-migrate-subscriptions, qui vérifie d'abord auprès du
	// fournisseur d'identité que la nouvelle adresse est confirmée. Sans cet
	// appel, les envois continuent vers l'ancienne adresse vérifiée — jamais
	// vers la nouvelle non vérifiée.
	return nil
}

// RevokeUserSessions révoque TOUTES les sessions d'un compte côté fournisseur
// (y compris les sessions élevées et les step-up) : l'utilisateur est
// déconnecté partout et doit se réauthentifier. Opération réservée au staff
// (route admin) pour compromission suspectée ou récupération après perte de
// facteurs — jamais automatique, jamais par SMS seul, toujours journalisée
// côté appelant. Il n'existe pas de révocation « seulement les sessions
// élevées » côté GoTrue : le périmètre large est assumé et documenté à
// l'utilisateur concerné.
func (s *Service) RevokeUserSessions(ctx context.Context, userID string) error {
	if strings.TrimSpace(userID) == "" {
		return errors.New("identifiant requis")
	}
	_, err := s.identityClient().request(ctx, userID, http.MethodDelete, "/auth/v1/admin/users/"+userID+"/sessions", nil)
	return err
}

// MigrateSubscriptionsToVerifiedEmail migre la réception des newsletters du
// compte vers son adresse actuelle, après vérification de celle-ci (fiche 01
// §4). Règles : l'adresse du compte doit être confirmée côté fournisseur
// d'identité ; seuls les abonnements actifs migrent ; jamais de doublon (si
// un abonnement existe déjà pour la nouvelle adresse, l'ancien reste) ;
// jamais de réactivation (les désabonnés restent désabonnés). Idempotent :
// rejouer ne change rien une fois migré.
func (s *Service) MigrateSubscriptionsToVerifiedEmail(ctx context.Context, userID string) (int, error) {
	account, err := s.identityClient().getUser(ctx, userID)
	if err != nil {
		return 0, err
	}
	newEmail, _ := account["email"].(string)
	newEmail = strings.ToLower(strings.TrimSpace(newEmail))
	if newEmail == "" || !strings.Contains(newEmail, "@") {
		return 0, errors.New("Adresse du compte illisible.")
	}
	if !accountEmailConfirmed(account) {
		return 0, errors.New("Confirmez d'abord votre nouvelle adresse, puis relancez la migration.")
	}
	var migrated int64
	// Seuls les actifs migrent ; la clause NOT EXISTS évite tout doublon si
	// la nouvelle adresse a déjà son propre abonnement à la publication.
	err = s.pool.QueryRow(ctx, `
		WITH moved AS (
		  UPDATE "Subscriber" s
		  SET email = $2, "updatedAt" = now()
		  WHERE s."userId" = $1
		    AND s."isActive" = true
		    AND s."receiveArticles" = true
		    AND NOT EXISTS (
		      SELECT 1 FROM "Subscriber" d
		      WHERE d."publisherId" = s."publisherId" AND d.email = $2
		    )
		  RETURNING id
		) SELECT COUNT(*) FROM moved`, toUUID(userID), newEmail).Scan(&migrated)
	if err != nil {
		return 0, err
	}
	return int(migrated), nil
}

// accountEmailConfirmed lit la confirmation d'adresse dans un objet
// utilisateur GoTrue (champ `email_confirmed_at`, parfois sous
// `confirmation_sent_at` seul quand jamais confirmé).
func accountEmailConfirmed(user map[string]any) bool {
	if user == nil {
		return false
	}
	confirmed, _ := user["email_confirmed_at"].(string)
	return strings.TrimSpace(confirmed) != ""
}

// GetEmailVerification renvoie l'adresse actuelle du compte et si elle est
// confirmée côté fournisseur d'identité. Utilisé par les parcours qui
// dispensent de confirmation e-mail quand l'adresse est déjà vérifiée
// (abonnement connecté fiche 01, migration d'abonnements) : on ne fait jamais
// confiance à une adresse déclarée par le client, seulement à celle lue ici.
func (s *Service) GetEmailVerification(ctx context.Context, userID string) (string, bool, error) {
	account, err := s.identityClient().getUser(ctx, userID)
	if err != nil {
		return "", false, err
	}
	email, _ := account["email"].(string)
	email = strings.ToLower(strings.TrimSpace(email))
	if email == "" || !strings.Contains(email, "@") {
		return "", false, errors.New("Adresse du compte illisible.")
	}
	return email, accountEmailConfirmed(account), nil
}

func (s *Service) ChangePassword(ctx context.Context, userID, currentPassword, newPassword string) error {
	if err := s.reauthenticate(ctx, userID, currentPassword); err != nil {
		return err
	}
	if len(newPassword) < 12 || len(newPassword) > 128 {
		return invalid("Le nouveau mot de passe doit contenir entre 12 et 128 caractères.")
	}
	if err := s.identityClient().updateUser(ctx, userID, map[string]any{"password": newPassword}); err != nil {
		return err
	}
	s.RecordSecurityEvent(ctx, userID, "", "password_changed", "", "", nil, true)
	return nil
}

func NewService(pool *pgxpool.Pool) *Service {
	return NewServiceWithGoTrue(pool, os.Getenv("SUPABASE_AUTH_URL"), os.Getenv("SUPABASE_SERVICE_ROLE_KEY"))
}

func NewServiceWithGoTrue(pool *pgxpool.Pool, authURL, serviceRoleKey string) *Service {
	return &Service{pool: pool, gotrue: newGoTrueClient(authURL, serviceRoleKey)}
}

type Contributor struct {
	ID          string  `json:"id"`
	Name        *string `json:"name"`
	Username    *string `json:"username"`
	LogoURL     *string `json:"logoUrl"`
	IsCertified bool    `json:"isCertified"`
	Slug        *string `json:"slug"`
	Subdomain   *string `json:"subdomain"`
	HeroText    *string `json:"heroText"`
}

func toUUID(id string) pgtype.UUID {
	u := pgtype.UUID{}
	_ = u.Scan(id)
	return u
}

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	v := t.String
	return &v
}

// SearchForContributors cherche des utilisateurs pour co-auteur (name/username/email contains, insensible).
// Mirroir de packages/api-client/src/actions/articles/index.ts searchArticleContributorsAction.
// ErrSearchQueryTooLong borne la recherche publique d'auteurs : sans borne,
// `q` alimentait un ILIKE `%…%` de taille arbitraire (coût DB et amplification).
var ErrSearchQueryTooLong = errors.New("recherche trop longue (80 caractères maximum)")

// SearchUsersOptions borne la pagination et le filtre de la recherche de comptes.
type SearchUsersOptions struct {
	Limit        int
	Offset       int
	VerifiedOnly bool
}

func (s *Service) SearchForContributors(ctx context.Context, query string, excludeIds []string, viewerID string) ([]Contributor, error) {
	return s.SearchUsers(ctx, query, excludeIds, viewerID, SearchUsersOptions{})
}

// SearchUsers cherche des comptes (nom/handle). Défaut compatible : 8 résultats,
// offset 0, tous les comptes. Limite plafonnée à 50, offset borné à 10000.
func (s *Service) SearchUsers(ctx context.Context, query string, excludeIds []string, viewerID string, opts SearchUsersOptions) ([]Contributor, error) {
	if len(query) < 2 {
		return []Contributor{}, nil
	}
	if utf8.RuneCountInString(query) > 80 {
		return nil, ErrSearchQueryTooLong
	}
	if len(excludeIds) > 50 {
		excludeIds = excludeIds[:50]
	}
	limit := opts.Limit
	if limit <= 0 {
		limit = 8
	}
	if limit > 50 {
		limit = 50
	}
	offset := opts.Offset
	if offset < 0 {
		offset = 0
	}
	if offset > 10000 {
		offset = 10000
	}
	q := "%" + query + "%"
	// Construit le tableau d'UUIDs à exclure
	excludeUUIDs := make([]pgtype.UUID, 0, len(excludeIds))
	for _, id := range excludeIds {
		if id != "" {
			excludeUUIDs = append(excludeUUIDs, toUUID(id))
		}
	}
	// Si aucun à exclure, on passe un tableau vide
	rows, err := s.pool.Query(ctx, `
		SELECT u.id::text, u.name, u.username, u."logoUrl", u."isCertified",
		       p.slug, p."subdomain", p."heroText"
		FROM "User" u
		LEFT JOIN "Publisher" p ON p.id = u."publisherId"
		WHERE u."isSuspended" = false AND u."isShadowbanned" = false
		  AND u.id != ALL($2::uuid[])
		  AND (u.name ILIKE $1 OR u.username ILIKE $1)
		  AND ($4::bool = false OR u."isCertified" = true)
		  AND NOT EXISTS (
		    SELECT 1 FROM "BlockedUser" b
		    WHERE (b."readerId" = $3 AND b."creatorId" = u.id)
		       OR (b."readerId" = u.id AND b."creatorId" = $3)
		  )
		ORDER BY u.name ASC, u.id ASC
		LIMIT $5 OFFSET $6
	`, q, excludeUUIDs, toUUID(viewerID), opts.VerifiedOnly, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Contributor
	for rows.Next() {
		var c Contributor
		var name, username, logo pgtype.Text
		var certified bool
		var pubSlug, pubSubdomain, pubHeroText pgtype.Text
		if err := rows.Scan(&c.ID, &name, &username, &logo, &certified, &pubSlug, &pubSubdomain, &pubHeroText); err != nil {
			return nil, err
		}
		c.Name = textPtr(name)
		c.Username = textPtr(username)
		c.LogoURL = textPtr(logo)
		c.IsCertified = certified
		c.Slug = textPtr(pubSlug)
		c.Subdomain = textPtr(pubSubdomain)
		c.HeroText = textPtr(pubHeroText)
		out = append(out, c)
	}
	if out == nil {
		out = []Contributor{}
	}
	return out, rows.Err()
}

// MediaPublicationForUser renvoie l'id de publication d'un média pour lequel
// l'utilisateur est membre actif (résolution du workspace MEDIA du dashboard).
// Retourne ("", nil) si non membre — parité prisma.mediaMember.findUnique.
func (s *Service) MediaPublisherForUser(ctx context.Context, userID, mediaID string) (string, error) {
	var pubID pgtype.Text
	err := s.pool.QueryRow(ctx, `
		SELECT p.id::text
		FROM "MediaMember" mm
		JOIN "Media" m ON m.id = mm."mediaId"
		JOIN "Publisher" p ON p.id = m."publisherId"
		WHERE mm."userId" = $1 AND mm."mediaId" = $2 AND mm.status = 'active'`,
		toUUID(userID), mediaID).Scan(&pubID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", nil
		}
		return "", err
	}
	if !pubID.Valid {
		return "", nil
	}
	return pubID.String, nil
}

// ── Profil lecteur (GET /v1/me, PATCH /v1/me/profile) ─────────────────────

// ReaderProfile est le profil lecteur renvoyé par GET /v1/me : identité +
// compteurs de la bibliothèque (suivis, mots masqués) — porté de
// getRequestDbUser / getAccountSettingsAction / login (Prisma).
type ReaderProfile struct {
	ID                     string   `json:"id"`
	Email                  string   `json:"email"`
	Name                   *string  `json:"name"`
	Username               *string  `json:"username"`
	LogoURL                *string  `json:"logoUrl"`
	OnboardingText         *string  `json:"onboardingText"`
	Pronouns               *string  `json:"pronouns"`
	Role                   string   `json:"role"`
	WalletBalanceCents     int32    `json:"walletBalanceCents"`
	HasCompletedOnboarding bool     `json:"hasCompletedOnboarding"`
	IsCertified            bool     `json:"isCertified"`
	AdvancedSettingsMode   bool     `json:"advancedSettingsMode"`
	ReadingLanguages       []string `json:"readingLanguages"`
	CreatedAt              string   `json:"createdAt"`
	FollowsCount           int32    `json:"followsCount"`
	MutedWordsCount        int32    `json:"mutedWordsCount"`
}

// Usernames are stable public identifiers: ASCII lowercase letters, digits,
// underscores and dots only. Keeping the rule here (rather than in the UI)
// makes every client and import path obey the same contract.
// A separator must be surrounded by identifier characters: dots and
// underscores are allowed, but never consecutively ("a..b", "a__b", etc.).
var usernamePattern = identifier.UsernamePattern

// CurrentUsername lit l'username actuel du compte. Utilisé par le PATCH
// /v1/me/profile pour conserver l'identité publique quand le corps du PATCH
// n'en contient pas — l'effacer par omission a coûté un @ephe (19/09).
func (s *Service) CurrentUsername(ctx context.Context, userID string, out *string) error {
	return s.pool.QueryRow(ctx,
		`SELECT COALESCE(username, '') FROM "User" WHERE id = $1`,
		toUUID(userID)).Scan(out)
}

// Profile retourne le profil lecteur complet (id = sub du JWT Supabase).
// HasPlus dit si le compte a les avantages lecteur Plus (octroi direct ou
// publication Pro possédée — Pro INCLUT Plus). UNE fonction pour tous les
// gates (back comme front via /v1/me/entitlements).
func (s *Service) HasPlus(ctx context.Context, userID string) bool {
	return subscriptions.HasPlus(ctx, s.pool, userID, time.Now())
}

func (s *Service) Profile(ctx context.Context, userID string) (*ReaderProfile, error) {
	// Trace de connexion/usage : GET /v1/me est appelé au chargement du compte
	// et sert de signal d'activité à la politique des abonnés inactifs. Écriture
	// bornée (au plus une fois toutes les 5 minutes) et best-effort : une
	// panne de cette trace ne doit jamais empêcher la lecture du profil.
	if _, err := s.pool.Exec(ctx, `UPDATE "User" SET "lastSeenAt" = now()
		WHERE id = $1
		  AND ("lastSeenAt" IS NULL OR "lastSeenAt" < now() - interval '5 minutes')`, toUUID(userID)); err != nil {
		log.Printf("[users] lastSeenAt: %v", err)
	}
	var p ReaderProfile
	var createdAt pgtype.Timestamp
	err := s.pool.QueryRow(ctx, `
		SELECT u.id::text, u.email, u.name, u.username, u."logoUrl", u."onboardingText", u.pronouns,
		       u.role, u."walletBalanceCents", u."hasCompletedOnboarding", u."isCertified",
		       u."advancedSettingsMode", COALESCE(u."readingLanguages", ARRAY[]::TEXT[]), u."createdAt",
		       (SELECT COUNT(*)::int FROM "Follows" f WHERE f."readerId" = u.id)  AS follows_count,
		       (SELECT COUNT(*)::int FROM "MutedWord" m WHERE m."userId" = u.id)  AS muted_count
		FROM "User" u
		WHERE u.id = $1`, toUUID(userID)).
		Scan(&p.ID, &p.Email, &p.Name, &p.Username, &p.LogoURL, &p.OnboardingText, &p.Pronouns,
			&p.Role, &p.WalletBalanceCents, &p.HasCompletedOnboarding, &p.IsCertified,
			&p.AdvancedSettingsMode, &p.ReadingLanguages, &createdAt,
			&p.FollowsCount, &p.MutedWordsCount)
	if err != nil {
		return nil, err
	}
	if p.ReadingLanguages == nil {
		p.ReadingLanguages = []string{}
	}
	p.CreatedAt = createdAt.Time.Format(time.RFC3339)
	return &p, nil
}

// ProfilePatchParams contient les champs optionnels à mettre à jour sur User (nil = inchangé).
type ProfilePatchParams struct {
	Name             *string
	Username         *string
	OnboardingText   *string
	LogoURL          *string
	Pronouns         *string
	ReadingLanguages *[]string
}

// UpdateProfilePatch applique une mise à jour partielle sur le profil User
// (champs absents = inchangés). La publication personnelle n'est
// volontairement PAS réécrite ici : son nom et son logo se règlent depuis
// /v1/settings/profile, et un PATCH de profil ne doit pas écraser un nom
// d'affichage choisi côté publication (régression du 19/09).
func (s *Service) UpdateProfilePatch(ctx context.Context, userID string, patch ProfilePatchParams) (*ReaderProfile, error) {
	sets := make([]string, 0, 6)
	args := make([]any, 0, 7)

	if patch.Username != nil {
		un := identifier.NormalizeUsername(*patch.Username)
		// Un handle vide signifie « inchangé » (contrat des clients : les
		// champs vides sont ignorés), PAS « effacer » : il écrivait NULL et
		// le profil public perdait son @handle au premier enregistrement.
		if un == "" {
			return s.Profile(ctx, userID)
		}
		if len(un) < 3 || len(un) > 24 || !usernamePattern.MatchString(un) {
			return nil, invalid("Le nom d'utilisateur doit contenir 3 à 24 caractères : lettres minuscules, chiffres, _ ou ., sans séparateurs consécutifs.")
		}
		reserved, err := isReservedIdentifier(ctx, s.pool, "username", un)
		if err != nil {
			return nil, err
		}
		if reserved {
			return nil, invalid("Ce nom d'utilisateur est réservé.")
		}
		var exists bool
		if err := s.pool.QueryRow(ctx,
			`SELECT EXISTS(SELECT 1 FROM "User" WHERE lower(username) = lower($1) AND id <> $2)`,
			un, toUUID(userID)).Scan(&exists); err != nil {
			return nil, err
		}
		if exists {
			return nil, invalid("Ce nom d'utilisateur est déjà utilisé.")
		}
		var mediaExists bool
		if err := s.pool.QueryRow(ctx,
			`SELECT EXISTS(SELECT 1 FROM "Publisher" WHERE lower(slug) = lower($1) AND type <> 'PERSONAL')`,
			un).Scan(&mediaExists); err != nil {
			return nil, err
		}
		if mediaExists {
			return nil, invalid("Ce nom d'utilisateur est déjà utilisé.")
		}
		args = append(args, optText(un))
		sets = append(sets, fmt.Sprintf("username = $%d", len(args)))
	}

	if patch.Name != nil {
		name, err := antispam.SanitizeAndValidateText(*patch.Name, 0, 120, antispam.TextOptions{
			AllowNewlines: false,
			CheckXSS:      true,
		})
		if err != nil {
			return nil, err
		}
		args = append(args, optText(name))
		sets = append(sets, fmt.Sprintf("name = $%d", len(args)))
	}

	if patch.OnboardingText != nil {
		txt, err := antispam.SanitizeAndValidateText(*patch.OnboardingText, 0, 1000, antispam.TextOptions{
			AllowNewlines: true,
			CheckXSS:      true,
		})
		if err != nil {
			return nil, err
		}
		args = append(args, optText(txt))
		sets = append(sets, fmt.Sprintf(`"onboardingText" = $%d`, len(args)))
	}

	if patch.LogoURL != nil {
		logo := strings.TrimSpace(*patch.LogoURL)
		if len([]rune(logo)) > 2000 {
			return nil, invalid("L'URL du logo dépasse 2000 caractères.")
		}
		if err := antispam.ValidateSafeURL(logo); err != nil {
			return nil, err
		}
		args = append(args, optText(logo))
		sets = append(sets, fmt.Sprintf(`"logoUrl" = $%d`, len(args)))
	}

	if patch.Pronouns != nil {
		pro, err := antispam.SanitizeAndValidateText(*patch.Pronouns, 0, 50, antispam.TextOptions{
			AllowNewlines: false,
			CheckXSS:      true,
		})
		if err != nil {
			return nil, err
		}
		args = append(args, optText(pro))
		sets = append(sets, fmt.Sprintf("pronouns = $%d", len(args)))
	}

	if patch.ReadingLanguages != nil {
		langs, err := normalizeReadingLanguages(*patch.ReadingLanguages)
		if err != nil {
			return nil, err
		}
		args = append(args, langs)
		sets = append(sets, fmt.Sprintf(`"readingLanguages" = $%d`, len(args)))
	}

	if len(sets) == 0 {
		return s.Profile(ctx, userID)
	}

	sets = append(sets, `"updatedAt" = now()`)
	args = append(args, toUUID(userID))
	query := fmt.Sprintf(`UPDATE "User" SET %s WHERE id = $%d`, strings.Join(sets, ", "), len(args))

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, query, args...); err != nil {
		if isUniqueViolation(err) {
			return nil, invalid("Ce nom d'utilisateur est déjà utilisé.")
		}
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	return s.Profile(ctx, userID)
}

// UpdateProfile met à jour le profil lecteur (compatibilité).
func (s *Service) UpdateProfile(ctx context.Context, userID, name, username, onboardingText, logoURL, pronouns string) (*ReaderProfile, error) {
	return s.UpdateProfilePatch(ctx, userID, ProfilePatchParams{
		Name:           &name,
		Username:       &username,
		OnboardingText: &onboardingText,
		LogoURL:        &logoURL,
		Pronouns:       &pronouns,
	})
}

// isReservedIdentifier reads the admin-managed denylist from SystemConfig.
// Values are newline- or comma-separated and compared case-insensitively.
// A missing key falls back to the platform's minimal route denylist.
func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func isReservedIdentifier(ctx context.Context, pool pooler, kind, value string) (bool, error) {
	var raw string
	err := pool.QueryRow(ctx, `SELECT value FROM "SystemConfig" WHERE key = $1`, "RESERVED_"+strings.ToUpper(kind)+"S").Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		raw = "admin,api,app,auth,billing,blog,cdn,dashboard,dev,developer,developers,docs,download,email,feed,files,help,home,login,mail,main,media,metrics,onboarding,payments,portal,qoe,root,search,settings,staging,start,static,status,store,studio,support,system,uploads,web,www"
	} else if err != nil {
		return false, err
	}
	for _, item := range strings.FieldsFunc(strings.ToLower(raw), func(r rune) bool { return r == ',' || r == '\n' || r == '\r' || r == ' ' }) {
		if item == strings.ToLower(value) {
			return true, nil
		}
	}
	return false, nil
}

// ── Billing lecteur (GET /v1/me/billing) ─────────────────────────────────

// BillingTransaction est une transaction de portefeuille (parité walletTransactions Prisma).
type BillingTransaction struct {
	ID          string `json:"id"`
	Type        string `json:"type"`
	AmountCents int32  `json:"amountCents"`
	CreatedAt   string `json:"createdAt"`
}

// BillingPublication est la publication d'un abonnement (parité publication {select} Prisma).
type BillingPublisher struct {
	Name    *string `json:"name"`
	LogoURL *string `json:"logoUrl"`
	Slug    string  `json:"slug"`
}

// BillingSubscription est un abonnement premium actif du lecteur.
type BillingSubscription struct {
	ID        string            `json:"id"`
	Publisher *BillingPublisher `json:"publisher"`
}

// BillingData est la réponse de GET /v1/me/billing : portefeuille +
// transactions récentes + abonnements premium actifs (parité
// prisma.user.findUnique(include walletTransactions) + subscriber.findMany).
type BillingData struct {
	WalletBalanceCents int32                 `json:"walletBalanceCents"`
	WalletTransactions []BillingTransaction  `json:"walletTransactions"`
	Subscriptions      []BillingSubscription `json:"subscriptions"`
}

// Billing retourne le portefeuille + historique + abonnements premium actifs.
func (s *Service) Billing(ctx context.Context, userID string) (*BillingData, error) {
	var email string
	var balance int32
	err := s.pool.QueryRow(ctx,
		`SELECT email, "walletBalanceCents" FROM "User" WHERE id = $1`, toUUID(userID)).
		Scan(&email, &balance)
	if err != nil {
		return nil, err
	}

	data := &BillingData{
		WalletBalanceCents: balance,
		WalletTransactions: []BillingTransaction{},
		Subscriptions:      []BillingSubscription{},
	}

	// Transactions récentes (take 10, createdAt DESC — parité Prisma).
	rows, err := s.pool.Query(ctx,
		`SELECT id, type, "amountCents", "createdAt"
		 FROM "WalletTransaction" WHERE "userId" = $1
		 ORDER BY "createdAt" DESC, id DESC LIMIT 10`, toUUID(userID))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var t BillingTransaction
		var createdAt pgtype.Timestamp
		if err := rows.Scan(&t.ID, &t.Type, &t.AmountCents, &createdAt); err != nil {
			return nil, err
		}
		t.CreatedAt = createdAt.Time.Format(time.RFC3339)
		data.WalletTransactions = append(data.WalletTransactions, t)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// Abonnements premium actifs du lecteur (par email — parité Prisma).
	subRows, err := s.pool.Query(ctx, `
		SELECT s.id, p.name, p."logoUrl", p.slug
		FROM "Subscriber" s
		JOIN "Publisher" p ON p.id = s."publisherId"
		WHERE s.email = $1 AND s."isPremium" = true AND s."isActive" = true
		ORDER BY s."createdAt" DESC, s.id DESC`, email)
	if err != nil {
		return nil, err
	}
	defer subRows.Close()
	for subRows.Next() {
		var s BillingSubscription
		var name, logo pgtype.Text
		var slug string
		if err := subRows.Scan(&s.ID, &name, &logo, &slug); err != nil {
			return nil, err
		}
		s.Publisher = &BillingPublisher{Name: textPtr(name), LogoURL: textPtr(logo), Slug: slug}
		data.Subscriptions = append(data.Subscriptions, s)
	}
	if err := subRows.Err(); err != nil {
		return nil, err
	}

	return data, nil
}

// optText convertit une chaîne en pgtype.Text ; vide → NULL.
func optText(s string) pgtype.Text {
	if s == "" {
		return pgtype.Text{Valid: false}
	}
	return pgtype.Text{String: s, Valid: true}
}

// ── Onboarding lecteur (POST /v1/me/onboarding-complete) ─────────────────

// OnboardingCompleteInput porte les choix d'onboarding du lecteur (parité
// completeOnboardingInDb — packages/db/src/onboarding.ts).
type OnboardingCompleteInput struct {
	Interests        []string `json:"interests"`
	Subtopics        []string `json:"subtopics"`
	OnboardingText   string   `json:"onboardingText"`
	MutedWords       []string `json:"mutedWords"`
	CreatorsToFollow []string `json:"creatorsToFollow"`
	Gender           string   `json:"gender"`
	AgeRange         string   `json:"ageRange"`
	Pronouns         string   `json:"pronouns"`
	// ReadingLanguages est optionnel : vide = ne remplace pas une valeur déjà
	// enregistrée depuis les réglages (onboarding repris ou relancé).
	ReadingLanguages []string `json:"readingLanguages"`
}

var validGenders = map[string]bool{
	"FEMALE": true, "MALE": true, "NON_BINARY": true, "OTHER": true, "PREFER_NOT_TO_SAY": true,
}
var validAgeRanges = map[string]bool{
	"UNDER_18": true, "AGE_18_24": true, "AGE_25_34": true, "AGE_35_44": true,
	"AGE_45_54": true, "AGE_55_64": true, "AGE_65_PLUS": true, "PREFER_NOT_TO_SAY": true,
}

// Bornes d'entrée de l'onboarding : sans elles, un tableau arbitraire
// (interests, créateurs à suivre) pilotait des milliers de requêtes.
const (
	maxOnboardingTopics  = 50
	maxOnboardingFollows = 50
)

// OnboardingComplete finalise l'onboarding lecteur : marque le profil,
// enregistre les mots masqués et les suivis de créateurs — miroir Go de
// completeOnboardingInDb. Tout est écrit dans UNE transaction : un échec
// laisse le compte intact (sinon l'onboarding était marqué terminé alors que
// les mots masqués n'existaient pas) ; l'embedding, best-effort, vient après.
func (s *Service) OnboardingComplete(ctx context.Context, userID string, in OnboardingCompleteInput) error {
	gender := in.Gender
	if !validGenders[gender] {
		gender = ""
	}
	ageRange := in.AgeRange
	if !validAgeRanges[ageRange] {
		ageRange = ""
	}
	pronouns, err := antispam.SanitizeAndValidateText(in.Pronouns, 0, 50, antispam.TextOptions{
		AllowNewlines: false,
		CheckXSS:      true,
	})
	if err != nil {
		return err
	}
	onboardingText, err := antispam.SanitizeAndValidateText(in.OnboardingText, 0, 1000, antispam.TextOptions{
		AllowNewlines: true,
		CheckXSS:      true,
	})
	if err != nil {
		return err
	}
	if len(in.Interests) > maxOnboardingTopics || len(in.Subtopics) > maxOnboardingTopics {
		return invalid("Maximum 50 centres d'intérêt autorisés.")
	}
	if len(in.CreatorsToFollow) > maxOnboardingFollows {
		return invalid("Maximum 50 créateurs à suivre à l'onboarding.")
	}
	if len(in.MutedWords) > maxMutedWords {
		return invalid(errTooManyMutedWords.Error())
	}
	readingLanguages, err := normalizeReadingLanguages(in.ReadingLanguages)
	if err != nil {
		return err
	}
	cleanMuted := make([]string, 0, len(in.MutedWords))
	for _, word := range in.MutedWords {
		if strings.TrimSpace(word) == "" {
			continue
		}
		w, err := antispam.SanitizeAndValidateText(word, 1, 100, antispam.TextOptions{
			AllowNewlines: false,
			CheckXSS:      true,
		})
		if err != nil {
			return err
		}
		cleanMuted = append(cleanMuted, strings.ToLower(w))
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	// 1. Marque l'onboarding terminé + démographie.
	if _, err := tx.Exec(ctx, `
		UPDATE "User"
		SET "hasCompletedOnboarding" = true,
		    gender = COALESCE(NULLIF($1, '')::"Gender", gender),
		    "ageRange" = COALESCE(NULLIF($2, '')::"AgeRange", "ageRange"),
		    pronouns = COALESCE(NULLIF($3, ''), pronouns),
		    "readingLanguages" = CASE
		      WHEN cardinality($5::text[]) > 0 THEN $5
		      ELSE "readingLanguages"
		    END,
		    "demographicsUpdatedAt" = now(),
		    "updatedAt" = now()
		WHERE id = $4`, gender, ageRange, pronouns, toUUID(userID), readingLanguages); err != nil {
		return err
	}

	// 2. Mots masqués (skip duplicates — parité createMany skipDuplicates).
	for _, w := range cleanMuted {
		if _, err := tx.Exec(ctx, `
			INSERT INTO "MutedWord" (id, word, "userId", "createdAt")
			VALUES (gen_random_uuid()::text, $1, $2, now())
			ON CONFLICT ("userId", "word") DO NOTHING`, w, toUUID(userID)); err != nil {
			return err
		}
	}

	// 3. Suivis des créateurs choisis (skip duplicates).
	for _, target := range in.CreatorsToFollow {
		if target == "" {
			continue
		}
		var pubID string
		err := tx.QueryRow(ctx, `
			SELECT COALESCE(
				(SELECT id FROM "Publisher" WHERE id = $1 LIMIT 1),
				(SELECT "publisherId" FROM "User" WHERE id::text = $1 AND "publisherId" IS NOT NULL LIMIT 1)
			)`, target).Scan(&pubID)
		if errors.Is(err, pgx.ErrNoRows) {
			// Cible inconnue : ignorée (id fourni par le client, jamais une panne).
			continue
		}
		if err != nil {
			return err
		}
		if pubID == "" {
			continue
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO "Follows" (id, "readerId", "publisherId", "createdAt")
			VALUES (gen_random_uuid()::text, $1, $2, now())
			ON CONFLICT ("readerId", "publisherId") DO NOTHING`, toUUID(userID), pubID); err != nil {
			return err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return err
	}

	// 4. Embedding sémantique (best-effort : service d'inférence OU fallback
	// déterministe — même comportement que le TS).
	allTopics := append(append([]string{}, in.Interests...), in.Subtopics...)
	if err := s.saveUserEmbedding(ctx, userID, onboardingText, allTopics); err != nil {
		log.Printf("[users] onboarding embedding: %v", err)
	}

	s.trustSvc.InvalidateUser(ctx, userID)
	return nil
}

// saveUserEmbedding calcule l'embedding du profil (prompt parité TS) et
// l'écrit en base. Best-effort : service d'inférence puis fallback
// déterministe 512 dims — ne bloque jamais l'onboarding.
func (s *Service) saveUserEmbedding(ctx context.Context, userID, onboardingText string, topics []string) error {
	intention := onboardingText
	if intention == "" {
		intention = "Lecture attentive et pensée critique"
	}
	prompt := "Intérêts: " + strings.Join(topics, ", ") + " | Intention: " + intention

	vec, err := fetchEmbedding(ctx, prompt)
	if err != nil {
		vec = fallbackMockEmbedding(prompt, topics)
	}
	dims := embeddingDims()
	if len(vec) > dims {
		vec = vec[:dims]
	}
	if len(vec) == 0 {
		return nil
	}

	_, err = s.pool.Exec(ctx,
		`UPDATE "User" SET embedding = $1::vector WHERE id = $2`,
		vectorLiteral(vec), toUUID(userID))
	return err
}

// embeddingDims retourne la dimension cible (MRL) : EMBEDDING_DIMS, défaut 512.
func embeddingDims() int {
	d, _ := strconv.Atoi(os.Getenv("EMBEDDING_DIMS"))
	if d < 64 || d > 4096 {
		d = 512
	}
	return d
}

// fetchEmbedding appelle le service d'inférence (API OpenAI-compatible,
// jina-embeddings-v3 MRL 512) — parité httpEmbedClient du module search.
func fetchEmbedding(ctx context.Context, text string) ([]float32, error) {
	base := os.Getenv("EMBEDDING_URL")
	if base == "" {
		base = "http://localhost:8081"
	}
	model := os.Getenv("EMBEDDING_MODEL")
	if model == "" {
		model = "jina-embeddings-v3"
	}
	payload, _ := json.Marshal(map[string]any{"model": model, "input": text})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost,
		strings.TrimSuffix(base, "/")+"/v1/embeddings", bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("embedding service status %d", resp.StatusCode)
	}
	var out struct {
		Data []struct {
			Embedding []float32 `json:"embedding"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, err
	}
	if len(out.Data) == 0 || len(out.Data[0].Embedding) == 0 {
		return nil, fmt.Errorf("embedding response vide")
	}
	return out.Data[0].Embedding, nil
}

// fallbackMockEmbedding reproduit generateFallbackMockEmbedding (TS) : un
// vecteur déterministe 512 dims dérivé du texte + intérêts triés.
func fallbackMockEmbedding(text string, interests []string) []float32 {
	sorted := append([]string{}, interests...)
	sort.Strings(sorted)
	seed := text + "|" + strings.Join(sorted, ",")
	var hash uint32
	for i := 0; i < len(seed); i++ {
		hash = hash*31 + uint32(seed[i])
	}
	dims := embeddingDims()
	vec := make([]float32, dims)
	for i := 0; i < dims; i++ {
		x := math.Sin(float64(hash)+float64(i)) * 10000
		v := (x-math.Floor(x))*2 - 1
		vec[i] = float32(v)
	}
	return vec
}

// vectorLiteral formate un vecteur en littéral pgvector '[1,2,3]'.
func vectorLiteral(v []float32) string {
	parts := make([]string, len(v))
	for i, f := range v {
		parts[i] = strconv.FormatFloat(float64(f), 'g', -1, 32)
	}
	return "[" + strings.Join(parts, ",") + "]"
}

// ── Export de données (GET /v1/me/data-export) ───────────────────────────

// DataExport construit l'export complet du compte lecteur (GDPR) — miroir
// exportAccountDataAction (settings/actions.ts). Toutes les lectures sont
// propagées : un export partiel ne doit JAMAIS être servi comme complet.
func (s *Service) DataExport(ctx context.Context, userID string) (map[string]any, error) {
	var user struct {
		ID             string
		Email          string
		Name           pgtype.Text
		Username       pgtype.Text
		OnboardingText pgtype.Text
		PhoneNumber    pgtype.Text
		Gender         pgtype.Text
		AgeRange       pgtype.Text
		CountryCode    pgtype.Text
		LanguageCode   pgtype.Text
		WalletBalance  int32
		CreatedAt      pgtype.Timestamp
	}
	err := s.pool.QueryRow(ctx,
		`SELECT id::text, email, name, username, "onboardingText", "phoneNumber",
		        gender, "ageRange", "countryCode", "languageCode",
		        "walletBalanceCents", "createdAt"
		 FROM "User" WHERE id = $1`, toUUID(userID)).
		Scan(&user.ID, &user.Email, &user.Name, &user.Username, &user.OnboardingText,
			&user.PhoneNumber, &user.Gender, &user.AgeRange, &user.CountryCode,
			&user.LanguageCode, &user.WalletBalance, &user.CreatedAt)
	if err != nil {
		return nil, err
	}

	out := map[string]any{
		"exportedAt": time.Now().UTC().Format(time.RFC3339),
		"account": map[string]any{
			"id":                 user.ID,
			"email":              user.Email,
			"name":               textPtr(user.Name),
			"username":           textPtr(user.Username),
			"onboardingText":     textPtr(user.OnboardingText),
			"phoneNumber":        textPtr(user.PhoneNumber),
			"gender":             textPtr(user.Gender),
			"ageRange":           textPtr(user.AgeRange),
			"countryCode":        textPtr(user.CountryCode),
			"languageCode":       textPtr(user.LanguageCode),
			"walletBalanceCents": user.WalletBalance,
			"createdAt":          user.CreatedAt.Time.Format(time.RFC3339),
		},
	}

	sections := []struct {
		key   string
		query string
		args  []any
		many  bool
	}{
		{"settings", `SELECT * FROM "UserSettings" WHERE "userId" = $1`, []any{toUUID(userID)}, false},
		{"notificationPreferences", `SELECT * FROM "NotificationPreference" WHERE "userId" = $1`, []any{toUUID(userID)}, false},
		{"featureInterests", `SELECT "featureKey", "status", "source", "consentVersion", "consentAt",
		       "unsubscribedAt", "lastNotifiedAt", "createdAt"
		FROM "FeatureInterest" WHERE "userId" = $1::uuid ORDER BY "createdAt" ASC, "featureKey" ASC`, []any{userID}, true},
		{"thoughts", `SELECT * FROM "Post" WHERE "authorId" = $1 ORDER BY "createdAt" ASC, id ASC`, []any{toUUID(userID)}, true},
		{"articles", `SELECT id, title, slug, content, published, "createdAt", "updatedAt" FROM "Article" WHERE "authorId" = $1 ORDER BY "createdAt" ASC, id ASC`, []any{toUUID(userID)}, true},
		{"highlights", `SELECT * FROM "Highlight" WHERE "readerId" = $1 ORDER BY "createdAt" ASC, id ASC`, []any{toUUID(userID)}, true},
		{"bookmarks", `SELECT * FROM "Bookmark" WHERE "readerId" = $1 ORDER BY "createdAt" ASC, "articleId" ASC`, []any{toUUID(userID)}, true},
		{"follows", `SELECT "publisherId", "createdAt" FROM "Follows" WHERE "readerId" = $1 ORDER BY "createdAt" ASC, "publisherId" ASC`, []any{toUUID(userID)}, true},
		{"securityEvents", `SELECT "eventType", "ipSubnet", "userAgent", metadata, "createdAt"
		FROM "SecurityEvent" WHERE "userId" = $1 ORDER BY "createdAt" ASC, id ASC`, []any{toUUID(userID)}, true},
	}
	for _, section := range sections {
		if section.many {
			rows, err := s.exportRows(ctx, section.query, section.args...)
			if err != nil {
				return nil, fmt.Errorf("export %s: %w", section.key, err)
			}
			out[section.key] = rows
			continue
		}
		row, err := s.exportRow(ctx, section.query, section.args...)
		if err != nil {
			return nil, fmt.Errorf("export %s: %w", section.key, err)
		}
		out[section.key] = row
	}

	return out, nil
}

// exportRow renvoie la première ligne d'une requête en map (nil si absente).
func (s *Service) exportRow(ctx context.Context, query string, args ...any) (map[string]any, error) {
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	if !rows.Next() {
		if err := rows.Err(); err != nil {
			return nil, err
		}
		return nil, nil
	}
	m := rowToMap(rows)
	if m == nil {
		return nil, errors.New("ligne d'export illisible")
	}
	return m, nil
}

// exportRows renvoie toutes les lignes d'une requête en []map.
func (s *Service) exportRows(ctx context.Context, query string, args ...any) ([]map[string]any, error) {
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		m := rowToMap(rows)
		if m == nil {
			return nil, errors.New("ligne d'export illisible")
		}
		out = append(out, m)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

// rowToMap convertit la ligne courante en map[string]any JSON-friendly
// (times → RFC3339, bytes → hex, null → nil).
func rowToMap(rows pgx.Rows) map[string]any {
	cols := rows.FieldDescriptions()
	vals := make([]any, len(cols))
	ptrs := make([]any, len(cols))
	for i := range cols {
		ptrs[i] = &vals[i]
	}
	if err := rows.Scan(ptrs...); err != nil {
		return nil
	}
	m := make(map[string]any, len(cols))
	for i, c := range cols {
		m[string(c.Name)] = jsonFriendly(vals[i])
	}
	return m
}

// jsonFriendly normalise les valeurs pgx vers du JSON propre.
func jsonFriendly(v any) any {
	switch t := v.(type) {
	case time.Time:
		return t.Format(time.RFC3339)
	case []byte:
		return string(t)
	case pgtype.UUID:
		return uuidString(t)
	case *string:
		if t == nil {
			return nil
		}
		return *t
	default:
		return v
	}
}

// uuidString formate un pgtype.UUID en chaîne canonique.
func uuidString(u pgtype.UUID) string {
	if !u.Valid {
		return ""
	}
	return fmt.Sprintf("%x-%x-%x-%x-%x", u.Bytes[0:4], u.Bytes[4:6], u.Bytes[6:8], u.Bytes[8:10], u.Bytes[10:16])
}
