package main

import (
	"flag"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/qoefi/api/internal/modules/creator"
	"go.yaml.in/yaml/v3"
)

// apiSurfaceClass décrit à qui une route est destinée, pas seulement qui peut
// l'appeler : une route publique ouverte est montée hors authentification, une
// route du contrat créateurs engage la plateforme auprès de tiers, une route
// interne sert nos propres apps. La distinction est vérifiée par les tests de
// ce fichier et rendue dans docs/openapi/API-SURFACE.md.
type apiSurfaceClass string

const (
	surfacePublic         apiSurfaceClass = "public"
	surfaceCreator        apiSurfaceClass = "creator"
	surfaceInternal       apiSurfaceClass = "internal"
	surfaceAdmin          apiSurfaceClass = "admin"
	surfaceDevtools       apiSurfaceClass = "devtools"
	surfaceInfrastructure apiSurfaceClass = "infrastructure"
)

var apiSurfaceClassOrder = []apiSurfaceClass{
	surfacePublic,
	surfaceCreator,
	surfaceInternal,
	surfaceAdmin,
	surfaceDevtools,
	surfaceInfrastructure,
}

var apiSurfaceClassInfo = map[apiSurfaceClass]struct {
	Title    string
	Audience string
	Auth     string
}{
	surfacePublic: {
		Title:    "API publique ouverte",
		Audience: "Tout venant : lecture de contenu, recherche, profils, pages légales, OAuth, newsletters, suivi anonyme.",
		Auth:     "Anonyme par défaut ; JWT optionnel et Bearer OAuth sur les endpoints qui l'exigent.",
	},
	surfaceCreator: {
		Title:    "API publique — API Créateurs",
		Audience: "Médias et créateurs tiers : publication, catégories, analytics, webhooks, clés API (contrat publié et surface par clé).",
		Auth:     "Clé API `qoe_live_*` ; JWT accepté sur le contrat publié.",
	},
	surfaceInternal: {
		Title:    "API interne — première partie",
		Audience: "Apps qoe.fi (web, mobile, Studio, Tenants) via le SDK et les Server Actions.",
		Auth:     "JWT Supabase (clé API acceptée par `CombinedAuth`, hors contrat).",
	},
	surfaceAdmin: {
		Title:    "Exploitation — console d'administration",
		Audience: "Staff qoe.fi : capacités `adminauthz`, revue et actes lourds.",
		Auth:     "JWT superadmin + capacité, step-up sur les actes sensibles.",
	},
	surfaceDevtools: {
		Title:    "Outillage interne — devtools",
		Audience: "Développement local et exploitation : seeds, simulations, diagnostics.",
		Auth:     "JWT superadmin, ou `x-qoe-internal-secret` quand `DEVTOOLS_DEV_ONLY` est actif.",
	},
	surfaceInfrastructure: {
		Title:    "Infrastructure — sondes, événements, webhooks entrants",
		Audience: "Orchestrateur, métriques, workers internes et fournisseurs (Stripe, Supabase).",
		Auth:     "Variable : anonyme (sondes), secret interne, ou signature du fournisseur.",
	},
}

// apiSurfacePublicRoutes : routes montées hors du groupe protégé (auth
// optionnelle au plus), hors infrastructure et hors exceptions internes.
// Liste exacte, volontairement lisible : un préfixe large classerait une route
// protégée du même arbre comme publique. Chaque entrée est censée produire la
// classe « public » ; TestAPISurfaceClassification le vérifie.
var apiSurfacePublicRoutes = routeSet(`
GET /v1/security/challenge
GET /v1/flags
GET /search/articles
GET /search/articles/categories
GET /search/semantic
GET /search/thoughts
GET /v1/legal
GET /v1/legal/{param}
GET /v1/legal/{param}/versions
POST /v1/legal/cookie-consent
GET /v1/articles/short/{param}
GET /v1/articles/{param}
GET /v1/articles/{param}/comments
GET /v1/articles/{param}/similar
GET /v1/articles/{param}/document
GET /v1/articles/{param}/highlights
GET /v1/email/click/{param}
GET /v1/newsletters/unsubscribe
POST /v1/newsletters/unsubscribe
GET /v1/newsletters/confirm
POST /v1/newsletters/confirm
GET /v1/newsletters/keep
POST /v1/newsletters/keep
POST /v1/support/public/tickets
GET /v1/support/articles
GET /v1/feed/trending
GET /v1/feed/personalized
POST /v1/feed/hydrate
GET /v1/home/feed
GET /v1/posts/{param}/thread
GET /v1/posts/{param}/replies
GET /v1/users/{param}/replies
GET /v1/users/{param}/posts
GET /v1/users/{param}/articles
GET /v1/feed/articles
GET /v1/seo/sitemap-articles
GET /v1/posts/{param}
GET /v1/posts/{param}/likes
GET /v1/posts/{param}/reposts
GET /v1/posts/{param}/quotes
GET /v1/posts/{param}/can-reply
GET /v1/seo/sitemap-thoughts
GET /v1/home/config
GET /v1/home/announcement
GET /v1/home/trends
GET /v1/home/promos
GET /v1/home/onboarding
GET /v1/home/suggested-creators
GET /v1/home/semantic-trends
POST /v1/home/subscribe
GET /v1/placements
POST /v1/placements/{param}/dismiss
GET /v1/discover
GET /v1/settings/subdomain/check
GET /v1/users/search
GET /v1/auth/registration-status
GET /v1/users/{param}
GET /v1/users/{param}/followers
GET /v1/users/{param}/following
POST /v1/publishers/{param}/subscribe
GET /v1/publishers/{param}/profile
POST /v1/publications/{param}/subscribe
GET /v1/publications/{param}/profile
OPTIONS /v1/publications/{param}/subscribe
OPTIONS /v1/publishers/{param}/subscribe
GET /v1/publishers/by-domain/{param}
GET /v1/publishers/by-domain/{param}/article/{param}
GET /v1/publishers/by-domain/{param}/recommendations
GET /.well-known/openid-configuration
GET /.well-known/jwks.json
POST /v1/oauth/introspect
POST /v1/oauth/revoke
GET /v1/oauth/userinfo
POST /v1/oauth/userinfo
POST /v1/oauth/token
GET /v1/features/unsubscribe
POST /v1/features/unsubscribe
POST /v1/tracking/reading-session
POST /v1/tracking/feed-impression
GET /v1/billing/tiers
`)

