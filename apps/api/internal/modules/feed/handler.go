package feed

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/eligibility"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/modules/posts"
	"github.com/qoefi/api/internal/response"
)

type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) Register(r chi.Router) {
	h.RegisterProtected(r)
	h.RegisterPublic(r)
}

// RegisterProtected enregistre les routes nécessitant une authentification :
// le feed d'abonnements (following) et le feed personnalisé Two-Tower.
func (h *Handler) RegisterProtected(r chi.Router) {
	r.Route("/v1/feed", func(r chi.Router) {
		r.Get("/", h.following)
		r.Get("/personalized", h.personalized)
		// Décisions d'éligibilité par surface (L43) : ids, raisons, scores —
		// jamais de contenu. Protégé : une explication d'exclusion nomme des
		// posts que le viewer ne voit pas.
		r.Get("/eligibility", h.surfaceEligibility)
	})
}

// RegisterPublic enregistre les routes de lecture publique (auth optionnelle) :
// le feed tendance, le fil d'un post (thread), les pensées d'un profil, ses articles, et les articles du feed.
func (h *Handler) RegisterPublic(r chi.Router) {
	r.Get("/v1/feed/trending", h.trending)
	r.Get("/v1/feed/personalized", h.personalized)
	r.Post("/v1/feed/hydrate", h.hydrate)
	r.Get("/v1/home/feed", h.homeFeed)
	r.Get("/v1/posts/{id}/thread", h.thread)
	r.Get("/v1/posts/{id}/replies", h.postReplies)
	r.Get("/v1/users/{username}/replies", h.userReplies)
	r.Get("/v1/users/{username}/posts", h.userPosts)
	r.Get("/v1/users/{username}/articles", h.userArticles)
	r.Get("/v1/feed/articles", h.articles)
	r.Get("/v1/seo/sitemap-articles", h.sitemapArticles)
}

