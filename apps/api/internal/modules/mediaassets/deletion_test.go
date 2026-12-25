package mediaassets

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/middleware"
)

const otherOwnerID = "00000000-0000-0000-0000-0000000000c2"

func seedSecondOwner(t *testing.T, ctx context.Context) {
	t.Helper()
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "User" (id, email, username, name, role, "createdAt", "updatedAt")
		 VALUES ($1, 'owner-assets-2@test.dev', 'ownerassets2', 'Owner 2', 'creator', now(), now())
		 ON CONFLICT (id) DO NOTHING`, otherOwnerID); err != nil {
		t.Fatalf("user 2: %v", err)
	}
}

func TestDeleteByOwner(t *testing.T) {
	ctx := context.Background()
	seedAssets(t, ctx)
	seedSecondOwner(t, ctx)
	del := &fakeDeleter{}
	svc := newTestService().SetStorageDeleter(del)

	asset, err := svc.RegisterAsset(ctx, assetOwnerID, baseInput())
	if err != nil {
		t.Fatalf("RegisterAsset: %v", err)
	}

	// Un autre propriétaire ne peut pas supprimer : 404, ligne intacte.
	if err := svc.DeleteByOwner(ctx, otherOwnerID, asset.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("suppression par autrui = %v, attendu ErrNotFound", err)
	}
	var status string
	if err := poolTest.QueryRow(ctx, `SELECT status FROM "MediaAsset" WHERE id = $1`, asset.ID).Scan(&status); err != nil {
		t.Fatalf("reload: %v", err)
	}
	if status != "DRAFT_ORPHAN" {
		t.Fatalf("statut après refus = %q, attendu DRAFT_ORPHAN", status)
	}

	// Objet absent / id inexistant → 404.
	if err := svc.DeleteByOwner(ctx, assetOwnerID, "media_absent"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("suppression inconnue = %v, attendu ErrNotFound", err)
	}

	// Échec storage : la requête réussit, la ligne reste SOFT_DELETED pour le worker.
	del.fail = errors.New("storage down")
	if err := svc.DeleteByOwner(ctx, assetOwnerID, asset.ID); err != nil {
		t.Fatalf("suppression avec échec storage: %v", err)
	}
	var purgeDue bool
	if err := poolTest.QueryRow(ctx,
		`SELECT status, "purgeDueAt" IS NOT NULL FROM "MediaAsset" WHERE id = $1`, asset.ID,
	).Scan(&status, &purgeDue); err != nil {
		t.Fatalf("reload après échec storage: %v", err)
	}
	if status != "SOFT_DELETED" || !purgeDue {
		t.Fatalf("après échec storage: status=%q purgeDue=%v", status, purgeDue)
	}
	if len(del.deleted) != 0 {
		t.Fatalf("suppressions storage = %v, attendu 0 après échec", del.deleted)
	}

	// Nouvelle tentative avec storage OK : l'objet est supprimé et la ligne purgée.
	del.fail = nil
	if err := svc.DeleteByOwner(ctx, assetOwnerID, asset.ID); err != nil {
		t.Fatalf("suppression (retry): %v", err)
	}
	if err := poolTest.QueryRow(ctx, `SELECT status FROM "MediaAsset" WHERE id = $1`, asset.ID).Scan(&status); err != nil {
		t.Fatalf("reload après purge: %v", err)
	}
	if status != "PURGED" {
		t.Fatalf("statut = %q, attendu PURGED", status)
	}
	if len(del.deleted) != 1 {
		t.Fatalf("suppressions storage = %d, attendu 1", len(del.deleted))
	}

	// Idempotence : un asset déjà purgé ne rappelle pas le storage.
	if err := svc.DeleteByOwner(ctx, assetOwnerID, asset.ID); err != nil {
		t.Fatalf("suppression idempotente: %v", err)
	}
	if len(del.deleted) != 1 {
		t.Fatalf("suppressions storage après idempotence = %d, attendu 1", len(del.deleted))
	}
}

func TestDeleteByOwnerKeepsSharedStorageObject(t *testing.T) {
	ctx := context.Background()
	seedAssets(t, ctx)
	seedSecondOwner(t, ctx)
	del := &fakeDeleter{}
	svc := newTestService().SetStorageDeleter(del)

	first := baseInput()
	first.Sha256 = shaOf("shared-a")
	first.StoragePath = "articles/shared-object.webp"
	first.Url = "https://cdn.qoe.fi/articles/shared-object.webp"
	assetA, err := svc.RegisterAsset(ctx, assetOwnerID, first)
	if err != nil {
		t.Fatalf("RegisterAsset A: %v", err)
	}

	// Second propriétaire sur le même objet storage (CAS partagé).
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "MediaAsset" (id, sha256, url, "storagePath", bucket, "mimeType",
		                          "sizeBytes", status, "ownerId", "targetType", "updatedAt")
		VALUES ('asset_shared_b', $1, 'https://cdn.qoe.fi/articles/shared-object-b.webp',
		        'articles/shared-object.webp', 'articles-media', 'image/webp',
		        1024, 'ATTACHED', $2, 'ARTICLE_BODY', now())`,
		shaOf("shared-b"), otherOwnerID); err != nil {
		t.Fatalf("insert asset B: %v", err)
	}

	// A supprimé : l'objet reste car B le référence ; A est purgé du quota.
	if err := svc.DeleteByOwner(ctx, assetOwnerID, assetA.ID); err != nil {
		t.Fatalf("suppression A: %v", err)
	}
	if len(del.deleted) != 0 {
		t.Fatalf("objet partagé supprimé du storage: %v", del.deleted)
	}
	var statusA, statusB string
	if err := poolTest.QueryRow(ctx, `SELECT status FROM "MediaAsset" WHERE id = $1`, assetA.ID).Scan(&statusA); err != nil {
		t.Fatalf("reload A: %v", err)
	}
	if err := poolTest.QueryRow(ctx, `SELECT status FROM "MediaAsset" WHERE id = 'asset_shared_b'`).Scan(&statusB); err != nil {
		t.Fatalf("reload B: %v", err)
	}
	if statusA != "PURGED" || statusB != "ATTACHED" {
		t.Fatalf("après suppression A: A=%q B=%q", statusA, statusB)
	}

	// B supprimé à son tour : dernière référence → l'objet part du storage.
	if err := svc.DeleteByOwner(ctx, otherOwnerID, "asset_shared_b"); err != nil {
		t.Fatalf("suppression B: %v", err)
	}
	if len(del.deleted) != 1 {
		t.Fatalf("suppressions storage = %v, attendu 1 pour la dernière référence", del.deleted)
	}
	if err := poolTest.QueryRow(ctx, `SELECT status FROM "MediaAsset" WHERE id = 'asset_shared_b'`).Scan(&statusB); err != nil {
		t.Fatalf("reload B après purge: %v", err)
	}
	if statusB != "PURGED" {
		t.Fatalf("statut B = %q, attendu PURGED", statusB)
	}
}

