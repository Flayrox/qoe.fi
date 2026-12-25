package users

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/qoefi/api/internal/antispam"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/response"
)

type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

// Register — routes authentifiées (profil lecteur). À monter dans le groupe
// protégé de main.go. Les routes /v1/me* n'entrent pas en conflit avec le
// module creator (qui expose /v1/users/me et /v1/users/{username}).
func (h *Handler) Register(r chi.Router) {
	r.Get("/v1/me", h.me)
	r.Get("/v1/me/entitlements", h.entitlements)
	r.Get("/v1/me/reading-languages", h.readingLanguages)
	r.Get("/v1/me/identity", h.identity)
	r.Get("/v1/me/mfa", h.mfa)
	r.Post("/v1/me/mfa/totp/enroll", h.mfaEnroll)
	r.Post("/v1/me/mfa/totp/verify", h.mfaVerify)
	r.Delete("/v1/me/mfa/totp/{factorId}", h.mfaUnenroll)
	r.Post("/v1/me/email-change", h.changeEmail)
	// Migration de la réception des newsletters vers l'adresse vérifiée du
	// compte (fiche 01 §4). À appeler après le clic sur le lien de
	// confirmation GoTrue : le backend revérifie côté fournisseur avant de
	// déplacer le moindre envoi.
	r.Post("/v1/me/email-migrate-subscriptions", h.migrateSubscriptions)
	r.Post("/v1/me/password-change", h.changePassword)
	r.Get("/v1/me/sessions", h.sessions)
	r.Delete("/v1/me/sessions/{id}", h.revokeSession)
	r.Post("/v1/me/sessions/revoke-others", h.revokeOtherSessions)
	r.Post("/v1/me/sessions/revoke-all", h.revokeAllSessions)
	r.Get("/v1/me/security-events", h.securityEvents)
	r.Post("/v1/me/security-login-check", h.securityLoginCheck)
	r.Patch("/v1/me/profile", h.updateProfile)
	r.Get("/v1/me/media/{mediaId}", h.mediaPublisher)
	r.Get("/v1/me/billing", h.billing)
	r.Post("/v1/me/onboarding-complete", h.onboardingComplete)
	r.Get("/v1/me/data-export", h.dataExport)
	r.Get("/v1/me/publisher", h.myPublisher)
	r.Get("/v1/me/muted-words", h.listMutedWords)
	r.Post("/v1/me/muted-words", h.toggleMuteWord)
	r.Get("/v1/me/blocked-users", h.blockedUsers)
	r.Get("/v1/me/muted-users", h.mutedUsers)
	r.Post("/v1/me/blocked-users/{id}/toggle", h.toggleBlockedUser)
	r.Post("/v1/me/muted-users/{id}/toggle", h.toggleMutedUser)
	r.Post("/v1/me/wallet/unlock", h.walletUnlock)
	r.Post("/v1/me/sync", h.syncUser)
}

// RegisterPublic — GET /v1/users/search (autocomplétion mentions @, auth
// optionnelle). À monter DIRECTEMENT sur le routeur racine : monté via un
// groupe protégé (sous-mux), le wildcard public du module creator
// (/v1/users/{username}) le masquerait (priorité basse des sous-mux chi).
func (h *Handler) RegisterPublic(r chi.Router) {
	r.Get("/v1/users/search", h.search)
	r.Get("/v1/auth/registration-status", h.registrationStatus)
}

// GET /v1/auth/registration-status — état des inscriptions pour le front
// (page login : bannière "fermé" + pré-contrôle avant signUp, pour ne pas
// créer de compte Auth orphelin). Query optionnelle : ?email= (normalisé).
// Public et sans auth : ne révèle que l'appartenance à l'allowlist.
func (h *Handler) registrationStatus(w http.ResponseWriter, r *http.Request) {
	open, allowed, err := h.svc.RegistrationStatus(r.Context(), r.URL.Query().Get("email"))
	if err != nil {
		response.Internal(w)
		return
	}
	response.OK(w, map[string]any{"open": open, "allowed": allowed})
}

// GET /v1/me — profil lecteur complet (remplace getRequestDbUser Prisma).
func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	profile, err := h.svc.Profile(r.Context(), userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.NotFound(w, "Utilisateur introuvable")
			return
		}
		response.Internal(w)
		return
	}
	response.OK(w, profile)
}

