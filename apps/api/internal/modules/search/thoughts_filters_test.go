package search

import (
	"context"
	"net/http"
	"strings"
	"testing"

	db "github.com/qoefi/api/internal/database"
)

func TestSearchThoughtsFilters(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	if _, err := poolTest.Exec(ctx, `TRUNCATE TABLE "Post", "User" CASCADE`); err != nil {
		t.Fatalf("truncate: %v", err)
	}
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "User" (id, email, username, name, role, "createdAt", "updatedAt")
		 VALUES ('00000000-0000-0000-0000-0000000000b2', 'filters@test.dev', 'filteruser', 'Filter User', 'user', now(), now())`); err != nil {
		t.Fatalf("user: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Post" (id, content, "authorId", "createdAt", "updatedAt", tags, visibility, "contentVisibility", "isDraft", "likeCount", "repostCount", "replyCount")
		VALUES ('post_filter_1', 'Recherche avancée récente', '00000000-0000-0000-0000-0000000000b2', now() - interval '1 hour', now(), ARRAY['actu','Go'], 'public', 'PUBLIC', false, 0, 0, 0),
		       ('post_filter_2', 'Recherche avancée ancienne', '00000000-0000-0000-0000-0000000000b2', now() - interval '10 days', now(), ARRAY['archive'], 'public', 'PUBLIC', false, 0, 0, 0)`); err != nil {
		t.Fatalf("posts: %v", err)
	}

	svc := NewSemanticService(poolTest)

	// Tag exact, insensible à la casse.
	hits, _, err := svc.SearchThoughts(ctx, "Recherche avancée", 20, 0, "", ThoughtSearchFilter{Tag: "go"})
	if err != nil {
		t.Fatalf("SearchThoughts(tag): %v", err)
	}
	if len(hits) != 1 || hits[0].ID != "post_filter_1" {
		t.Fatalf("tag go = %+v, attendu [post_filter_1]", hits)
	}

	// Tag partiel refusé (filtre exact).
	hits, _, err = svc.SearchThoughts(ctx, "Recherche avancée", 20, 0, "", ThoughtSearchFilter{Tag: "act"})
	if err != nil {
		t.Fatalf("SearchThoughts(tag partiel): %v", err)
	}
	if len(hits) != 0 {
		t.Fatalf("tag partiel = %+v, attendu vide", hits)
	}

	// Fenêtre 7 jours : exclut l'ancienne pensée.
	hits, _, err = svc.SearchThoughts(ctx, "Recherche avancée", 20, 0, "", ThoughtSearchFilter{SinceDays: 7})
	if err != nil {
		t.Fatalf("SearchThoughts(sinceDays): %v", err)
	}
	if len(hits) != 1 || hits[0].ID != "post_filter_1" {
		t.Fatalf("sinceDays=7 = %+v, attendu [post_filter_1]", hits)
	}

	// Fenêtre 30 jours + tag combinés.
	hits, _, err = svc.SearchThoughts(ctx, "Recherche avancée", 20, 0, "", ThoughtSearchFilter{
		Tag: "archive", SinceDays: 30,
	})
	if err != nil {
		t.Fatalf("SearchThoughts(combiné): %v", err)
	}
	if len(hits) != 1 || hits[0].ID != "post_filter_2" {
		t.Fatalf("combiné = %+v, attendu [post_filter_2]", hits)
	}
}

func TestSearchThoughtsFilterParams(t *testing.T) {
	h := &Handler{semantic: &SemanticService{}}
	for _, raw := range []string{
		"q=climat&sinceDays=0",
		"q=climat&sinceDays=366",
		"q=climat&sinceDays=abc",
		"q=climat&tag=" + strings.Repeat("a", 65),
	} {
		w := doThoughtsQuery(h, raw)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("%s = %d (%s), attendu 400", raw, w.Code, w.Body.String())
		}
	}

	var got db.SearchThoughtsParams
	h = &Handler{semantic: &SemanticService{q: fakeQuerier{thoughtsGot: &got}}}
	w := doThoughtsQuery(h, "q=climat&tag=%23Go&sinceDays=7&limit=10")
	if w.Code != http.StatusOK {
		t.Fatalf("filtre valide = %d (%s), attendu 200", w.Code, w.Body.String())
	}
	if got.Column6 != "Go" || got.Column7 != 7 {
		t.Fatalf("paramètres SQL = tag %q / sinceDays %d, attendu Go / 7", got.Column6, got.Column7)
	}
}