// apiSurfaceInternalOverrides : montées hors du groupe protégé mais dont le
// handler exige un utilisateur (401 sans JWT). Les classer « publiques »
// laisserait croire qu'elles sont appelables anonymement.
var apiSurfaceInternalOverrides = routeSet(`
GET /v1/posts/drafts
POST /v1/feed/show-less
POST /v1/feed/show-more
`)

// apiSurfaceCreatorKeyRoutes est dérivée du routeur réel de RegisterAPIKey :
// c'est la seule liste qui décide ce qu'une clé `qoe_live_*` peut appeler.
// Maintenue à la main, elle laissait une nouvelle route passer sous le radar du
// contrat ; ici, l'oublier fait échouer TestAPISurfaceCreatorKeyRoutesDocumented.
var apiSurfaceCreatorKeyRoutes = creatorRoutes(func(h *creator.Handler, r chi.Router) {
	h.RegisterAPIKey(r)
})

// apiSurfaceCreatorProtectedRoutes : routes `/v1/creator/*` servies par
// CombinedAuth (JWT ou clé). Elles ne sont pas réservées aux clés, mais rester
// documentables dans le contrat créateur n'est pas un mensonge pour autant.
var apiSurfaceCreatorProtectedRoutes = creatorRoutes(func(h *creator.Handler, r chi.Router) {
	h.RegisterProtected(r, func(string) func(http.Handler) http.Handler {
		return func(next http.Handler) http.Handler { return next }
	})
})

// creatorRoutes enregistre les routes d'un Handler créateur sans base : les
// handlers ne sont jamais exécutés, seule la table de routage est lue.
func creatorRoutes(register func(*creator.Handler, chi.Router)) map[string]bool {
	r := chi.NewRouter()
	register(creator.NewHandler(nil, nil, ""), r)
	set := map[string]bool{}
	_ = chi.Walk(r, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		set[method+" "+normalizeRoute(route)] = true
		return nil
	})
	return set
}

// apiSurfaceInfraAuth porte la seule information que la classe ne donne pas :
// le mode d'accès exact des routes d'infrastructure.
var apiSurfaceInfraAuth = map[string]string{
	"GET /healthz":          "anonyme",
	"GET /health":           "anonyme",
	"GET /livez":            "anonyme",
	"GET /readyz":           "anonyme",
	"GET /metrics":          "secret interne (`x-qoe-internal-secret`)",
	"GET /internal/tls-ask": "anonyme (ACME)",
	"POST /internal/events/article-published":  "secret interne (`x-qoe-internal-secret`)",
	"POST /internal/events/subscriber-created": "secret interne (`x-qoe-internal-secret`)",
	"POST /internal/events/mail-events":        "secret interne (`x-qoe-internal-secret`)",
	"POST /internal/events/resend-webhook":     "signature Svix (webhook Resend)",
	"POST /v1/webhooks/stripe":                 "signature Stripe",
	"POST /v1/webhooks/supabase":               "signature Supabase",
}

// apiSurfacePublicAuth documente les routes publiques dont l'accès n'est pas
// « anonyme » au sens strict (OAuth).
var apiSurfacePublicAuth = map[string]string{
	"POST /v1/oauth/token":      "client OAuth (PKCE)",
	"POST /v1/oauth/introspect": "authentification client OAuth",
	"POST /v1/oauth/revoke":     "authentification client OAuth",
	"GET /v1/oauth/userinfo":    "Bearer OAuth (`openid`)",
	"POST /v1/oauth/userinfo":   "Bearer OAuth (`openid`)",
}

type apiSurfaceEntry struct {
	Method   string
	Path     string
	Key      string
	Class    apiSurfaceClass
	Auth     string
	Contract string
}

type openAPIOperation struct {
	Key         string
	OperationID string
	Summary     string
	Planned     bool
	Open        bool // security: [] explicite
}

func routeSet(raw string) map[string]bool {
	set := map[string]bool{}
	for _, line := range strings.Split(raw, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		method, path, ok := strings.Cut(line, " ")
		if !ok || !httpMethods[method] {
			panic("route de surface invalide : " + line)
		}
		set[method+" "+normalizeRoute(path)] = true
	}
	return set
}

func openAPISpecFile(name string) string {
	return filepath.Join("..", "..", "..", "..", "docs", "openapi", name)
}

