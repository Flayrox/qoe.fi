package creator

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/middleware"
)

// publisherKeyRouter simule le groupe API créateur authentifié par une clé
// média : le Principal porte la publication de la clé, sans UserID
// (contrairement à une clé personnelle). C'est exactement le cas qui
// contournait l'autorisation des recommandations avant le correctif.
func publisherKeyRouter(h *Handler) http.Handler {
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			pid := req.Header.Get("X-Test-Publisher")
			principal := &middleware.Principal{
				Type:        middleware.PrincipalTypePublisher,
				PublisherID: &pid,
				Scopes:      middleware.AllScopes,
			}
			ctx := context.WithValue(req.Context(), middleware.PublisherIDKey, pid)
			ctx = context.WithValue(ctx, middleware.PrincipalKey, principal)
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})
	r.Get("/v1/creator/recommendations", h.apiRecommendationsList)
	r.Post("/v1/creator/recommendations", h.apiRecommendationAdd)
	r.Delete("/v1/creator/recommendations/{recommendedId}", h.apiRecommendationRemove)
	return r
}

func publisherKeyRequest(h http.Handler, method, path, publisherID, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("X-Test-Publisher", publisherID)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

// Une clé média ne peut ni lire, ni créer, ni supprimer les recommandations
// d'une autre publication en passant son publisherId en paramètre.
func TestCreator_RecommendationsPublisherKeyCannotTargetOtherPublisher(t *testing.T) {
	alicePubID, _, bobPubID, _ := seedFollows(t)
	h := publisherKeyRouter(newTestHandler())

	// Liste des recommandations d'Alice demandée avec la clé de Bob → 403.
	wList := publisherKeyRequest(h, http.MethodGet,
		fmt.Sprintf("/v1/creator/recommendations?publisherId=%s", alicePubID), bobPubID, "")
	if wList.Code != http.StatusForbidden {
		t.Fatalf("liste cross-publication = %d (%s), attendu 403", wList.Code, wList.Body.String())
	}

	// Ajout d'une recommandation au nom d'Alice avec la clé de Bob → 403.
	addBody := fmt.Sprintf(`{"publisherId":"%s","recommendedId":"%s"}`, alicePubID, bobPubID)
	wAdd := publisherKeyRequest(h, http.MethodPost, "/v1/creator/recommendations", bobPubID, addBody)
	if wAdd.Code != http.StatusForbidden {
		t.Fatalf("ajout cross-publication = %d (%s), attendu 403", wAdd.Code, wAdd.Body.String())
	}

	// Suppression d'une recommandation d'Alice avec la clé de Bob → 403.
	wDel := publisherKeyRequest(h, http.MethodDelete,
		fmt.Sprintf("/v1/creator/recommendations/%s?publisherId=%s", alicePubID, alicePubID), bobPubID, "")
	if wDel.Code != http.StatusForbidden {
		t.Fatalf("suppression cross-publication = %d (%s), attendu 403", wDel.Code, wDel.Body.String())
	}

	// Contre-épreuve : la clé de Bob reste autorisée sur sa propre publication.
	wOwn := publisherKeyRequest(h, http.MethodGet,
		fmt.Sprintf("/v1/creator/recommendations?publisherId=%s", bobPubID), bobPubID, "")
	if wOwn.Code != http.StatusOK {
		t.Fatalf("liste de sa propre publication = %d (%s), attendu 200", wOwn.Code, wOwn.Body.String())
	}
}