// GET /v1/me/reading-languages — préférences de langue résolues par le paquet
// language : déclarées, détectées et effectives. Utilisé par les réglages pour
// rendre visibles les langues inférées sans dupliquer la règle côté front.
func (h *Handler) readingLanguages(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	prefs, err := h.svc.ReadingLanguages(r.Context(), userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.NotFound(w, "Utilisateur introuvable")
			return
		}
		response.Internal(w)
		return
	}
	response.OK(w, prefs)
}

// GET /v1/me/entitlements — droits du compte pour les gates front (TTS,
// thèmes, quotas) : { plus }. Lecture seule, jamais null. Le front met en
// cache court (le statut change rarement — octroi/révocation staff).
func (h *Handler) entitlements(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	response.OK(w, map[string]any{"plus": h.svc.HasPlus(r.Context(), userID)})
}

type profilePatch struct {
	Name             *string   `json:"name"`
	Username         *string   `json:"username"`
	OnboardingText   *string   `json:"onboardingText"`
	LogoURL          *string   `json:"logoUrl"`
	Pronouns         *string   `json:"pronouns"`
	ReadingLanguages *[]string `json:"readingLanguages,omitempty"`
}

// PATCH /v1/me/profile — mise à jour du profil lecteur (profil réglages).
//
// ⚠️ Ce endpoint écrit UNIQUEMENT la table "User" (identité du compte). Le bug
// du 19/09 : le modal d'édition, ouvert depuis le profil public d'un MÉDIA,
// passait par l'action générique qui appelait aussi PATCH /v1/settings/profile
// sur la publication active — les valeurs du média ont donc écrasé le profil
// personnel, et l'username (champ absent du corps → "") a été effacé.
// Le rôle des medias est couvert par PATCH /v1/media/{id}/settings (RBAC
// media:manage_settings) ; pour éditer le profil personnel il faut appeler ce
// PATCH avec un username explicite.
func (h *Handler) updateProfile(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	bodyBytes, err := io.ReadAll(r.Body)
	if err != nil {
		response.BadRequest(w, "Corps invalide")
		return
	}
	var raw map[string]any
	if err := json.Unmarshal(bodyBytes, &raw); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	var patch profilePatch
	if err := json.Unmarshal(bodyBytes, &patch); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	// Si un champ optionnel est explicitement envoyé avec `null`, on lui affecte
	// une chaîne vide pour que UpdateProfilePatch le passe à optText("") -> SQL NULL.
	emptyStr := ""
	if val, ok := raw["logoUrl"]; ok && val == nil {
		patch.LogoURL = &emptyStr
	}
	if val, ok := raw["onboardingText"]; ok && val == nil {
		patch.OnboardingText = &emptyStr
	}
	if val, ok := raw["pronouns"]; ok && val == nil {
		patch.Pronouns = &emptyStr
	}
	if val, ok := raw["readingLanguages"]; ok && val == nil {
		emptySlice := []string{}
		patch.ReadingLanguages = &emptySlice
	}

	profile, err := h.svc.UpdateProfilePatch(r.Context(), userID, ProfilePatchParams{
		Name:             patch.Name,
		Username:         patch.Username,
		OnboardingText:   patch.OnboardingText,
		LogoURL:          patch.LogoURL,
		Pronouns:         patch.Pronouns,
		ReadingLanguages: patch.ReadingLanguages,
	})
	if err != nil {
		writeServiceError(w, "update profile", err)
		return
	}
	response.OK(w, profile)
}

// writeServiceError traduit une erreur de service : entrée invalide → 400,
// introuvable → 404, le reste → 500 avec trace. Un 400 « panne DB » cachait
// les incidents et faisait croire à l'utilisateur que son action était fautive.
func writeServiceError(w http.ResponseWriter, tag string, err error) {
	var ve ValidationError
	var rej *antispam.RejectionError
	switch {
	case errors.As(err, &ve):
		response.BadRequest(w, ve.Message)
	case errors.As(err, &rej):
		response.BadRequest(w, ve.Message)
	case errors.Is(err, ErrSearchQueryTooLong):
		response.BadRequest(w, err.Error())
	case errors.Is(err, ErrSessionNotFound), errors.Is(err, ErrUserNotFound):
		response.NotFound(w, err.Error())
	case errors.Is(err, ErrCurrentPasswordRequired), errors.Is(err, ErrPasswordMismatch):
		response.BadRequest(w, err.Error())
	default:
		log.Printf("[users] %s: %v", tag, err)
		response.Internal(w)
	}
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

type sensitiveAuthInput struct {
	CurrentPassword string `json:"currentPassword"`
}

func (h *Handler) identity(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	identity, err := h.svc.Identity(r.Context(), userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.NotFound(w, "Utilisateur introuvable")
			return
		}
		response.Internal(w)
		return
	}
	response.OK(w, identity)
}

