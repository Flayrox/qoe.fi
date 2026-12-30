package search

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/meilisearch/meilisearch-go"
	"github.com/qoefi/api/internal/testutil"
)

func hitForVisibilityTest(id, pubID string) meilisearch.Hit {
	rawID, _ := json.Marshal(id)
	rawPub, _ := json.Marshal(pubID)
	return meilisearch.Hit{
		"id":          json.RawMessage(rawID),
		"publisherId": json.RawMessage(rawPub),
	}
}

func hitIDs(hits meilisearch.Hits) []string {
	out := make([]string, 0, len(hits))
	for _, hit := range hits {
		var id string
		if raw, ok := hit["id"]; ok {
			_ = json.Unmarshal(raw, &id)
		}
		out = append(out, id)
	}
	return out
}

// Un index Meilisearch réel contient les brouillons (recherche « mine » du
// studio) et les articles des publications MEDIA. Le filtre public doit :
//   - garder l'article publié d'un média (aucun User n'a publisherId =
//     publication média ; la visibilité suit le propriétaire de la publication
//     sinon l'auteur) ;
//   - retirer le brouillon pour un visiteur anonyme ;
//   - garder le brouillon pour un membre actif dans le scope de sa publication
//     uniquement ;
//   - retirer l'article d'un auteur au profil privé.
func TestFilterVisibleArticleHits_MediaPublishedKeptDraftHidden(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	fx, err := testutil.SeedMedia(ctx, poolTest)
	if err != nil {
		t.Fatalf("seed média: %v", err)
	}

	const publishedID, draftID = "art_vis_media_pub", "art_vis_media_draft"
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Article" (id, title, slug, content, published, visibility, "readingTime",
		                       status, "publisherId", "authorId", "createdAt", "updatedAt")
		VALUES ($1, 'Article média publié', 'article-media-publie', '<p>ok</p>', true, 'PUBLIC', 4,
		        'PUBLISHED', $3, $4, now(), now()),
		       ($2, 'Brouillon média', 'brouillon-media', '<p>secret</p>', false, 'PUBLIC', 4,
		        'DRAFT', $3, $4, now(), now())`,
		publishedID, draftID, fx.PublisherID, fx.WriterID); err != nil {
		t.Fatalf("articles: %v", err)
	}

	h := &Handler{pool: poolTest}
	hits := meilisearch.Hits{
		hitForVisibilityTest(publishedID, fx.PublisherID),
		hitForVisibilityTest(draftID, fx.PublisherID),
	}

	// Visiteur anonyme : article du média visible, brouillon masqué.
	visible, err := h.filterVisibleArticleHits(ctx, hits, "", "")
	if err != nil {
		t.Fatalf("filtre anonyme: %v", err)
	}
	if ids := hitIDs(visible); len(ids) != 1 || ids[0] != publishedID {
		t.Fatalf("anonyme : ids = %v, attendu [%s]", ids, publishedID)
	}

	// Membre actif dans le scope de sa publication : brouillon visible.
	visible, err = h.filterVisibleArticleHits(ctx, hits, fx.WriterID, fx.PublisherID)
	if err != nil {
		t.Fatalf("filtre membre: %v", err)
	}
	if len(visible) != 2 {
		t.Fatalf("membre dans le scope : %d hits, attendu 2 (%v)", len(visible), hitIDs(visible))
	}

	// Même membre sans scope (recherche générale) : brouillon masqué.
	visible, err = h.filterVisibleArticleHits(ctx, hits, fx.WriterID, "")
	if err != nil {
		t.Fatalf("filtre membre hors scope: %v", err)
	}
	if ids := hitIDs(visible); len(ids) != 1 || ids[0] != publishedID {
		t.Fatalf("membre hors scope : ids = %v, attendu [%s]", ids, publishedID)
	}

	// Un membre « viewer » (lecture seule) n'accède pas aux brouillons.
	visible, err = h.filterVisibleArticleHits(ctx, hits, fx.ViewerID, fx.PublisherID)
	if err != nil {
		t.Fatalf("filtre viewer: %v", err)
	}
	if ids := hitIDs(visible); len(ids) != 1 || ids[0] != publishedID {
		t.Fatalf("viewer dans le scope : ids = %v, attendu [%s]", ids, publishedID)
	}

	// Profil de l'auteur privé : l'article du média disparaît pour un anonyme.
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "UserSettings" (id, "userId", "profileVisibility", "updatedAt")
		VALUES ('us_vis_media_private', $1::uuid, 'PRIVATE', now())
		ON CONFLICT ("userId") DO UPDATE SET "profileVisibility" = 'PRIVATE'`,
		fx.WriterID); err != nil {
		t.Fatalf("profil privé: %v", err)
	}
	visible, err = h.filterVisibleArticleHits(ctx, hits, "", "")
	if err != nil {
		t.Fatalf("filtre anonyme privé: %v", err)
	}
	if len(visible) != 0 {
		t.Fatalf("auteur privé : %d hits, attendu 0 (%v)", len(visible), hitIDs(visible))
	}
}

// Un hit dont l'article n'existe plus en base (dépublié/supprimé ou index
// périmé) ne doit jamais être servi.
func TestFilterVisibleArticleHits_DropsMissingArticle(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	fx, err := testutil.SeedArticles(ctx, poolTest)
	if err != nil {
		t.Fatalf("seed articles: %v", err)
	}
	h := &Handler{pool: poolTest}
	hits := meilisearch.Hits{
		hitForVisibilityTest("art_test_000", fx.PublisherID),
		hitForVisibilityTest("art_disparu", fx.PublisherID),
	}
	visible, err := h.filterVisibleArticleHits(ctx, hits, "", "")
	if err != nil {
		t.Fatalf("filtre: %v", err)
	}
	if ids := hitIDs(visible); len(ids) != 1 || ids[0] != "art_test_000" {
		t.Fatalf("ids = %v, attendu [art_test_000]", ids)
	}
}
