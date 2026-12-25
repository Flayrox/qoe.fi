package articles

import (
	"context"
	"errors"
	"testing"
)

func TestComments_HideUnhide(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	fx := seed(t)
	svc := newSvc()
	reader := seedReader(t, ctx)

	comment, err := svc.CreateComment(ctx, "art_test_000", reader, "Commentaire à modérer", nil)
	if err != nil {
		t.Fatalf("CreateComment: %v", err)
	}

	// Un lecteur tiers n'a aucun droit de masquage.
	if err := svc.SetCommentHidden(ctx, comment.ID, reader, true); !errors.Is(err, errForbidden) {
		t.Fatalf("masquage par tiers = %v, attendu errForbidden", err)
	}
	// Commentaire inexistant → not found.
	if err := svc.SetCommentHidden(ctx, "commentaire_absent", fx.AuthorID, true); !errors.Is(err, errNotFound) {
		t.Fatalf("masquage inconnu = %v, attendu errNotFound", err)
	}
	// Un post ordinaire (pas un commentaire d'article) → not found.
	var plainPostID string
	if err := poolTest.QueryRow(ctx, `
		INSERT INTO "Post" (id, content, "authorId", "updatedAt", visibility, "contentVisibility", "isDraft")
		VALUES ('post_not_a_comment', 'pensée simple', $1, now(), 'public', 'PUBLIC', false)
		RETURNING id`, reader).Scan(&plainPostID); err != nil {
		t.Fatalf("insert post: %v", err)
	}
	if err := svc.SetCommentHidden(ctx, plainPostID, fx.AuthorID, true); !errors.Is(err, errNotFound) {
		t.Fatalf("masquage d'un post non-commentaire = %v, attendu errNotFound", err)
	}

	// L'auteur de l'article masque : le commentaire reste dans le fil en tombstone.
	if err := svc.SetCommentHidden(ctx, comment.ID, fx.AuthorID, true); err != nil {
		t.Fatalf("masquage par l'auteur: %v", err)
	}
	page, err := svc.ListCommentsPage(ctx, "art_test_000", "", "", 20)
	if err != nil {
		t.Fatalf("ListCommentsPage: %v", err)
	}
	if len(page.Items) != 1 {
		t.Fatalf("items = %d, attendu 1 (tombstone)", len(page.Items))
	}
	if !page.Items[0].Tombstone || page.Items[0].TombstoneReason != "moderated" || page.Items[0].Content != "" {
		t.Fatalf("commentaire masqué = %+v, attendu tombstone moderated sans contenu", page.Items[0])
	}

	// Restauration par l'auteur : contenu de nouveau visible.
	if err := svc.SetCommentHidden(ctx, comment.ID, fx.AuthorID, false); err != nil {
		t.Fatalf("restauration par l'auteur: %v", err)
	}
	page, err = svc.ListCommentsPage(ctx, "art_test_000", "", "", 20)
	if err != nil {
		t.Fatalf("ListCommentsPage après restauration: %v", err)
	}
	if len(page.Items) != 1 || page.Items[0].Tombstone || page.Items[0].Content != "Commentaire à modérer" {
		t.Fatalf("commentaire restauré = %+v", page.Items)
	}

	// Propriétaire d'une publication MÉDIA (non auteur de l'article) : autorisé.
	const ownerID = "00000000-0000-0000-0000-0000000000a9"
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "User" (id, email, username, name, role, "createdAt", "updatedAt")
		VALUES ($1, 'owner.mod@test.dev', 'ownermod', 'Owner Mod', 'user', now(), now())
		ON CONFLICT (id) DO NOTHING`, ownerID); err != nil {
		t.Fatalf("user owner: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Publisher" (id, type, name, slug, "createdAt", "updatedAt")
		VALUES ('pub_mod_media', 'MEDIA', 'Média Modération', 'media-moderation', now(), now())
		ON CONFLICT (id) DO NOTHING`); err != nil {
		t.Fatalf("publisher média: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Media" (id, "publisherId", "createdAt", "updatedAt")
		VALUES ('media_mod', 'pub_mod_media', now(), now())
		ON CONFLICT (id) DO NOTHING`); err != nil {
		t.Fatalf("média: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "MediaMember" (id, "mediaId", "userId", role, permissions, status, "createdAt", "updatedAt")
		VALUES ('mm_mod_owner', 'media_mod', $1, 'owner', ARRAY[]::text[], 'active', now(), now())
		ON CONFLICT (id) DO NOTHING`, ownerID); err != nil {
		t.Fatalf("membre média: %v", err)
	}
	if _, err := poolTest.Exec(ctx,
		`UPDATE "Article" SET "publisherId" = 'pub_mod_media' WHERE id = 'art_test_000'`); err != nil {
		t.Fatalf("rattachement article média: %v", err)
	}
	if err := svc.SetCommentHidden(ctx, comment.ID, ownerID, true); err != nil {
		t.Fatalf("masquage par le propriétaire du média: %v", err)
	}

	// Un simple membre non admin reste refusé.
	const writerID = "00000000-0000-0000-0000-0000000000b9"
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "User" (id, email, username, name, role, "createdAt", "updatedAt")
		VALUES ($1, 'writer.mod@test.dev', 'writermod', 'Writer Mod', 'user', now(), now())
		ON CONFLICT (id) DO NOTHING`, writerID); err != nil {
		t.Fatalf("user writer: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "MediaMember" (id, "mediaId", "userId", role, permissions, status, "createdAt", "updatedAt")
		VALUES ('mm_mod_writer', 'media_mod', $1, 'writer', ARRAY[]::text[], 'active', now(), now())
		ON CONFLICT (id) DO NOTHING`, writerID); err != nil {
		t.Fatalf("membre writer: %v", err)
	}
	if err := svc.SetCommentHidden(ctx, comment.ID, writerID, false); !errors.Is(err, errForbidden) {
		t.Fatalf("restauration par un writer = %v, attendu errForbidden", err)
	}
}