// loadOpenAPIOperations lit les opérations d'une spec et conserve ce qui sert
// au répertoire : le résumé, le marqueur de cible non servie et la présence
// d'un `security: []` explicite.
func loadOpenAPIOperations(t *testing.T, name string) map[string]openAPIOperation {
	t.Helper()
	raw, err := os.ReadFile(openAPISpecFile(name))
	if err != nil {
		t.Fatalf("lecture de %s : %v", name, err)
	}
	var doc struct {
		Paths map[string]map[string]any `yaml:"paths"`
	}
	if err := yaml.Unmarshal(raw, &doc); err != nil {
		t.Fatalf("%s illisible : %v", name, err)
	}
	ops := map[string]openAPIOperation{}
	for path, item := range doc.Paths {
		for method, value := range item {
			m := strings.ToUpper(method)
			if !httpMethods[m] {
				continue
			}
			fields, ok := value.(map[string]any)
			if !ok {
				continue
			}
			key := m + " " + normalizeRoute(path)
			op := openAPIOperation{Key: key}
			if summary, ok := fields["summary"].(string); ok {
				op.Summary = summary
			}
			if id, ok := fields["operationId"].(string); ok {
				op.OperationID = id
			}
			op.Planned = fields["x-implementation"] == "planned"
			if security, exists := fields["security"]; exists {
				if list, ok := security.([]any); ok && len(list) == 0 {
					op.Open = true
				}
			}
			ops[key] = op
		}
	}
	if len(ops) < 30 {
		t.Fatalf("%s : trop peu d'opérations lues (%d)", name, len(ops))
	}
	return ops
}

// classifyAPIRoute applique l'ordre de priorité suivant : infrastructure,
// exploitation, outillage, exceptions internes, routes publiques, surface par
// clé API, contrat créateurs, puis interne par défaut. L'ordre est testé : une
// route publique qui deviendrait interne par accident ferait échouer les
// seuils de TestAPISurfaceClassification.
func classifyAPIRoute(key string, creatorContract map[string]openAPIOperation) apiSurfaceClass {
	switch {
	case strings.HasPrefix(key, "GET /healthz"), strings.HasPrefix(key, "GET /health"),
		strings.HasPrefix(key, "GET /livez"), strings.HasPrefix(key, "GET /readyz"),
		strings.HasPrefix(key, "GET /metrics"), strings.Contains(key, " /internal/"),
		strings.HasPrefix(key, "POST /v1/webhooks/stripe"), strings.HasPrefix(key, "POST /v1/webhooks/supabase"):
		return surfaceInfrastructure
	case strings.Contains(key, " /v1/admin/"):
		return surfaceAdmin
	case strings.Contains(key, " /v1/devtools/"):
		return surfaceDevtools
	case apiSurfaceInternalOverrides[key]:
		return surfaceInternal
	case apiSurfacePublicRoutes[key]:
		return surfacePublic
	case apiSurfaceCreatorKeyRoutes[key]:
		return surfaceCreator
	case creatorContract[key].Key != "":
		return surfaceCreator
	default:
		return surfaceInternal
	}
}

func apiSurfaceAuthFor(class apiSurfaceClass, key string, creatorKey bool) string {
	switch class {
	case surfaceInfrastructure:
		return apiSurfaceInfraAuth[key]
	case surfacePublic:
		if auth, ok := apiSurfacePublicAuth[key]; ok {
			return auth
		}
		return "anonyme (JWT optionnel)"
	case surfaceCreator:
		if creatorKey {
			return "clé API `qoe_live_*`"
		}
		return "JWT ou clé API"
	case surfaceAdmin:
		return "JWT superadmin (capacité)"
	case surfaceDevtools:
		return "JWT superadmin ou secret interne (dev)"
	default:
		return "JWT ou clé API"
	}
}

func apiSurfaceContractLabel(key string, app, creators map[string]openAPIOperation) string {
	_, inApp := app[key]
	_, inCreators := creators[key]
	switch {
	case inApp && inCreators:
		return "app + créateurs"
	case inApp:
		return "app"
	case inCreators:
		return "créateurs"
	default:
		return "—"
	}
}

func collectAPISurface(t *testing.T, app, creators map[string]openAPIOperation) []apiSurfaceEntry {
	t.Helper()
	r := newRouter(RouterDeps{})
	byKey := map[string]apiSurfaceEntry{}
	err := chi.Walk(r, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		key := method + " " + normalizeRoute(route)
		if _, seen := byKey[key]; seen {
			return nil
		}
		class := classifyAPIRoute(key, creators)
		_, creatorKey := apiSurfaceCreatorKeyRoutes[key]
		byKey[key] = apiSurfaceEntry{
			Method:   method,
			Path:     route,
			Key:      key,
			Class:    class,
			Auth:     apiSurfaceAuthFor(class, key, creatorKey),
			Contract: apiSurfaceContractLabel(key, app, creators),
		}
		return nil
	})
	if err != nil {
		t.Fatalf("chi.Walk : %v", err)
	}
	out := make([]apiSurfaceEntry, 0, len(byKey))
	for _, entry := range byKey {
		out = append(out, entry)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Key == out[j].Key {
			return out[i].Path < out[j].Path
		}
		return out[i].Key < out[j].Key
	})
	return out
}

