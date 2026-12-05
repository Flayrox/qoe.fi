package main

import (
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"go.yaml.in/yaml/v3"
)

// Le contrat exécutable est le routeur Go ; cette spec est un sous-ensemble
// documenté. Ces tests empêchent les deux dérives qui ont rendu la spec
// inutilisable : documenter une route qui n'existe pas, et laisser les appels
// /v1/me du client SDK hors du contrat.

var httpMethods = map[string]bool{
	"GET": true, "POST": true, "PUT": true, "PATCH": true,
	"DELETE": true, "HEAD": true, "OPTIONS": true,
}

var sdkMethodPattern = regexp.MustCompile("method:\\s*[\"'](GET|POST|PUT|PATCH|DELETE)[\"']")

// Tous les appels /v1/me écrits dans le SDK ou dans une app (hors tests).
var appMeRoutePattern = regexp.MustCompile("['\"\x60](/v1/me[^'\"\x60?\\s]*)")

// isMeRoute évite que /v1/media ou /v1/members passent pour /v1/me.
func isMeRoute(path string) bool {
	return path == "/v1/me" || strings.HasPrefix(path, "/v1/me/")
}

type openAPISpec struct {
	Paths map[string]map[string]any `yaml:"paths"`
}

func loadOpenAPIRoutes(t *testing.T) map[string]bool {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "docs", "openapi", "app-api.yaml"))
	if err != nil {
		t.Fatalf("lecture de la spec OpenAPI : %v", err)
	}
	var doc openAPISpec
	if err := yaml.Unmarshal(raw, &doc); err != nil {
		t.Fatalf("spec OpenAPI illisible : %v", err)
	}
	routes := map[string]bool{}
	for path, item := range doc.Paths {
		for method := range item {
			m := strings.ToUpper(method)
			if !httpMethods[m] {
				continue
			}
			routes[m+" "+normalizeRoute(path)] = true
		}
	}
	if len(routes) < 80 {
		t.Fatalf("trop peu de routes extraites de la spec (%d) : le format a changé ?", len(routes))
	}
	return routes
}

func loadRouterRoutes(t *testing.T) map[string]bool {
	t.Helper()
	r := newRouter(RouterDeps{})
	routes := map[string]bool{}
	if err := chi.Walk(r, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		routes[method+" "+normalizeRoute(route)] = true
		return nil
	}); err != nil {
		t.Fatalf("chi.Walk : %v", err)
	}
	return routes
}

func TestOpenAPI_DocumentedRoutesExist(t *testing.T) {
	spec := loadOpenAPIRoutes(t)
	router := loadRouterRoutes(t)
	for route := range spec {
		if !router[route] {
			t.Errorf("route documentée absente du routeur Go : %s", route)
		}
	}
}

func TestOpenAPI_MeSDKCoverage(t *testing.T) {
	spec := loadOpenAPIRoutes(t)
	calls := collectAppMeCalls(t)
	for route := range calls {
		if !spec[route] {
			t.Errorf("appel %s absent de docs/openapi/app-api.yaml", route)
		}
	}
	paths := meCallPaths(calls)
	if len(calls) < 54 || len(paths) < 46 {
		t.Fatalf("couverture /v1/me incomplète : %d couples sur %d chemins (attendu au moins 54/46)", len(calls), len(paths))
	}
	t.Logf("%d couples méthode/chemin /v1/me appelés par les apps/SDK documentés sur %d chemins", len(calls), len(paths))
}

const (
	minMeOperations = 63
	minMePaths      = 53
)

// TestOpenAPI_MeRouterCoverage ferme l'autre sens du pilote /v1/me : toute
// route servie sous /v1/me doit être documentée. Le test des appels SDK ne
// couvre que ce que les clients appellent ; les routes média (/v1/media-assets)
// sont exclues par isMeRoute.
func TestOpenAPI_MeRouterCoverage(t *testing.T) {
	spec := loadOpenAPIRoutes(t)
	router := loadRouterRoutes(t)
	paths := map[string]bool{}
	operations := map[string]bool{}
	for route := range router {
		i := strings.Index(route, " ")
		if i < 0 || !isMeRoute(route[i+1:]) {
			continue
		}
		operations[route] = true
		paths[route[i+1:]] = true
		if !spec[route] {
			t.Errorf("route /v1/me servie mais absente de docs/openapi/app-api.yaml : %s", route)
		}
	}
	if len(operations) < minMeOperations || len(paths) < minMePaths {
		t.Fatalf("couverture /v1/me incomplète : %d opérations sur %d chemins (attendu au moins %d/%d)",
			len(operations), len(paths), minMeOperations, minMePaths)
	}
	t.Logf("%d opérations /v1/me sur %d chemins servies par le routeur et documentées", len(operations), len(paths))
}