func (h *Handler) mfa(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	data, err := h.svc.MFA(r.Context(), userID, r.Header.Get("Authorization"))
	if err != nil {
		response.Internal(w)
		return
	}
	response.OK(w, data)
}
func (h *Handler) mfaEnroll(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	authorization := r.Header.Get("Authorization")
	// Le corps est facultatif : les clients existants envoient `{}`.
	var in struct {
		FriendlyName string `json:"friendly_name"`
	}
	_ = json.NewDecoder(r.Body).Decode(&in)
	friendlyName := strings.TrimSpace(in.FriendlyName)
	if friendlyName == "" {
		// GoTrue refuse un nom déjà pris : une inscription interrompue ne doit
		// pas condamner définitivement la configuration de la MFA.
		friendlyName = h.svc.NextFactorName(r.Context(), userID, authorization)
	}
	data, err := h.svc.MFARequest(r.Context(), userID, authorization, "POST", "/auth/v1/factors", map[string]any{"factor_type": "totp", "friendly_name": friendlyName})
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.OK(w, data)
}
func (h *Handler) mfaVerify(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	var in map[string]any
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	path, _ := in["path"].(string)
	// Seuls les parcours de vérification d'un facteur sont relayés : un
	// `path` libre transmettait le jeton de l'utilisateur à n'importe quelle
	// route GoTrue (dont les routes d'administration).
	if !strings.HasPrefix(path, "/auth/v1/factors/") ||
		(!strings.HasSuffix(path, "/verify") && !strings.HasSuffix(path, "/challenge")) {
		response.BadRequest(w, "path invalide")
		return
	}
	delete(in, "path")
	data, err := h.svc.MFARequest(r.Context(), userID, r.Header.Get("Authorization"), "POST", path, in)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	if strings.HasSuffix(path, "/verify") {
		h.svc.RecordSecurityEvent(r.Context(), userID, "", "mfa_enrolled", "", "", nil, true)
	}
	response.OK(w, data)
}
func (h *Handler) mfaUnenroll(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	path := "/auth/v1/factors/" + chi.URLParam(r, "factorId")
	if err := h.svc.MFADelete(r.Context(), userID, r.Header.Get("Authorization"), path); err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.OK(w, map[string]bool{"success": true})
}

func (h *Handler) sessions(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	token := r.Header.Get("Authorization")
	token = strings.TrimPrefix(token, "Bearer ")
	data, err := h.svc.Sessions(r.Context(), userID, token)
	if err != nil {
		response.Internal(w)
		return
	}
	response.OK(w, map[string]any{"sessions": data})
}
func (h *Handler) revokeSession(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	if err := h.svc.RevokeSession(r.Context(), userID, chi.URLParam(r, "id")); err != nil {
		writeServiceError(w, "revoke session", err)
		return
	}
	response.OK(w, map[string]bool{"success": true})
}
func (h *Handler) revokeAllSessions(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	if err := h.svc.RevokeAllSessions(r.Context(), userID); err != nil {
		response.Internal(w)
		return
	}
	response.OK(w, map[string]bool{"success": true})
}
func (h *Handler) revokeOtherSessions(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	if err := h.svc.RevokeOtherSessions(r.Context(), userID, token); err != nil {
		response.BadRequest(w, err.Error())
		return
	}
	response.OK(w, map[string]bool{"success": true})
}

func (h *Handler) changeEmail(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	var in struct {
		sensitiveAuthInput
		NewEmail string `json:"newEmail"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	if err := h.svc.ChangeEmail(r.Context(), userID, in.CurrentPassword, in.NewEmail); err != nil {
		writeServiceError(w, "change email", err)
		return
	}
	response.OK(w, map[string]bool{"success": true, "verificationRequired": true})
}

// migrateSubscriptions déplace la réception des newsletters vers l'adresse
// actuelle du compte, après vérification de celle-ci (fiche 01 §4).
func (h *Handler) migrateSubscriptions(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	migrated, err := h.svc.MigrateSubscriptionsToVerifiedEmail(r.Context(), userID)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.OK(w, map[string]any{"success": true, "migrated": migrated})
}

func (h *Handler) changePassword(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	var in struct {
		sensitiveAuthInput
		NewPassword string `json:"newPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	if err := h.svc.ChangePassword(r.Context(), userID, in.CurrentPassword, in.NewPassword); err != nil {
		writeServiceError(w, "change password", err)
		return
	}
	response.OK(w, map[string]bool{"success": true})
}