func renderAPISurface(t *testing.T, entries []apiSurfaceEntry, creators map[string]openAPIOperation) string {
	t.Helper()

	byClass := map[apiSurfaceClass][]apiSurfaceEntry{}
	pathSets := map[apiSurfaceClass]map[string]bool{}
	documented := map[apiSurfaceClass]int{}
	undocumented := map[apiSurfaceClass]int{}
	for _, entry := range entries {
		byClass[entry.Class] = append(byClass[entry.Class], entry)
		if pathSets[entry.Class] == nil {
			pathSets[entry.Class] = map[string]bool{}
		}
		pathSets[entry.Class][normalizeRoute(entry.Path)] = true
		if entry.Contract == "—" {
			undocumented[entry.Class]++
		} else {
			documented[entry.Class]++
		}
	}

	var b strings.Builder
	b.WriteString("# Répertoire de la surface API\n\n")
	b.WriteString("> **Fichier généré.** Le routeur Go fait foi ; ce répertoire le classe route par route.\n")
	b.WriteString("> Régénérer après tout ajout ou retrait de route :\n")
	b.WriteString("> `cd apps/api && go test ./cmd/server -run TestAPISurfaceInventory -update-api-surface`.\n")
	b.WriteString("> Le test échoue si le fichier diverge du routeur.\n\n")
	b.WriteString("Deux contrats OpenAPI décrivent une partie de cette surface : `app-api.yaml` (API App, ")
	b.WriteString("consommée par nos apps) et `creators-api.yaml` (API Créateurs, contrat public destiné aux tiers). ")
	b.WriteString("Ce répertoire est exhaustif : il contient toutes les opérations servies, y compris celles qu'aucun ")
	b.WriteString("contrat ne couvre encore.\n\n")

	b.WriteString("## Comment lire les classes\n\n")
	b.WriteString("| Classe | Public visé | Accès |\n| --- | --- | --- |\n")
	for _, class := range apiSurfaceClassOrder {
		info := apiSurfaceClassInfo[class]
		fmt.Fprintf(&b, "| **%s** | %s | %s |\n", info.Title, info.Audience, info.Auth)
	}
	b.WriteString("\nUne route du contrat créateurs reste classée « publique » quand elle est aussi ouverte aux ")
	b.WriteString("visiteurs anonymes : la colonne **Contrat** dit si elle est publiée dans une spec, la classe dit ")
	b.WriteString("à qui elle s'adresse.\n\n")

	b.WriteString("## Chiffres\n\n")
	b.WriteString("| Classe | Opérations | Chemins | Documentées | Hors contrat |\n| --- | ---: | ---: | ---: | ---: |\n")
	totalOps, totalDocs, totalUndoc := 0, 0, 0
	for _, class := range apiSurfaceClassOrder {
		ops := len(byClass[class])
		totalOps += ops
		totalDocs += documented[class]
		totalUndoc += undocumented[class]
		fmt.Fprintf(&b, "| %s | %d | %d | %d | %d |\n",
			apiSurfaceClassInfo[class].Title, ops, len(pathSets[class]), documented[class], undocumented[class])
	}
	fmt.Fprintf(&b, "| **Total** | **%d** | — | **%d** | **%d** |\n\n", totalOps, totalDocs, totalUndoc)

	for _, class := range apiSurfaceClassOrder {
		info := apiSurfaceClassInfo[class]
		fmt.Fprintf(&b, "## %s (%d opérations)\n\n", info.Title, len(byClass[class]))
		if class == surfaceCreator {
			var horsContrat []apiSurfaceEntry
			for _, entry := range byClass[class] {
				if entry.Contract == "—" {
					horsContrat = append(horsContrat, entry)
				}
			}
			if len(horsContrat) > 0 {
				b.WriteString(fmt.Sprintf("**%d opération(s) servie(s) par clé API sans contrat publié** : elles fonctionnent, ", len(horsContrat)))
				b.WriteString("mais un tiers ne peut pas les découvrir dans `creators-api.yaml`. Voir le tableau ci-dessous ")
				b.WriteString("(colonne Contrat = —).\n\n")
			}
		}
		b.WriteString("| Méthode | Chemin | Accès | Contrat |\n| --- | --- | --- | --- |\n")
		for _, entry := range byClass[class] {
			fmt.Fprintf(&b, "| `%s` | `%s` | %s | %s |\n", entry.Method, entry.Path, entry.Auth, entry.Contract)
		}
		b.WriteString("\n")
	}

	// Contrat public non servi : une cible doit être marquée `x-implementation:
	// planned` dans la spec, sinon TestAPISurfaceCreatorContract échoue.
	served := map[string]bool{}
	for _, entry := range entries {
		served[entry.Key] = true
	}
	var missing []openAPIOperation
	for key, op := range creators {
		if !served[key] {
			missing = append(missing, op)
		}
	}
	sort.Slice(missing, func(i, j int) bool { return missing[i].Key < missing[j].Key })
	b.WriteString("## Contrat créateurs non servi\n\n")
	if len(missing) == 0 {
		b.WriteString("Aucune opération : toutes les routes de `creators-api.yaml` existent sur le routeur.\n")
	} else {
		b.WriteString("| Opération | État | Résumé |\n| --- | --- | --- |\n")
		for _, op := range missing {
			state := "**non marquée** (dérive)"
			if op.Planned {
				state = "cible planifiée (`x-implementation: planned`)"
			}
			fmt.Fprintf(&b, "| `%s` | %s | %s |\n", op.Key, state, op.Summary)
		}
	}
	b.WriteString("\n## Ce que ce répertoire ne prouve pas\n\n")
	b.WriteString("- Il inventorie les routes **enregistrées**, pas les paramètres, les corps ni les schémas : ")
	b.WriteString("une route peut être listée et rester mal décrite dans une spec.\n")
	b.WriteString("- Les statuts et les corps restent ceux des handlers Go ; les tests de contrat OpenAPI ne ")
	b.WriteString("couvrent que les chemins, méthodes, operationIds et la frontière d'authentification.\n")
	return b.String()
}