// callMethod extrait le method: 'X' de l'appel qui contient le littéral, en
// s'arrêtant à la parenthèse fermante de cet appel (pas à une fenêtre fixe,
// qui empruntait le method: de l'appel suivant).
func callMethod(text string, start int) string {
	open := strings.LastIndex(text[:start], "(")
	if open < 0 {
		return "GET"
	}
	depth := 0
	for i := open; i < len(text); i++ {
		switch text[i] {
		case '(':
			depth++
		case ')':
			depth--
			if depth == 0 {
				if mm := sdkMethodPattern.FindStringSubmatch(text[open : i+1]); mm != nil {
					return mm[1]
				}
				return "GET"
			}
		}
	}
	return "GET"
}

// collectAppMeCalls parcourt les mêmes racines que la vérification du routeur :
// SDK, auth et chaque app/*/src, hors tests. Le couple méthode/chemin est
// résolu par callMethod pour ne pas confondre un POST avec le GET voisin.
func collectAppMeCalls(t *testing.T) map[string]bool {
	t.Helper()
	root := filepath.Join("..", "..", "..", "..")
	roots := []string{
		filepath.Join(root, "packages", "sdk", "src"),
		filepath.Join(root, "packages", "auth", "src"),
	}
	appsDir := filepath.Join(root, "apps")
	entries, err := os.ReadDir(appsDir)
	if err != nil {
		t.Fatalf("lecture de apps/ : %v", err)
	}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		src := filepath.Join(appsDir, e.Name(), "src")
		if info, statErr := os.Stat(src); statErr == nil && info.IsDir() {
			roots = append(roots, src)
		}
	}
	seen := map[string]bool{}
	for _, base := range roots {
		err := filepath.WalkDir(base, func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			name := d.Name()
			if d.IsDir() {
				switch name {
				case "node_modules", ".next", "dist", "coverage", ".turbo", "test-results":
					return fs.SkipDir
				}
				return nil
			}
			if !strings.HasSuffix(path, ".ts") && !strings.HasSuffix(path, ".tsx") {
				return nil
			}
			if strings.Contains(path, "__tests__") || strings.Contains(path, ".test.") || strings.Contains(path, ".spec.") {
				return nil
			}
			raw, readErr := os.ReadFile(path)
			if readErr != nil {
				return nil
			}
			text := string(raw)
			for _, loc := range appMeRoutePattern.FindAllStringSubmatchIndex(text, -1) {
				norm := normalizeRoute(text[loc[2]:loc[3]])
				if !isMeRoute(norm) {
					continue
				}
				seen[callMethod(text, loc[0])+" "+norm] = true
			}
			return nil
		})
		if err != nil {
			t.Fatalf("parcours %s : %v", base, err)
		}
	}
	return seen
}

func meCallPaths(calls map[string]bool) map[string]bool {
	paths := map[string]bool{}
	for route := range calls {
		if i := strings.Index(route, " "); i >= 0 {
			paths[route[i+1:]] = true
		}
	}
	return paths
}

// TestRouter_AppMeCallsExist vérifie que chaque couple méthode/chemin /v1/me
// appelé par une app ou le SDK existe sur le routeur Go. Le test de parité
// historique ne lit que client.ts ; les Server Actions et les apps appellent
// goFetch directement, et ces routes n'étaient couvertes par aucun test.
func TestRouter_AppMeCallsExist(t *testing.T) {
	router := loadRouterRoutes(t)
	calls := collectAppMeCalls(t)
	for route := range calls {
		if !router[route] {
			t.Errorf("appel /v1/me sans route Go : %s", route)
		}
	}
	paths := meCallPaths(calls)
	if len(calls) < 54 || len(paths) < 46 {
		t.Fatalf("trop peu d'appels /v1/me trouvés dans les apps (%d couples, %d chemins)", len(calls), len(paths))
	}
	t.Logf("%d couples méthode/chemin /v1/me appelés par les apps/SDK vérifiés sur %d chemins", len(calls), len(paths))
}
