package admin

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/response"
)

// GET /v1/admin/email-health — synthèse e-mails (envois, rebonds, plaintes,
// abonnés en pause, liste de suppression) à partir des données stockées.
func (h *Handler) emailHealth(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requireAuthenticated(w, r); !ok {
		return
	}
	health, err := h.svc.GetEmailHealth(r.Context())
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, health)
}

// GET /v1/admin/email-health/suppressions — liste de suppression paginée.
func (h *Handler) emailSuppressions(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requireAuthenticated(w, r); !ok {
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	items, total, err := h.svc.ListEmailSuppressions(r.Context(), limit, offset, r.URL.Query().Get("q"))
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]any{"items": items, "total": total})
}

// DELETE /v1/admin/email-health/suppressions/{email} — retire une adresse de
// la liste de suppression. Motif obligatoire, preuve forte N2 et audit.
func (h *Handler) removeEmailSuppression(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireAuthenticated(w, r)
	if !ok {
		return
	}
	email, err := url.PathUnescape(chi.URLParam(r, "email"))
	if err != nil || strings.TrimSpace(email) == "" {
		response.BadRequest(w, "Adresse e-mail invalide.")
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	removed, err := h.svc.RemoveEmailSuppression(r.Context(), userID, email, body.Reason)
	if err != nil {
		switch {
		case errors.Is(err, errInvalidSuppressionRemoval):
			response.BadRequest(w, "Un motif de retrait d'au moins 3 caractères est requis.")
		case errors.Is(err, errSuppressionNotFound):
			response.NotFound(w, "Adresse absente de la liste de suppression.")
		default:
			h.handleErr(w, err)
		}
		return
	}
	response.OK(w, map[string]any{
		"success": true,
		"email":   strings.ToLower(strings.TrimSpace(email)),
		"removed": removed,
	})
}
