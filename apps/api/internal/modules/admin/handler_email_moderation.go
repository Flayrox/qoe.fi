package admin

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/response"
)

// GET /v1/admin/email/publishers — état e-mail des publications.
func (h *Handler) emailPublishers(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requireAuthenticated(w, r); !ok {
		return
	}
	items, err := h.svc.ListEmailPublishers(r.Context(), r.URL.Query().Get("q"))
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]any{"items": items})
}

// PATCH /v1/admin/email/publishers/{id} — coupe-feu, suspension, plafonds,
// revue obligatoire, publication de confiance.
func (h *Handler) updateEmailPublisherPolicy(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireAuthenticated(w, r)
	if !ok {
		return
	}
	var in EmailPublisherPolicyInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	out, err := h.svc.UpdateEmailPublisherPolicy(r.Context(), userID, chi.URLParam(r, "id"), in)
	if err != nil {
		switch {
		case errors.Is(err, errEmailModerationNotFound):
			response.NotFound(w, "Publication introuvable")
		case errors.Is(err, errEmailModerationBadInput):
			response.BadRequest(w, err.Error())
		default:
			h.handleErr(w, err)
		}
		return
	}
	response.OK(w, out)
}

// GET /v1/admin/email/issues/pending — newsletters en attente de revue.
func (h *Handler) emailPendingReviews(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requireAuthenticated(w, r); !ok {
		return
	}
	items, err := h.svc.ListPendingEmailReviews(r.Context())
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]any{"items": items})
}

// POST /v1/admin/email/issues/{id}/review — valider ou refuser.
func (h *Handler) reviewEmailIssue(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireAuthenticated(w, r)
	if !ok {
		return
	}
	var in EmailReviewInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	out, err := h.svc.ReviewEmailIssue(r.Context(), userID, chi.URLParam(r, "id"), in)
	if err != nil {
		if errors.Is(err, errEmailModerationNotFound) {
			response.NotFound(w, "Newsletter introuvable")
			return
		}
		h.handleErr(w, err)
		return
	}
	response.OK(w, out)
}

// POST /v1/admin/email/exclusions — ajouter une adresse à la liste d'exclusion.
func (h *Handler) addEmailExclusion(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireAuthenticated(w, r)
	if !ok {
		return
	}
	var in EmailExclusionInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	inserted, err := h.svc.AddEmailExclusion(r.Context(), userID, in)
	if err != nil {
		if errors.Is(err, errEmailModerationBadInput) {
			response.BadRequest(w, err.Error())
			return
		}
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]any{"success": true, "inserted": inserted})
}

// GET /v1/admin/email/moderation-log — journal des décisions e-mail.
func (h *Handler) emailModerationLog(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requireAuthenticated(w, r); !ok {
		return
	}
	items, err := h.svc.ListEmailModerationLog(r.Context(), 100)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]any{"items": items})
}

// GET /v1/admin/email/policy — réglages e-mail éditables.
func (h *Handler) getEmailPolicy(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.requireAuthenticated(w, r); !ok {
		return
	}
	out, err := h.svc.GetEmailPolicySettings(r.Context())
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, out)
}

// PUT /v1/admin/email/policy — modifier un ou plusieurs réglages.
func (h *Handler) updateEmailPolicy(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireAuthenticated(w, r)
	if !ok {
		return
	}
	var in map[string]json.RawMessage
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	out, err := h.svc.UpdateEmailPolicySettings(r.Context(), userID, in)
	if err != nil {
		if errors.Is(err, errEmailModerationBadInput) {
			response.BadRequest(w, err.Error())
			return
		}
		h.handleErr(w, err)
		return
	}
	response.OK(w, out)
}

// POST /v1/admin/email/retry-failed — relancer les livraisons en échec.
func (h *Handler) retryFailedEmailDeliveries(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireAuthenticated(w, r)
	if !ok {
		return
	}
	var in struct {
		PublisherID string `json:"publisherId"`
	}
	_ = json.NewDecoder(r.Body).Decode(&in)
	if strings.TrimSpace(in.PublisherID) == "" {
		in.PublisherID = r.URL.Query().Get("publisherId")
	}
	out, err := h.svc.RetryFailedEmailDeliveries(r.Context(), userID, in.PublisherID)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, out)
}