func firstDifference(want, got string) string {
	limit := len(want)
	if len(got) < limit {
		limit = len(got)
	}
	for i := 0; i < limit; i++ {
		if want[i] != got[i] {
			start := i - 120
			if start < 0 {
				start = 0
			}
			end := i + 160
			if end > limit {
				end = limit
			}
			return fmt.Sprintf("premier écart à l'octet %d :\nattendu : %q\nobtenu  : %q", i, want[start:end], got[start:end])
		}
	}
	if len(want) != len(got) {
		return fmt.Sprintf("longueurs différentes : attendu %d octets, obtenu %d", len(want), len(got))
	}
	return ""
}

var updateAPISurface = flag.Bool("update-api-surface", false, "régénère docs/openapi/API-SURFACE.md")

func TestAPISurfaceInventory(t *testing.T) {
	app := loadOpenAPIOperations(t, "app-api.yaml")
	creators := loadOpenAPIOperations(t, "creators-api.yaml")
	entries := collectAPISurface(t, app, creators)
	got := renderAPISurface(t, entries, creators)

	path := filepath.Join("..", "..", "..", "..", "docs", "openapi", "API-SURFACE.md")
	if *updateAPISurface {
		if err := os.WriteFile(path, []byte(got), 0o644); err != nil {
			t.Fatalf("écriture de %s : %v", path, err)
		}
		t.Logf("répertoire écrit : %s (%d opérations)", path, len(entries))
		return
	}
	want, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("lecture de %s : %v (lancer avec -update-api-surface)", path, err)
	}
	if string(want) != got {
		t.Fatalf("docs/openapi/API-SURFACE.md diverge du routeur ; régénérer avec -update-api-surface\n%s",
			firstDifference(string(want), got))
	}
}

// TestAPISurfaceClassification vérifie que la classification ne peut pas
// dériver silencieusement : chaque littéral doit exister ET produire la classe
// attendue, et chaque classe garde un plancher. Sans cela, une faute de frappe
// dans la liste publique ferait basculer des dizaines de routes en « interne »
// sans rien casser.
func TestAPISurfaceClassification(t *testing.T) {
	router := loadRouterRoutes(t)
	creatorsForClass := loadOpenAPIOperations(t, "creators-api.yaml")
	for name, tc := range map[string]struct {
		set  map[string]bool
		want apiSurfaceClass
	}{
		"publiques":        {apiSurfacePublicRoutes, surfacePublic},
		"internes (garde)": {apiSurfaceInternalOverrides, surfaceInternal},
		"clé API créateur": {apiSurfaceCreatorKeyRoutes, surfaceCreator},
	} {
		for route := range tc.set {
			if !router[route] {
				t.Errorf("route %s classée %s mais absente du routeur", route, name)
				continue
			}
			if got := classifyAPIRoute(route, creatorsForClass); got != tc.want {
				t.Errorf("route %s listée %s mais classée %s", route, name, got)
			}
		}
	}
	for route := range apiSurfaceInfraAuth {
		if !router[route] {
			t.Errorf("route d'infrastructure %s absente du routeur", route)
			continue
		}
		if got := classifyAPIRoute(route, creatorsForClass); got != surfaceInfrastructure {
			t.Errorf("route %s listée infrastructure mais classée %s", route, got)
		}
	}

	creators := loadOpenAPIOperations(t, "creators-api.yaml")
	counts := map[apiSurfaceClass]int{}
	for route := range router {
		class := classifyAPIRoute(route, creators)
		counts[class]++
		if class == surfaceInfrastructure {
			if _, ok := apiSurfaceInfraAuth[route]; !ok {
				t.Errorf("route d'infrastructure %s sans mode d'accès dans apiSurfaceInfraAuth", route)
			}
		}
	}

	// Ancres : les cinq frontières qui comptent, vérifiées sur des routes
	// stables. Un changement de préfixe qui les ferait basculer est un défaut,
	// pas un ajustement de seuil.
	anchors := map[string]apiSurfaceClass{
		"GET /healthz":                     surfaceInfrastructure,
		"POST /v1/webhooks/stripe":         surfaceInfrastructure,
		"GET /v1/home/config":              surfacePublic,
		"GET /v1/articles/{param}":         surfacePublic,
		"GET /v1/feed":                     surfaceInternal,
		"GET /v1/admin/dashboard":          surfaceAdmin,
		"GET /v1/devtools/data":            surfaceDevtools,
		"POST /v1/creator/articles":        surfaceCreator,
		"GET /v1/settings/subdomain/check": surfacePublic,
	}
	for route, want := range anchors {
		if got := classifyAPIRoute(route, creators); got != want {
			t.Errorf("ancre %s classée %s, attendu %s", route, got, want)
		}
	}
	minimum := map[apiSurfaceClass]int{
		surfacePublic:         75,
		surfaceCreator:        45,
		surfaceInternal:       200,
		surfaceAdmin:          150,
		surfaceDevtools:       13,
		surfaceInfrastructure: 10,
	}
	for class, min := range minimum {
		if counts[class] < min {
			t.Errorf("classe %s : %d opérations, plancher %d — la classification a dérivé", class, counts[class], min)
		}
		t.Logf("%s : %d opérations", class, counts[class])
	}
	if total := len(router); total < 530 {
		t.Fatalf("routeur : %d opérations, attendu au moins 530", total)
	}
}

