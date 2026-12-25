package posts

import (
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/response"
)

// POST /v1/posts/{id}/schedule — programme une pensée (date future RFC3339)
// ou la repasse en brouillon (scheduledAt null). Auteur uniquement.
func (h *Handler) schedule(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	if strings.TrimSpace(userID) == "" {
		response.Unauthorized(w, "Authentification requise")
		return
	}
	id := chi.URLParam(r, "id")
	var in struct {
		ScheduledAt *string `json:"scheduledAt"`
	}
	if !response.DecodeJSON(w, r, &in) {
		return
	}
	var scheduledAt *time.Time
	if in.ScheduledAt != nil && strings.TrimSpace(*in.ScheduledAt) != "" {
		parsed, err := time.Parse(time.RFC3339, strings.TrimSpace(*in.ScheduledAt))
		if err != nil {
			response.BadRequest(w, "scheduledAt invalide (format RFC3339 attendu)")
			return
		}
		scheduledAt = &parsed
	}
	if err := h.svc.ScheduleThought(r.Context(), id, userID, scheduledAt); err != nil {
		var schedErr *ScheduleError
		switch {
		case errors.Is(err, errThoughtNotFound):
			response.NotFound(w, "Pensée introuvable")
		case errors.Is(err, ErrScheduleForbidden):
			response.Forbidden(w, "Vous ne pouvez pas programmer cette pensée.")
		case errors.Is(err, ErrSchedulePublished):
			response.BadRequest(w, "Cette pensée est déjà publiée.")
		case errors.As(err, &schedErr):
			response.BadRequest(w, schedErr.Message)
		default:
			log.Printf("[posts] schedule %s: %v", id, err)
			response.Internal(w)
		}
		return
	}
	var out *string
	if scheduledAt != nil {
		utc := scheduledAt.UTC().Format(time.RFC3339)
		out = &utc
	}
	response.OK(w, map[string]any{
		"postId":      id,
		"scheduled":   scheduledAt != nil,
		"scheduledAt": out,
	})
}
