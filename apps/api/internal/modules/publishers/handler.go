package publishers

import (
	"errors"
	"log"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/response"
)

// Bornes d'entrée des routes publiques (nom d'hôte RFC 1035, slug d'article).
const (
	maxDomainLen = 253
	maxSlugLen   = 200
)

// Handler expose la lecture publique des publications tenant.
type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

// RegisterPublic enregistre les routes (auth optionnelle : le viewer est lu
// du JWT pour les entitlements/interactions).
func (h *Handler) RegisterPublic(r chi.Router) {
	r.Get("/v1/publishers/by-domain/{domain}", h.byDomain)
	r.Get("/v1/publishers/by-domain/{domain}/article/{slug}", h.article)
	r.Get("/v1/publishers/by-domain/{domain}/recommendations", h.recommendations)
	// Autorisation interne Caddy on-demand TLS (l'entrée publique api.qoe.fi
	// bloque /internal/* : seul le réseau Docker atteint cette route).
	r.Get("/internal/tls-ask", h.tlsAsk)
}

func (h *Handler) handleErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, errNotFound):
		response.NotFound(w, "Publication ou article introuvable.")
	default:
		log.Printf("[publishers] %v", err)
		response.Internal(w)
	}
}

// GET /v1/publications/by-domain/{domain} — publication + nav + socials +
// catégories + articles publiés.
func (h *Handler) byDomain(w http.ResponseWriter, r *http.Request) {
	domain := strings.TrimSpace(chi.URLParam(r, "domain"))
	if domain == "" {
		response.BadRequest(w, "domaine requis")
		return
	}
	if len(domain) > maxDomainLen {
		response.BadRequest(w, "domaine invalide")
		return
	}
	viewerID, _ := middleware.UserID(r.Context())
	pub, err := h.svc.ByDomain(r.Context(), domain, viewerID)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, pub)
}

// GET /v1/publications/by-domain/{domain}/article/{slug} — article (avec
// catégorie + auteur + entitlements + interactions du viewer).
func (h *Handler) article(w http.ResponseWriter, r *http.Request) {
	domain := strings.TrimSpace(chi.URLParam(r, "domain"))
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))
	if domain == "" || slug == "" {
		response.BadRequest(w, "domaine et slug requis")
		return
	}
	// Bornes des paramètres d'URL : un domaine fait au plus 253 octets
	// (RFC 1035) et un slug au plus 200 (marge sur les slugs longs).
	if len(domain) > maxDomainLen || len(slug) > maxSlugLen {
		response.BadRequest(w, "domaine ou slug invalide")
		return
	}
	viewerID, _ := middleware.UserID(r.Context())
	viewerEmail := ""
	// Le viewer email n'est pas exposé par le middleware — les entitlements
	// sont résolus via userId (suffisant pour le parcours tenant).
	bundle, err := h.svc.Article(r.Context(), domain, slug, viewerID, viewerEmail)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, bundle)
}

// GET /v1/publications/by-domain/{domain}/recommendations — publications recommandées par le créateur.
func (h *Handler) recommendations(w http.ResponseWriter, r *http.Request) {
	domain := strings.TrimSpace(chi.URLParam(r, "domain"))
	if domain == "" {
		response.BadRequest(w, "domaine requis")
		return
	}
	if len(domain) > maxDomainLen {
		response.BadRequest(w, "domaine invalide")
		return
	}
	items, err := h.svc.Recommendations(r.Context(), domain)
	if err != nil {
		h.handleErr(w, err)
		return
	}
	response.OK(w, map[string]any{"items": items})
}

// GET /internal/tls-ask?domain=hote — réponse Caddy on-demand TLS : 200 pour
// autoriser l'émission, 403 pour la refuser. La DB en panne vaut 500 (fail
// closed : pas de certificat sans source de vérité).
func (h *Handler) tlsAsk(w http.ResponseWriter, r *http.Request) {
	allowed, err := h.svc.AllowTLS(r.Context(), r.URL.Query().Get("domain"))
	if err != nil {
		log.Printf("[publishers] tls-ask: %v", err)
		response.Internal(w)
		return
	}
	if !allowed {
		response.Forbidden(w, "TLS on-demand non autorisé pour ce domaine")
		return
	}
	response.OK(w, map[string]bool{"allowed": true})
}
