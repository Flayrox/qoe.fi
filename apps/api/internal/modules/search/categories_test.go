package search

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestSearchArticleCategories(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	if _, err := poolTest.Exec(ctx,
		`TRUNCATE TABLE "Category", "Article", "Publisher", "User" CASCADE`); err != nil {
		t.Fatalf("truncate: %v", err)
	}
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "Publisher" (id, type, name, slug, "createdAt", "updatedAt")
		 VALUES ('pub_cat_search', 'PERSONAL', 'Cat Search', 'cat-search', now(), now())`); err != nil {
		t.Fatalf("publisher: %v", err)
	}
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "User" (id, email, username, name, role, "publisherId", "createdAt", "updatedAt")
		 VALUES ('00000000-0000-0000-0000-0000000000c1', 'catsearch@test.dev', 'catsearch', 'Cat Search', 'creator', 'pub_cat_search', now(), now())`); err != nil {
		t.Fatalf("user: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Category" (id, name, slug, "publisherId")
		VALUES ('cat_search_a', 'Alpha', 'alpha', 'pub_cat_search'),
		       ('cat_search_b', 'Beta', 'beta', 'pub_cat_search'),
		       ('cat_search_empty', 'Vide', 'vide', 'pub_cat_search')`); err != nil {
		t.Fatalf("categories: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Article" (id, title, slug, content, published, "publisherId", "authorId", "categoryId", "createdAt", "updatedAt")
		VALUES ('art_search_a1', 'A1', 'a1', '<p>A1</p>', true, 'pub_cat_search', '00000000-0000-0000-0000-0000000000c1', 'cat_search_a', now(), now()),
		       ('art_search_a2', 'A2', 'a2', '<p>A2</p>', true, 'pub_cat_search', '00000000-0000-0000-0000-0000000000c1', 'cat_search_a', now(), now()),
		       ('art_search_b1', 'B1', 'b1', '<p>B1</p>', true, 'pub_cat_search', '00000000-0000-0000-0000-0000000000c1', 'cat_search_b', now(), now()),
		       ('art_search_draft', 'Draft', 'draft', '<p>Draft</p>', false, 'pub_cat_search', '00000000-0000-0000-0000-0000000000c1', 'cat_search_empty', now(), now())`); err != nil {
		t.Fatalf("articles: %v", err)
	}

	h := &Handler{pool: poolTest}
	r := chi.NewRouter()
	h.RegisterPublic(r)
	req := httptest.NewRequest(http.MethodGet, "/search/articles/categories", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("code = %d (%s), attendu 200", w.Code, w.Body.String())
	}
	var out struct {
		Categories []struct {
			ID           string `json:"id"`
			Name         string `json:"name"`
			Slug         string `json:"slug"`
			ArticleCount int    `json:"articleCount"`
		} `json:"categories"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatalf("json invalide: %v", err)
	}
	if len(out.Categories) != 2 {
		t.Fatalf("catégories = %+v, attendu 2 (sans catégorie vide)", out.Categories)
	}
	if out.Categories[0].ID != "cat_search_a" || out.Categories[0].ArticleCount != 2 || out.Categories[0].Name != "Alpha" {
		t.Fatalf("première catégorie = %+v, attendu Alpha/2", out.Categories[0])
	}
	if out.Categories[1].ID != "cat_search_b" || out.Categories[1].ArticleCount != 1 {
		t.Fatalf("seconde catégorie = %+v, attendu Beta/1", out.Categories[1])
	}
}

func TestSearchArticleCategoriesWithoutPool(t *testing.T) {
	h := &Handler{}
	r := chi.NewRouter()
	h.RegisterPublic(r)
	req := httptest.NewRequest(http.MethodGet, "/search/articles/categories", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("code = %d, attendu 200", w.Code)
	}
	var out struct {
		Categories []any `json:"categories"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatalf("json invalide: %v", err)
	}
	if out.Categories == nil || len(out.Categories) != 0 {
		t.Fatalf("categories = %v, attendu []", out.Categories)
	}
}