func doDeleteAsset(t *testing.T, svc *Service, userID, id string) *httptest.ResponseRecorder {
	t.Helper()
	h := NewHandler(svc)
	r := chi.NewRouter()
	h.Register(r)
	req := httptest.NewRequest(http.MethodDelete, "/v1/media-assets/"+id, nil)
	if userID != "" {
		req = req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, userID))
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func TestDeleteMediaAssetHTTP(t *testing.T) {
	ctx := context.Background()
	seedAssets(t, ctx)
	svc := newTestService().SetStorageDeleter(&fakeDeleter{})
	asset, err := svc.RegisterAsset(ctx, assetOwnerID, baseInput())
	if err != nil {
		t.Fatalf("RegisterAsset: %v", err)
	}

	if w := doDeleteAsset(t, svc, "", asset.ID); w.Code != http.StatusUnauthorized {
		t.Fatalf("anonyme = %d, attendu 401", w.Code)
	}
	if w := doDeleteAsset(t, svc, assetOwnerID, "inconnu"); w.Code != http.StatusNotFound {
		t.Fatalf("id inconnu = %d (%s), attendu 404", w.Code, w.Body.String())
	}
	if w := doDeleteAsset(t, svc, otherOwnerID, asset.ID); w.Code != http.StatusNotFound {
		t.Fatalf("autre propriétaire = %d (%s), attendu 404", w.Code, w.Body.String())
	}
	w := doDeleteAsset(t, svc, assetOwnerID, asset.ID)
	if w.Code != http.StatusOK {
		t.Fatalf("propriétaire = %d (%s), attendu 200", w.Code, w.Body.String())
	}
	var status string
	if err := poolTest.QueryRow(ctx, `SELECT status FROM "MediaAsset" WHERE id = $1`, asset.ID).Scan(&status); err != nil {
		t.Fatalf("reload: %v", err)
	}
	if status != "PURGED" {
		t.Fatalf("statut = %q, attendu PURGED", status)
	}
	// Deuxième DELETE : idempotent (200).
	if w := doDeleteAsset(t, svc, assetOwnerID, asset.ID); w.Code != http.StatusOK {
		t.Fatalf("suppression idempotente = %d, attendu 200", w.Code)
	}
}