func (h *Handler) search(w http.ResponseWriter, r *http.Request) {
	viewerID, _ := middleware.UserID(r.Context())
	query := r.URL.Query().Get("q")
	if len(query) < 2 {
		response.OK(w, []Contributor{})
		return
	}
	// excludeIds: comma-separated ?excludeIds=id1,id2 ou répété ?excludeIds=id1&excludeIds=id2
	var excludeIds []string
	for _, v := range r.URL.Query()["excludeIds"] {
		if v == "" {
			continue
		}
		// support JSON array string
		var arr []string
		if err := json.Unmarshal([]byte(v), &arr); err == nil && len(arr) > 0 {
			excludeIds = append(excludeIds, arr...)
			continue
		}
		// comma-separated
		for _, part := range splitComma(v) {
			if part != "" {
				excludeIds = append(excludeIds, part)
			}
		}
	}
	for _, v := range r.URL.Query()["excludeId"] {
		if v != "" {
			excludeIds = append(excludeIds, v)
		}
	}
	limit := 8
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n <= 0 {
			response.BadRequest(w, "limit invalide")
			return
		}
		limit = n
	}
	if limit > 50 {
		limit = 50
	}
	offset := 0
	if raw := strings.TrimSpace(r.URL.Query().Get("offset")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 0 {
			response.BadRequest(w, "offset invalide")
			return
		}
		offset = n
	}
	verified := false
	switch strings.ToLower(strings.TrimSpace(r.URL.Query().Get("verified"))) {
	case "", "false", "0":
	case "true", "1":
		verified = true
	default:
		response.BadRequest(w, "verified invalide")
		return
	}
	results, err := h.svc.SearchUsers(r.Context(), query, excludeIds, viewerID, SearchUsersOptions{
		Limit:        limit,
		Offset:       offset,
		VerifiedOnly: verified,
	})
	if err != nil {
		if errors.Is(err, ErrSearchQueryTooLong) {
			response.BadRequest(w, err.Error())
			return
		}
		response.Internal(w)
		return
	}
	response.OK(w, results)
}

func splitComma(s string) []string {
	var out []string
	start := 0
	for i := 0; i <= len(s); i++ {
		if i == len(s) || s[i] == ',' {
			out = append(out, s[start:i])
			start = i + 1
		}
	}
	return out
}

// GET /v1/me/billing — portefeuille + transactions + abonnements premium
// actifs du lecteur (page billing de core).
func (h *Handler) billing(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	data, err := h.svc.Billing(r.Context(), userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.NotFound(w, "Utilisateur introuvable")
			return
		}
		response.Internal(w)
		return
	}
	response.OK(w, data)
}