// homeFeed — bundle de la home lecteur (GET /v1/home/feed, auth optionnelle) :
// créateurs suivis, onglets Suivis/Explorer/Recommandé, bookmarks, compteurs,
// activité 7 jours, mots masqués, article à la une. Remplace home/page.tsx prisma.
func (h *Handler) homeFeed(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	result, err := h.svc.HomeFeed(r.Context(), userID)
	if err != nil {
		log.Printf("[feed] homeFeed: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, result)
}

// surfaceEligibility — décisions d'éligibilité d'une surface (GET /v1/feed/eligibility).
// `surface` est validée strictement : une valeur inconnue rend 400 plutôt qu'un
// défaut silencieux qui expliquerait la mauvaise politique.
func (h *Handler) surfaceEligibility(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	result, err := h.svc.SurfaceEligibility(r.Context(), r.URL.Query().Get("surface"), userID, limit)
	if err != nil {
		if errors.Is(err, eligibility.ErrUnknownSurface) {
			response.BadRequest(w, "Surface inconnue")
			return
		}
		log.Printf("[feed] surfaceEligibility: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, result)
}

// hydrate — réhydratation du feed « Pour vous » (POST /v1/feed/hydrate).
// Reçoit les ids classés par le moteur ({itemType, id}) et renvoie les
// articles complets + pensées (FeedSlice) — remplace prisma côté Next.
func (h *Handler) hydrate(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	var body struct {
		Items []EngineItem `json:"items"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.BadRequest(w, "JSON invalide")
		return
	}
	if len(body.Items) > 100 {
		response.BadRequest(w, "trop d'items")
		return
	}
	result, err := h.svc.Hydrate(r.Context(), body.Items, userID)
	if err != nil {
		log.Printf("[feed] hydrate: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, result)
}

// userArticles — articles publiés d'une publication (profil), paginés.
func (h *Handler) userArticles(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	username := chi.URLParam(r, "username")
	limit, offset := parseLimitCursor(r)

	result, err := h.svc.PublisherArticles(r.Context(), username, userID, limit, offset)
	if err != nil {
		log.Printf("[feed] userArticles: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, result)
}

// userPosts — pensées publiques d'un utilisateur, résolu par slug/subdomain.
func (h *Handler) userPosts(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	username := chi.URLParam(r, "username")
	limit, offset := parseLimitCursor(r)

	items, err := h.svc.UserPosts(r.Context(), username, userID, limit, offset)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			response.NotFound(w, "Utilisateur introuvable")
			return
		}
		log.Printf("[feed] userPosts: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, items)
}

// postReplies — page de réponses d'un post (ou de tout son fil).
// `scope=thread` pagine par racine de conversation, `scope=children` (défaut)
// par parent direct. Le curseur est opaque et stable.
func (h *Handler) postReplies(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	id := chi.URLParam(r, "id")
	limit := middleware.ClampLimit(r.URL.Query().Get("limit"), posts.DefaultReplyLimit, posts.MaxReplyLimit)
	page, err := h.svc.PostReplies(r.Context(), id, userID, r.URL.Query().Get("scope"), r.URL.Query().Get("cursor"), limit)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			response.NotFound(w, "Post introuvable")
			return
		}
		if errors.Is(err, posts.ErrInvalidCursor) {
			response.BadRequest(w, "Curseur de pagination invalide")
			return
		}
		log.Printf("[feed] postReplies: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, page)
}

// userReplies — onglet « réponses » d'un profil, même curseur que les fils.
func (h *Handler) userReplies(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	username := chi.URLParam(r, "username")
	limit := middleware.ClampLimit(r.URL.Query().Get("limit"), posts.DefaultReplyLimit, posts.MaxReplyLimit)
	result, err := h.svc.UserReplies(r.Context(), username, userID, r.URL.Query().Get("cursor"), limit)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			response.NotFound(w, "Utilisateur introuvable")
			return
		}
		if errors.Is(err, posts.ErrInvalidCursor) {
			response.BadRequest(w, "Curseur de pagination invalide")
			return
		}
		log.Printf("[feed] userReplies: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, result)
}

func (h *Handler) thread(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	id := chi.URLParam(r, "id")

	thread, err := h.svc.Thread(r.Context(), id, userID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			response.NotFound(w, "Post introuvable")
			return
		}
		log.Printf("[feed] thread: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, map[string]any{"post": thread})
}

func parseLimitCursor(r *http.Request) (limit int, offset int) {
	limit, _ = strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	offset = ParseCursor(r.URL.Query().Get("cursor"))
	return limit, offset
}

func (h *Handler) following(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	limit, offset := parseLimitCursor(r)

	items, err := h.svc.FollowingFeed(r.Context(), userID, limit, offset)
	if err != nil {
		log.Printf("[feed] following: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, items)
}

func (h *Handler) trending(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	limit, offset := parseLimitCursor(r)

	items, err := h.svc.Trending(r.Context(), userID, limit, offset)
	if err != nil {
		log.Printf("[feed] trending: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, items)
}

// articles — articles publiés récents du feed mobile (GET /v1/feed/articles).
// `?following=1` ou `?following=true` restreint la liste aux publications et
// auteurs suivis par le viewer authentifié (vide si anonyme ou sans suivi).
func (h *Handler) articles(w http.ResponseWriter, r *http.Request) {
	limit, offset := parseLimitCursor(r)

	followingParam := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("following")))
	if followingParam == "1" || followingParam == "true" {
		userID, _ := middleware.UserID(r.Context())
		items, err := h.svc.FollowingArticles(r.Context(), userID, limit, offset)
		if err != nil {
			log.Printf("[feed] articles(following): %v", err)
			response.Internal(w)
			return
		}
		response.OK(w, items)
		return
	}

	items, err := h.svc.RecentArticles(r.Context(), limit, offset)
	if err != nil {
		log.Printf("[feed] articles: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, items)
}

// sitemapArticles — catalogue SEO slim paginé (GET /v1/seo/sitemap-articles).
// Public, sans auth : {items: [{slug, owner, updatedAt}], total, limit,
// offset}. Consommé par l'index de sitemaps (shards de 1000).
func (h *Handler) sitemapArticles(w http.ResponseWriter, r *http.Request) {
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))

	result, err := h.svc.SitemapArticles(r.Context(), limit, offset)
	if err != nil {
		log.Printf("[feed] sitemapArticles: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, result)
}

// personalized — moteur feed Two-Tower mixte (articles + pensées), port Go de
// getPersonalizedFeed (GET /v1/feed/personalized?limit=&offset=&userHour=).
// Auth optionnelle : cold-start (Sim=0.5) si non authentifié.
// Renvoie des engine items {itemType, id, isDiscovery} pour réhydratation client.
func (h *Handler) personalized(w http.ResponseWriter, r *http.Request) {
	userID, _ := middleware.UserID(r.Context())
	limit, offset := parseLimitCursor(r)
	userHour := -1
	if v := r.URL.Query().Get("userHour"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 && n <= 23 {
			userHour = n
		}
	}
	// Accept also explicit offset param (used server-side by the task).
	if v := r.URL.Query().Get("offset"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 {
			offset = n
		}
	}
	result, err := h.svc.PersonalizedEngine(r.Context(), userID, limit, offset, userHour)
	if err != nil {
		log.Printf("[feed] personalized: %v", err)
		response.Internal(w)
		return
	}
	response.OK(w, result)
}
