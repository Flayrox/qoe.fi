package conversations

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/alicebob/miniredis/v2"
	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/middleware"
	"github.com/qoefi/api/internal/secguard"
	"github.com/qoefi/api/internal/testutil"
	"github.com/redis/go-redis/v9"
)

const testAttachmentURL = "https://cdn.qoe.fi/messages/owner/sha.webp"

func TestSendMessageWithAttachment(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	fx, err := testutil.SeedPosts(ctx, poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	svc := newSvc()
	conv, err := svc.CreateDirect(ctx, fx.AuthorID, fx.ViewerID)
	if err != nil {
		t.Fatalf("CreateDirect: %v", err)
	}

	// Pièce jointe seule (contenu vide) acceptée.
	msg, err := svc.SendMessageWithAttachment(ctx, fx.AuthorID, conv.ID, "   ", testAttachmentURL)
	if err != nil {
		t.Fatalf("SendMessageWithAttachment(pièce seule): %v", err)
	}
	if msg.Content != "" || msg.AttachmentURL == nil || *msg.AttachmentURL != testAttachmentURL {
		t.Fatalf("message = %+v, attendu pièce jointe sans texte", msg)
	}

	// Lecture : l'URL de la pièce jointe est renvoyée.
	page, err := svc.ListMessages(ctx, fx.ViewerID, conv.ID, nil, 20)
	if err != nil {
		t.Fatalf("ListMessages: %v", err)
	}
	if len(page.Messages) != 1 || page.Messages[0].AttachmentURL == nil || *page.Messages[0].AttachmentURL != testAttachmentURL {
		t.Fatalf("page = %+v, attendu attachmentUrl", page.Messages)
	}

	// Texte + pièce jointe.
	together, err := svc.SendMessageWithAttachment(ctx, fx.AuthorID, conv.ID, "regarde ça", "https://cdn.qoe.fi/messages/owner/sha2.webp")
	if err != nil {
		t.Fatalf("SendMessageWithAttachment(texte+pièce): %v", err)
	}
	if together.Content != "regarde ça" || together.AttachmentURL == nil {
		t.Fatalf("message mixte = %+v", together)
	}

	// Texte seul : SendMessage historique reste valide et sans pièce jointe.
	plain, err := svc.SendMessage(ctx, fx.ViewerID, conv.ID, "salut")
	if err != nil {
		t.Fatalf("SendMessage: %v", err)
	}
	if plain.AttachmentURL != nil {
		t.Fatalf("message texte avec pièce jointe inattendue: %+v", plain)
	}

	// Les deux vides → refus.
	if _, err := svc.SendMessageWithAttachment(ctx, fx.AuthorID, conv.ID, " ", " "); err == nil {
		t.Fatal("message sans texte ni pièce joint accepté")
	}
	// URL refusées : schéma, identifiants, hôte manquant, taille.
	for _, bad := range []string{
		"javascript:alert(1)",
		"data:image/png;base64,AAAA",
		"ftp://cdn.qoe.fi/x.webp",
		"https://",
		"https://user:pass@cdn.qoe.fi/x.webp",
		"https://cdn.qoe.fi/" + strings.Repeat("a", 2048),
	} {
		if _, err := svc.SendMessageWithAttachment(ctx, fx.AuthorID, conv.ID, "x", bad); !errors.Is(err, ErrInvalidAttachment) {
			t.Fatalf("URL invalide (%d caractères) = %v, attendu ErrInvalidAttachment", len(bad), err)
		}
	}
	// Non-membre → introuvable.
	if _, err := svc.SendMessageWithAttachment(ctx, fx.AuthorID, "00000000-0000-0000-0000-000000000099", "", testAttachmentURL); !errors.Is(err, ErrNotFound) {
		t.Fatalf("non-membre = %v, attendu ErrNotFound", err)
	}
}

func TestSendMessageAttachmentHTTP(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	fx, err := testutil.SeedPosts(ctx, poolTest)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	svc := newSvc()
	conv, err := svc.CreateDirect(ctx, fx.AuthorID, fx.ViewerID)
	if err != nil {
		t.Fatalf("CreateDirect: %v", err)
	}

	mr := miniredis.RunT(t)
	rc := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rc.Close() })
	h := NewHandler(svc).SetSecurityGuard(secguard.New(nil, rc))
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			req = req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, fx.AuthorID))
			next.ServeHTTP(w, req)
		})
	})
	h.Register(r)

	// POST avec pièce jointe seule → 201 + attachmentUrl.
	path := "/v1/conversations/" + conv.ID + "/messages"
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(`{"content":"","attachmentUrl":"`+testAttachmentURL+`"}`))
	req.Header.Set("Content-Type", "application/json")
	req.RemoteAddr = "198.51.100.20:1234"
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusCreated {
		t.Fatalf("POST pièce jointe = %d (%s), attendu 201", w.Code, w.Body.String())
	}
	var out Message
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatalf("json: %v", err)
	}
	if out.AttachmentURL == nil || *out.AttachmentURL != testAttachmentURL {
		t.Fatalf("réponse = %+v, attendu attachmentUrl", out)
	}

	// POST URL invalide → 400.
	req = httptest.NewRequest(http.MethodPost, path, strings.NewReader(`{"content":"x","attachmentUrl":"javascript:alert(1)"}`))
	req.Header.Set("Content-Type", "application/json")
	req.RemoteAddr = "198.51.100.21:1234"
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("POST URL invalide = %d (%s), attendu 400", w.Code, w.Body.String())
	}
	// POST vide → 400.
	req = httptest.NewRequest(http.MethodPost, path, strings.NewReader(`{"content":"  ","attachmentUrl":""}`))
	req.Header.Set("Content-Type", "application/json")
	req.RemoteAddr = "198.51.100.22:1234"
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("POST vide = %d (%s), attendu 400", w.Code, w.Body.String())
	}
}