// POST /v1/me/onboarding-complete — finalise l'onboarding lecteur
// (profil + embedding + mots masqués + suivis) — parité completeOnboardingInDb.
func (h *Handler) onboardingComplete(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	var in struct {
		Interests        []string `json:"interests"`
		Subtopics        []string `json:"subtopics"`
		OnboardingText   string   `json:"onboardingText"`
		MutedWords       []string `json:"mutedWords"`
		CreatorsToFollow []string `json:"creatorsToFollow"`
		Gender           string   `json:"gender"`
		AgeRange         string   `json:"ageRange"`
		Pronouns         string   `json:"pronouns"`
		ReadingLanguages []string `json:"readingLanguages"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	if err := h.svc.OnboardingComplete(r.Context(), userID, OnboardingCompleteInput{
		Interests: in.Interests, Subtopics: in.Subtopics, OnboardingText: in.OnboardingText,
		MutedWords: in.MutedWords, CreatorsToFollow: in.CreatorsToFollow,
		Gender: in.Gender, AgeRange: in.AgeRange, Pronouns: in.Pronouns,
		ReadingLanguages: in.ReadingLanguages,
	}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.NotFound(w, "Utilisateur introuvable")
			return
		}
		writeServiceError(w, "onboarding", err)
		return
	}
	response.OK(w, map[string]bool{"success": true})
}

// GET /v1/me/data-export — export complet du compte (GDPR), JSON brut.
func (h *Handler) dataExport(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	data, err := h.svc.DataExport(r.Context(), userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.NotFound(w, "Utilisateur introuvable")
			return
		}
		response.Internal(w)
		return
	}
	response.OK(w, data)
}

// GET /v1/me/media/{mediaId} — publication d'un média pour lequel l'utilisateur
// est membre actif (résolution du workspace MEDIA du dashboard créateur).
func (h *Handler) mediaPublisher(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	mediaID := chi.URLParam(r, "mediaId")
	pubID, err := h.svc.MediaPublisherForUser(r.Context(), userID, mediaID)
	if err != nil {
		response.Internal(w)
		return
	}
	response.OK(w, map[string]string{"publisherId": pubID})
}

// GET /v1/me/publication — publication personnelle (créée si absente).
// Remplace publications.getOrCreatePersonalPublisher (web).
func (h *Handler) myPublisher(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	pubID, err := h.svc.GetOrCreatePersonalPublisher(r.Context(), userID)
	if err != nil {
		response.Internal(w)
		return
	}
	response.OK(w, map[string]string{"publisherId": pubID})
}

// GET /v1/me/muted-words — liste tous les mots masqués de l'utilisateur.
func (h *Handler) listMutedWords(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	words, err := h.svc.ListMutedWords(r.Context(), userID)
	if err != nil {
		response.Internal(w)
		return
	}
	response.OK(w, map[string][]string{"words": words})
}

// POST /v1/me/muted-words — bascule un mot masqué. Body : { word }.
func (h *Handler) toggleMuteWord(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	var body struct {
		Word string `json:"word"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	muted, word, err := h.svc.ToggleMuteWord(r.Context(), userID, body.Word)
	if err != nil {
		writeServiceError(w, "toggle mute word", err)
		return
	}
	response.OK(w, map[string]any{"muted": muted, "word": word})
}

// requestIP résout l'IP d'origine pour le journal de sécurité du compte.
// Une seule règle dans tout le dépôt : middleware.ClientIP (lecture à l'envers
// de X-Forwarded-For selon TRUSTED_PROXY_HOPS). Lire le PREMIER X-Forwarded-For
// — la valeur ajoutée par le client — laissait choisir l'IP des événements de
// sécurité (nouvelle connexion, changement de mot de passe).
func requestIP(r *http.Request) string {
	return middleware.ClientIP(r)
}

// POST /v1/me/sync — crée/met à jour la ligne User depuis les claims JWT
// (parité syncUserFromAuth Prisma, utilisé par les routes /auth/callback).
func (h *Handler) syncUser(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	claims := middleware.Claims(r.Context())
	// L'IP et l'agent servent d'éléments de preuve aux consentements
	// d'inscription : on les fait descendre avec les claims.
	created, needsOnboarding, err := h.svc.syncUserFromAuth(r.Context(), userID, claims, requestMeta{
		IP:        requestIP(r),
		UserAgent: r.UserAgent(),
	})
	if err != nil {
		if errors.Is(err, ErrRegistrationsClosed) || errors.Is(err, ErrEmailNotInvited) || errors.Is(err, ErrDisposableEmail) {
			response.Forbidden(w, err.Error())
			return
		}
		log.Printf("[users] syncUser error (user=%s): %v", userID, err)
		response.Internal(w)
		return
	}
	response.OK(w, map[string]any{"created": created, "needsOnboarding": needsOnboarding})
}

// POST /v1/me/wallet/unlock — débloque un article via le wallet.
// Body : { creatorId (publisherId), costCents? }.
func (h *Handler) walletUnlock(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	var body struct {
		CreatorID string `json:"creatorId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	if body.CreatorID == "" {
		response.BadRequest(w, "creatorId requis")
		return
	}
	// Le prix vient du serveur (SystemConfig) : `costCents` envoyé par le
	// client est ignoré, sinon n'importe qui débloque pour 1 centime.
	code, err := h.svc.UnlockArticleWithWallet(r.Context(), userID, body.CreatorID)
	if err != nil {
		response.Internal(w)
		return
	}
	if code != "" {
		response.BadRequest(w, code)
		return
	}
	response.OK(w, map[string]bool{"success": true})
}

// GET /v1/me/security-events — historique récent des événements de sécurité.
func (h *Handler) securityEvents(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	events, err := h.svc.ListSecurityEvents(r.Context(), userID)
	if err != nil {
		response.Internal(w)
		return
	}
	response.OK(w, map[string]any{"events": events})
}

// POST /v1/me/security-login-check — détecte un nouvel environnement de connexion.
func (h *Handler) securityLoginCheck(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if userID == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	// Même règle que requestIP : un en-tête fourni par le client ne choisit
	// jamais l'IP d'un événement de sécurité.
	isNew, err := h.svc.CheckLoginEnvironment(r.Context(), userID, requestIP(r), r.UserAgent())
	if err != nil {
		response.Internal(w)
		return
	}
	response.OK(w, map[string]any{"newEnvironment": isNew})
}
