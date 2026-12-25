package search

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/meilisearch/meilisearch-go"
)

// TestSearchArticlesLanguageSortAndCategory vérifie que les filtres langue et
// catégorie se combinent en AND et que le tri est transmis à Meilisearch.
func TestSearchArticlesLanguageSortAndCategory(t *testing.T) {
	t.Run("langue normalisée + catégorie + tri récent", func(t *testing.T) {
		var got meilisearch.SearchRequest
		h := &Handler{searcher: stubSearcher{
			resp: &meilisearch.SearchResponse{Hits: dixHits(1), EstimatedTotalHits: 1},
			got:  &got,
		}}
		w := doSearchURL(h, "/search/articles?q=climat&categoryId=cat_1&language=fr-CA&sort=recent")
		if w.Code != http.StatusOK {
			t.Fatalf("code = %d (%s), attendu 200", w.Code, w.Body.String())
		}
		filter, _ := got.Filter.(string)
		if filter != "categoryId = 'cat_1' AND language = 'fr'" {
			t.Fatalf("filtre = %q, attendu catégorie + langue de base", filter)
		}
		if len(got.Sort) != 1 || got.Sort[0] != "createdAt:desc" {
			t.Fatalf("sort = %v, attendu [createdAt:desc]", got.Sort)
		}
	})

	t.Run("tri ancien", func(t *testing.T) {
		var got meilisearch.SearchRequest
		h := &Handler{searcher: stubSearcher{
			resp: &meilisearch.SearchResponse{Hits: dixHits(1), EstimatedTotalHits: 1},
			got:  &got,
		}}
		w := doSearchURL(h, "/search/articles?q=x&sort=oldest")
		if w.Code != http.StatusOK {
			t.Fatalf("code = %d, attendu 200", w.Code)
		}
		if len(got.Sort) != 1 || got.Sort[0] != "createdAt:asc" {
			t.Fatalf("sort = %v, attendu [createdAt:asc]", got.Sort)
		}
	})

	t.Run("langue seule sans langues de lecture (pas de IN)", func(t *testing.T) {
		var got meilisearch.SearchRequest
		h := &Handler{searcher: stubSearcher{
			resp: &meilisearch.SearchResponse{Hits: dixHits(1), EstimatedTotalHits: 1},
			got:  &got,
		}}
		w := doSearchURL(h, "/search/articles?q=x&language=fr")
		if w.Code != http.StatusOK {
			t.Fatalf("code = %d, attendu 200", w.Code)
		}
		filter, _ := got.Filter.(string)
		if filter != "language = 'fr'" {
			t.Fatalf("filtre = %q, attendu filtre langue strict", filter)
		}
		if strings.Contains(filter, "IN [") {
			t.Fatalf("le filtre lecture automatique ne doit pas s'ajouter : %q", filter)
		}
	})

	t.Run("relevance ou absent ne trie pas", func(t *testing.T) {
		for _, url := range []string{"/search/articles?q=x", "/search/articles?q=x&sort=relevance"} {
			var got meilisearch.SearchRequest
			h := &Handler{searcher: stubSearcher{
				resp: &meilisearch.SearchResponse{Hits: dixHits(1), EstimatedTotalHits: 1},
				got:  &got,
			}}
			w := doSearchURL(h, url)
			if w.Code != http.StatusOK {
				t.Fatalf("%s = %d, attendu 200", url, w.Code)
			}
			if len(got.Sort) != 0 {
				t.Fatalf("%s : sort = %v, attendu vide", url, got.Sort)
			}
		}
	})
}

func TestSearchArticlesRejectsInvalidLanguageAndSort(t *testing.T) {
	for _, query := range []string{
		"language=fr!",
		"language=abcd",
		"sort=popular",
	} {
		t.Run(query, func(t *testing.T) {
			h := &Handler{searcher: stubSearcher{err: context.Canceled}}
			w := doSearchURL(h, "/search/articles?q=x&"+query)
			if w.Code != http.StatusBadRequest {
				t.Fatalf("%s = %d (%s), attendu 400", query, w.Code, w.Body.String())
			}
		})
	}
}
