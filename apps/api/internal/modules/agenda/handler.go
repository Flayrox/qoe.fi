package agenda

import (
	"errors"
	"log"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/response"
)

// Handler expose les routes protégées de l'agenda éditorial.
type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

// RegisterProtected enregistre les routes (auth obligatoire).
func (h *Handler) RegisterProtected(r chi.Router) {
	r.Get("/v1/agenda", h.getAgenda)
	r.Get("/v1/agenda/preferences", h.getPreferences)
	r.Patch("/v1/agenda/preferences", h.updatePreferences)
	r.Post("/v1/agenda/entries", h.createEntry)
	r.Patch("/v1/agenda/entries/{id}", h.updateEntry)
	r.Delete("/v1/agenda/entries/{id}", h.deleteEntry)
}

func requireUser(w http.ResponseWriter, r *http.Request) (string, bool) {
	userID, ok := middleware.UserID(r.Context())
	if !ok || strings.TrimSpace(userID) == "" {
		response.Unauthorized(w, "Authentification requise")
		return "", false
	}
	return userID, true
}

func writeAgendaError(w http.ResponseWriter, err error, context string) {
	var inputErr *InputError
	switch {
	case errors.As(err, &inputErr):
		response.BadRequest(w, inputErr.Message)
	case errors.Is(err, ErrNotFound):
		response.NotFound(w, "Élément introuvable.")
	case errors.Is(err, ErrForbidden):
		response.Forbidden(w, "Accès refusé à cette publication.")
	default:
		log.Printf("[agenda] %s: %v", context, err)
		response.Internal(w)
	}
}

// GET /v1/agenda?publisherId= — articles, pensées, idées, échéances et
// préférences pour la publication active.
func (h *Handler) getAgenda(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireUser(w, r)
	if !ok {
		return
	}
	data, err := h.svc.GetAgenda(r.Context(), userID, r.URL.Query().Get("publisherId"))
	if err != nil {
		writeAgendaError(w, err, "getAgenda")
		return
	}
	response.OK(w, data)
}

// GET /v1/agenda/preferences?publisherId=
func (h *Handler) getPreferences(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireUser(w, r)
	if !ok {
		return
	}
	prefs, err := h.svc.GetPreferences(r.Context(), userID, r.URL.Query().Get("publisherId"))
	if err != nil {
		writeAgendaError(w, err, "getPreferences")
		return
	}
	response.OK(w, prefs)
}

// PATCH /v1/agenda/preferences — fusionne les champs fournis.
func (h *Handler) updatePreferences(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireUser(w, r)
	if !ok {
		return
	}
	var in PreferencesPatch
	if !response.DecodeJSON(w, r, &in) {
		return
	}
	if in.PublisherID == "" {
		in.PublisherID = r.URL.Query().Get("publisherId")
	}
	prefs, err := h.svc.UpdatePreferences(r.Context(), userID, in)
	if err != nil {
		writeAgendaError(w, err, "updatePreferences")
		return
	}
	response.OK(w, prefs)
}

// POST /v1/agenda/entries — crée une idée ou une échéance.
func (h *Handler) createEntry(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireUser(w, r)
	if !ok {
		return
	}
	var in EntryInput
	if !response.DecodeJSON(w, r, &in) {
		return
	}
	item, err := h.svc.CreateEntry(r.Context(), userID, in)
	if err != nil {
		writeAgendaError(w, err, "createEntry")
		return
	}
	response.Created(w, item)
}

// PATCH /v1/agenda/entries/{id} — modifie une idée ou une échéance.
func (h *Handler) updateEntry(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireUser(w, r)
	if !ok {
		return
	}
	var in EntryPatch
	if !response.DecodeJSON(w, r, &in) {
		return
	}
	item, err := h.svc.UpdateEntry(r.Context(), userID, chi.URLParam(r, "id"), in)
	if err != nil {
		writeAgendaError(w, err, "updateEntry")
		return
	}
	response.OK(w, item)
}

// DELETE /v1/agenda/entries/{id}
func (h *Handler) deleteEntry(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireUser(w, r)
	if !ok {
		return
	}
	if err := h.svc.DeleteEntry(r.Context(), userID, chi.URLParam(r, "id")); err != nil {
		writeAgendaError(w, err, "deleteEntry")
		return
	}
	response.OK(w, map[string]bool{"deleted": true})
}