// TestAPISurfaceCreatorContract empêche les deux dérives du contrat public :
// documenter une route qui n'existe pas sans le dire, et laisser un marqueur
// « planned » sur une route désormais servie.
func TestAPISurfaceCreatorContract(t *testing.T) {
	router := loadRouterRoutes(t)
	creators := loadOpenAPIOperations(t, "creators-api.yaml")
	for key, op := range creators {
		served := router[key]
		switch {
		case served && op.Planned:
			t.Errorf("%s est servie mais encore marquée x-implementation: planned", key)
		case !served && !op.Planned:
			t.Errorf("%s est documentée dans creators-api.yaml mais absente du routeur (marquer x-implementation: planned si c'est une cible)", key)
		}
	}
}

// TestAPISurfaceCreatorKeyRoutesDocumented ferme la lacune qui a laissé 18
// routes hors contrat : toute route montée derrière APIKeyAuth doit figurer
// dans creators-api.yaml, et toute opération /v1/creator/* documentée doit
// appartenir à cette surface (documenter une route JWT comme contrat
// créateur serait un mensonge au tiers). Le garde est bidirectionnel.
func TestAPISurfaceCreatorKeyRoutesDocumented(t *testing.T) {
	creators := loadOpenAPIOperations(t, "creators-api.yaml")
	for route := range apiSurfaceCreatorKeyRoutes {
		if _, ok := creators[route]; !ok {
			t.Errorf("%s est servie par clé API mais absente de creators-api.yaml", route)
		}
	}
	for key := range creators {
		if !strings.Contains(key, " /v1/creator/") {
			continue
		}
		if !apiSurfaceCreatorKeyRoutes[key] && !apiSurfaceCreatorProtectedRoutes[key] {
			t.Errorf("%s documentée dans le contrat créateur mais absente de la surface servie (clé ou CombinedAuth)", key)
		}
	}
}

// apiPublicAuthExceptions : routes classées publiques (aucune session requise)
// mais qui exigent un Bearer OAuth à elles seules. Elles documentent leur
// sécurité explicitement, donc `security: []` serait faux.
var apiPublicAuthExceptions = map[string]bool{
	"GET /v1/oauth/userinfo":  true,
	"POST /v1/oauth/userinfo": true,
}

// TestAPISurfacePublicDocumentedAsOpen vérifie la frontière dans les deux
// sens : une opération documentée `security: []` doit être publiquement
// servie, et une opération publique documentée doit déclarer `security: []`
// (sauf les endpoints OAuth qui exigent un Bearer). C'est ce second sens qui
// manquait : quatre routes publiques du contrat créateurs héritaient de
// l'apiKeyAuth global.
func TestAPISurfacePublicDocumentedAsOpen(t *testing.T) {
	creators := loadOpenAPIOperations(t, "creators-api.yaml")
	for _, name := range []string{"app-api.yaml", "creators-api.yaml"} {
		for key, op := range loadOpenAPIOperations(t, name) {
			class := classifyAPIRoute(key, creators)
			switch {
			case op.Open && class != surfacePublic && class != surfaceInfrastructure:
				t.Errorf("%s : %s documentée security: [] mais classée %s", name, key, class)
			case !op.Open && class == surfacePublic && !apiPublicAuthExceptions[key]:
				t.Errorf("%s : %s classée publique mais sans security: [] explicite", name, key)
			}
		}
	}
}

// TestOpenAPI_NoNullable interdit le retour de `nullable`, propriété Swagger
// 2.0 qui invalide une spec OpenAPI 3.1 : une valeur nullable s'écrit
// `type: [string, 'null']` (JSON Schema 2020-12).
func TestOpenAPI_NoNullable(t *testing.T) {
	nullable := regexp.MustCompile(`(?m)^\s*nullable\s*:`)
	for _, name := range []string{"app-api.yaml", "creators-api.yaml"} {
		raw, err := os.ReadFile(openAPISpecFile(name))
		if err != nil {
			t.Fatalf("lecture de %s : %v", name, err)
		}
		if match := nullable.FindString(string(raw)); match != "" {
			t.Errorf("%s contient %q (invalide en OpenAPI 3.1 ; utiliser type: [T, 'null'])", name, strings.TrimSpace(match))
		}
	}
}

