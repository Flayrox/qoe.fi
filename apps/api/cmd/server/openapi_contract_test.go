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

var sdkMethodPattern = regexp.MustCompile(`method:\s*'(GET|POST|PUT|PATCH|DELETE)'`)

// Tous les appels /v1/me écrits dans le SDK ou dans une app (hors tests).
var appMeRoutePattern = regexp.MustCompile("['\x60](/v1/me[^'\x60?\\s]*)")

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
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "packages", "sdk", "src", "client.ts"))
	if err != nil {
		t.Fatalf("lecture de client.ts : %v", err)
	}
	text := string(raw)
	matches := sdkRoutePattern.FindAllStringSubmatchIndex(text, -1)
	checked := 0
	for _, m := range matches {
		path := text[m[2]:m[3]]
		if !strings.HasPrefix(path, "/v1/me") {
			continue
		}
		norm := normalizeRoute(path)
		// Le method: 'X' éventuel est dans le même corps de méthode ; on s'arrête
		// à la méthode publique suivante pour ne pas emprunter celui d'après.
		tail := text[m[1]:]
		if i := strings.Index(tail, "\n  public "); i >= 0 {
			tail = tail[:i]
		}
		method := "GET"
		if mm := sdkMethodPattern.FindStringSubmatch(tail); mm != nil {
			method = mm[1]
		}
		if !spec[method+" "+norm] {
			t.Errorf("client.ts appelle %s %s, absent de docs/openapi/app-api.yaml", method, norm)
		}
		checked++
	}
	if checked < 10 {
		t.Fatalf("trop peu d'appels /v1/me extraits de client.ts (%d) : le motif a changé ?", checked)
	}
	t.Logf("%d appels /v1/me de client.ts documentés", checked)
}

// TestRouter_AppMeCallsExist vérifie que chaque route /v1/me appelée par une
// app ou le SDK existe réellement sur le routeur Go. Le test de parité
// historique ne lit que client.ts ; les Server Actions et les apps appellent
// goFetch directement, et ces routes n'étaient couvertes par aucun test.
func TestRouter_AppMeCallsExist(t *testing.T) {
	root := filepath.Join("..", "..", "..", "..")
	router := map[string]bool{}
	for route := range loadRouterRoutes(t) {
		parts := strings.SplitN(route, " ", 2)
		if len(parts) == 2 {
			router[parts[1]] = true
		}
	}
	seen := map[string]bool{}
	roots := []string{filepath.Join(root, "packages", "sdk", "src"), filepath.Join(root, "apps")}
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
			for _, m := range appMeRoutePattern.FindAllStringSubmatch(string(raw), -1) {
				norm := normalizeRoute(m[1])
				if !strings.HasPrefix(norm, "/v1/me") || strings.HasPrefix(norm, "/v1/media") {
					continue
				}
				seen[norm] = true
			}
			return nil
		})
		if err != nil {
			t.Fatalf("parcours %s : %v", base, err)
		}
	}
	for route := range seen {
		if !router[route] {
			t.Errorf("appel /v1/me sans route Go : %s", route)
		}
	}
	if len(seen) < 10 {
		t.Fatalf("trop peu d'appels /v1/me trouvés dans les apps (%d)", len(seen))
	}
	t.Logf("%d routes /v1/me appelées par les apps/SDK vérifiées", len(seen))
}
