package admin

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/qoefi/api/internal/response"
)

// GET /v1/admin/subscribers/paused — abonnés newsletter mis en pause pour
// inactivité (voir la politique dans docs/EMAIL-DELIVERABILITY.md).
func (h *Handler) pausedSubscribers(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireAuthenticated(w, r)
	if !ok {
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	items, total, err := h.svc.ListPausedSubscribers(r.Context(), userID, limit, offset)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]any{"items": items, "total": total})
}

// POST /v1/admin/subscribers/{id}/reactivate — réactive un abonné en pause.
func (h *Handler) reactivateSubscriber(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireAuthenticated(w, r)
	if !ok {
		return
	}
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if id == "" {
		response.BadRequest(w, "Identifiant d'abonné requis.")
		return
	}
	item, err := h.svc.ReactivateSubscriber(r.Context(), userID, id)
	if err != nil {
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			response.NotFound(w, "Abonné introuvable.")
		case errors.Is(err, errSubscriberNotPaused):
			response.Error(w, http.StatusConflict, "Cet abonné n'est pas en pause.")
		default:
			h.handleErr(w, err)
		}
		return
	}
	response.OK(w, item)
}