// TestOpenAPI_ResponseDescriptions exige une description sur chaque réponse
// littérale : un client généré affiche ce texte, et Redocly refuse la spec
// sans lui. Un `$ref` vers components/responses porte déjà sa description.
func TestOpenAPI_ResponseDescriptions(t *testing.T) {
	for _, name := range []string{"app-api.yaml", "creators-api.yaml"} {
		doc := loadOpenAPIDocument(t, name)
		paths, _ := doc["paths"].(map[string]any)
		for path, rawItem := range paths {
			item, _ := rawItem.(map[string]any)
			for method, rawOp := range item {
				if !httpMethods[strings.ToUpper(method)] {
					continue
				}
				op, _ := rawOp.(map[string]any)
				responses, _ := op["responses"].(map[string]any)
				for code, rawResp := range responses {
					resp, _ := rawResp.(map[string]any)
					if resp == nil {
						continue
					}
					if _, ref := resp["$ref"]; ref {
						continue
					}
					if desc, _ := resp["description"].(string); strings.TrimSpace(desc) == "" {
						t.Errorf("%s : %s %s réponse %s sans description", name, strings.ToUpper(method), path, code)
					}
				}
			}
		}
	}
}

// TestOpenAPI_PathTemplates garde deux règles structurelles : pas de slash
// final (le routeur Go ne le sert pas) et pas deux templates identiques à
// noms de paramètres près (OpenAPI l'interdit ; défaut déjà vu avec
// /v1/articles/{slug} et /v1/articles/{id}).
//
// Les collisions littéral/paramètre (comments/by-id face à {id}) ne sont pas
// testables ici sans décision produit : voir
// docs/PRODUCT-DECISIONS-OPEN.md#chemins-ambigus-redocly.
func TestOpenAPI_PathTemplates(t *testing.T) {
	template := regexp.MustCompile(`\{[^}]+\}`)
	for _, name := range []string{"app-api.yaml", "creators-api.yaml"} {
		doc := loadOpenAPIDocument(t, name)
		paths, _ := doc["paths"].(map[string]any)
		seen := map[string]string{}
		for path := range paths {
			if path != "/" && strings.HasSuffix(path, "/") {
				t.Errorf("%s : chemin %q avec slash final", name, path)
			}
			normalized := template.ReplaceAllString(path, "{}")
			if previous, ok := seen[normalized]; ok {
				t.Errorf("%s : chemins identiques à noms de paramètres près : %q et %q", name, previous, path)
				continue
			}
			seen[normalized] = path
		}
	}
}

// TestOpenAPI_OperationIDs exige un identifiant stable et unique par opération :
// sans lui, aucun client ne peut être généré depuis la spec.
func TestOpenAPI_OperationIDs(t *testing.T) {
	for _, name := range []string{"app-api.yaml", "creators-api.yaml"} {
		seen := map[string]string{}
		for key, op := range loadOpenAPIOperations(t, name) {
			if op.OperationID == "" {
				t.Errorf("%s : %s sans operationId", name, key)
				continue
			}
			if previous, ok := seen[op.OperationID]; ok {
				t.Errorf("%s : operationId %q réutilisé par %s et %s", name, op.OperationID, previous, key)
			}
			seen[op.OperationID] = key
		}
	}
}

// TestOpenAPI_NoLegacyPublicationID interdit le retour des noms supprimés par
// la migration 00081 : les handlers Go ne lisent plus que `publisherId`, et un
// client qui suit l'ancien nom reçoit 400 ou ne trouve aucun champ.
func TestOpenAPI_NoLegacyPublicationID(t *testing.T) {
	legacyKeys := regexp.MustCompile(`(?m)^\s+publication[A-Za-z]*:`)
	for _, name := range []string{"app-api.yaml", "creators-api.yaml"} {
		raw, err := os.ReadFile(openAPISpecFile(name))
		if err != nil {
			t.Fatalf("lecture de %s : %v", name, err)
		}
		if strings.Contains(string(raw), "publicationId") {
			t.Errorf("%s contient encore publicationId (renommé publisherId par la migration 00081)", name)
		}
		if match := legacyKeys.FindString(string(raw)); match != "" {
			t.Errorf("%s contient encore la clé %q (les handlers émettent publisher*)", name, strings.TrimSpace(match))
		}
	}
}

func loadOpenAPIDocument(t *testing.T, name string) map[string]any {
	t.Helper()
	raw, err := os.ReadFile(openAPISpecFile(name))
	if err != nil {
		t.Fatalf("lecture de %s : %v", name, err)
	}
	var doc map[string]any
	if err := yaml.Unmarshal(raw, &doc); err != nil {
		t.Fatalf("%s illisible : %v", name, err)
	}
	return doc
}

func resolveOpenAPISchema(doc map[string]any, schema any) map[string]any {
	obj, ok := schema.(map[string]any)
	if !ok {
		return nil
	}
	ref, ok := obj["$ref"].(string)
	if !ok {
		return obj
	}
	const prefix = "#/components/schemas/"
	if !strings.HasPrefix(ref, prefix) {
		return nil
	}
	components, _ := doc["components"].(map[string]any)
	schemas, _ := components["schemas"].(map[string]any)
	return resolveOpenAPISchema(doc, schemas[strings.TrimPrefix(ref, prefix)])
}

