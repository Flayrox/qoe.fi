package discover

import (
	"log"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/response"
)

// Handler expose les routes publiques du module discover.
type Handler struct {
	svc *Service
}

// NewHandler crée le handler HTTP discover.
func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

// RegisterPublic monte GET /v1/discover sous OptionalAuth.
func (h *Handler) RegisterPublic(r chi.Router) {
	r.Get("/v1/discover", h.getDiscover)
}

func (h *Handler) getDiscover(w http.ResponseWriter, r *http.Request) {
	viewerID, _ := middleware.UserID(r.Context())
	res, err := h.svc.Build(r.Context(), viewerID)
	if err != nil {
		log.Printf("[discover] build: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, res)
}