// TestOpenAPI_ArticleCommentsArePaged garde la forme réelle du handler :
// ListCommentsPage rend {items, nextCursor, hasMore, totalCount}, pas un
// tableau nu, et lit cursor/limit.
func TestOpenAPI_ArticleCommentsArePaged(t *testing.T) {
	for _, name := range []string{"app-api.yaml", "creators-api.yaml"} {
		doc := loadOpenAPIDocument(t, name)
		paths, _ := doc["paths"].(map[string]any)
		pathItem, _ := paths["/v1/articles/{id}/comments"].(map[string]any)
		get, _ := pathItem["get"].(map[string]any)
		if get == nil {
			t.Errorf("%s : GET /v1/articles/{id}/comments introuvable", name)
			continue
		}
		responses, _ := get["responses"].(map[string]any)
		ok, _ := responses["200"].(map[string]any)
		content, _ := ok["content"].(map[string]any)
		media, _ := content["application/json"].(map[string]any)
		schema := resolveOpenAPISchema(doc, media["schema"])
		props, _ := schema["properties"].(map[string]any)
		for _, field := range []string{"items", "nextCursor", "hasMore", "totalCount"} {
			if _, exists := props[field]; !exists {
				t.Errorf("%s : page de commentaires sans %q", name, field)
			}
		}
		items := resolveOpenAPISchema(doc, props["items"])
		if items["type"] != "array" {
			t.Errorf("%s : items de commentaires n'est pas un tableau", name)
		}
		item := resolveOpenAPISchema(doc, items["items"])
		itemProps, _ := item["properties"].(map[string]any)
		for _, field := range []string{"parentId", "tombstone", "replyCount", "likeCount", "author"} {
			if _, exists := itemProps[field]; !exists {
				t.Errorf("%s : item de commentaire sans %q (shape ReplyItem)", name, field)
			}
		}
		params, _ := get["parameters"].([]any)
		names := map[string]bool{}
		for _, raw := range params {
			if p, ok := raw.(map[string]any); ok {
				if n, ok := p["name"].(string); ok {
					names[n] = true
				}
			}
		}
		for _, want := range []string{"cursor", "limit"} {
			if !names[want] {
				t.Errorf("%s : paramètre %q absent de la page de commentaires", name, want)
			}
		}
	}
}

// TestOpenAPI_CreatorArticleBySlugShape garde le mode clé API : le handler
// renvoie {data: CreatorItem}, documenté par ArticleItem, jamais Article.
func TestOpenAPI_CreatorArticleBySlugShape(t *testing.T) {
	doc := loadOpenAPIDocument(t, "creators-api.yaml")
	paths, _ := doc["paths"].(map[string]any)
	pathItem, _ := paths["/v1/articles/{idOrSlug}"].(map[string]any)
	get, _ := pathItem["get"].(map[string]any)
	responses, _ := get["responses"].(map[string]any)
	ok, _ := responses["200"].(map[string]any)
	content, _ := ok["content"].(map[string]any)
	media, _ := content["application/json"].(map[string]any)
	schema, _ := media["schema"].(map[string]any)
	props, _ := schema["properties"].(map[string]any)
	data, _ := props["data"].(map[string]any)
	if data["$ref"] != "#/components/schemas/ArticleItem" {
		t.Errorf("creators-api.yaml : GET /v1/articles/{slug} doit rendre data: ArticleItem, obtenu %v", data["$ref"])
	}
}

// TestOpenAPI_ArticlePublicShape garde les champs dénormalisés de PublisherInfo
// et AuthorInfo que la page article rend réellement.
func TestOpenAPI_ArticlePublicShape(t *testing.T) {
	doc := loadOpenAPIDocument(t, "app-api.yaml")
	components, _ := doc["components"].(map[string]any)
	schemas, _ := components["schemas"].(map[string]any)
	article, _ := schemas["ArticlePublic"].(map[string]any)
	props, _ := article["properties"].(map[string]any)
	publisher, _ := props["publisher"].(map[string]any)
	publisherProps, _ := publisher["properties"].(map[string]any)
	for _, field := range []string{"id", "name", "slug", "subdomain", "logoUrl", "customDomain", "type"} {
		if _, exists := publisherProps[field]; !exists {
			t.Errorf("ArticlePublic.publisher sans %q (PublisherInfo)", field)
		}
	}
	author, _ := props["author"].(map[string]any)
	authorProps, _ := author["properties"].(map[string]any)
	for _, field := range []string{"id", "name", "username", "logoUrl", "isCertified", "type"} {
		if _, exists := authorProps[field]; !exists {
			t.Errorf("ArticlePublic.author sans %q (AuthorInfo)", field)
		}
	}
}

// TestOpenAPI_TagsDeclared empêche une opération de porter un tag que la spec
// ne déclare pas (défaut déjà vu avec analytics et settings).
func TestOpenAPI_TagsDeclared(t *testing.T) {
	for _, name := range []string{"app-api.yaml", "creators-api.yaml"} {
		doc := loadOpenAPIDocument(t, name)
		declared := map[string]bool{}
		tags, _ := doc["tags"].([]any)
		for _, raw := range tags {
			if tag, ok := raw.(map[string]any); ok {
				if n, ok := tag["name"].(string); ok {
					declared[n] = true
				}
			}
		}
		paths, _ := doc["paths"].(map[string]any)
		for path, rawItem := range paths {
			item, _ := rawItem.(map[string]any)
			for method, rawOp := range item {
				if !httpMethods[strings.ToUpper(method)] {
					continue
				}
				op, _ := rawOp.(map[string]any)
				opTags, _ := op["tags"].([]any)
				for _, rawTag := range opTags {
					tag, _ := rawTag.(string)
					if !declared[tag] {
						t.Errorf("%s : %s %s utilise le tag non déclaré %q", name, strings.ToUpper(method), path, tag)
					}
				}
			}
		}
	}
}
