# Langues de lecture — architecture centralisée

> Note de travail du 2026-12-04. Ce fichier est le point d'entrée pour ne pas
> re-découvrir les décisions : le code de référence est
> `apps/api/internal/language`, tout le reste doit s'y brancher.

## Le problème

La même règle vivait à quatre endroits :

| Endroit                               | Ce qui y était dupliqué                                                    |
| ------------------------------------- | -------------------------------------------------------------------------- |
| `modules/users/reading_languages.go`  | validation BCP-47, fusion explicite/inférée, requête des 30 derniers jours |
| `eligibility/decision.go`             | réduction à la sous-étiquette, comparaison, fail-open                      |
| `eligibility/sql.go`                  | prédicat SQL qui relit `User."readingLanguages"`                           |
| `modules/feed/engine_scoring.go`      | coefficients `1,08 / 0,92` en dur                                          |
| `modules/search` + worker Meilisearch | aucune notion de langue : la recherche ignorait le réglage                 |

Conséquence : un lecteur `fr` voyait Découvrir filtré mais la recherche lui
rendait des articles `en` ; les seuils de boost ne se réglaient qu'au
redéploiement ; une évolution de la règle demandait de modifier quatre paquets.

## La règle produit (invariants)

1. **Seules les langues explicites filtrent.** `User."readingLanguages"` est la
   seule source du filtre. Les langues inférées ne retirent jamais de contenu.
2. **Les langues effectives classent.** Déclarées (ou à défaut
   `languageCode`) + inférées des 30 derniers jours (`ReadingSession` et likes
   `Post`/`Article`, `COUNT(*) >= 3`) favorisent ce que le lecteur lit déjà.
3. **Fail-open.** Langue du contenu inconnue ou aucune langue déclarée : le
   contenu reste visible. Une panne de résolution ne vide jamais un flux.
4. **Comparaison BCP-47 sur la sous-étiquette.** `fr`, `fr-FR`, `FR_fr` sont la
   même langue pour le filtre et le ranking.
5. **Périmètre.** Le filtre s'applique aux surfaces de découverte
   (Explorer/Découvrir, Recommandé, article à la une, recherche) ; jamais aux
   Suivis, fils, profils ou réponses.
6. **La recherche est une surface de découverte.** Elle applique le même
   filtre explicite que Découvrir, tout en gardant les documents dont la langue
   est inconnue (fail-open).
7. **Réglage visible.** Les langues détectées sont montrées dans les réglages,
   et l'onboarding propose les langues de lecture : un réglage invisible ne
   sera jamais adopté (0/516 comptes de dev l'avaient renseigné).

## Paquet unique : `apps/api/internal/language`

Le domaine pur vit dans `apps/api/internal/language` ; la lecture base dans
son sous-paquet `language/resolver`. Cette séparation garde `eligibility`
sans dépendance pgx.

- `language.go` — normalisation BCP-47 (`NormalizeAll`, `BaseList`),
  sous-étiquette (`Base`), fusion (`Merge`), comparaison (`Match`, `Excluded`).
  Aucune requête, aucun SQL.
- `preferences.go` — `Preferences{Declared, Detected, Effective}` et ses
  méthodes pures `Filtering()`/`Ranking()`. `Declared` filtre ; `Effective`
  classe.
- `resolver/resolve.go` — `Resolve(ctx, querier, userID)`, la **seule**
  lecture des préférences (deux requêtes, injectables dans un test).
- `sql.go` — `Predicate(entity, viewer)`, le prédicat SQL canonique. Il lit
  `readingLanguages` sur la ligne du viewer, donc aucun placeholder des
  requêtes existantes n'est décalé. La normalisation BCP-47 côté base vit dans
  la fonction SQL `language_base` (migration 00111), utilisée par le prédicat,
  la recherche lexicale et la recherche sémantique.
- `rank.go` — `Affinity(content, preferred, weights)` et
  `DefaultRankingWeights() (1.08, 0.92)`.
- `search.go` — `SearchFilter(attribute, languages)` : filtre Meilisearch
  `(language IN [...] OR language NOT EXISTS)`.
- `*_test.go` — les tests de la règle, une seule fois.

`eligibility` ne réimplémente plus la comparaison : `Decide` appelle
`language.Excluded`, `Aliases.LanguageFilter` appelle `language.Predicate`.
`users` ne garde qu'un adaptateur de validation vers son `ValidationError` ;
`feed` appelle `resolver.Resolve` et `cfg.languageAffinity` ; la recherche
appelle `resolver.Resolve` puis `language.SearchFilter`.

## Recherche : ce qui change

- Le document Meilisearch porte `language` (sous-étiquette, absent si inconnu).
- `language` est un attribut filtrable ; un reindex (`ReindexAll`) est requis
  pour les documents existants.
- `GET /v1/search/articles` applique le filtre seulement hors scope
  `publisherId` (le Cmd+K Studio cherche dans « mes » contenus, pas dans une
  découverte).
- La recherche sémantique (`SearchSemanticArticles`) et les pensées
  (`SearchThoughts`) reçoivent `[]string` de langues explicites ; tableau vide
  = fail-open.

## Réglages et onboarding

- `GET /v1/me/reading-languages` renvoie `{declared, detected, effective}`.
  C'est le contrat de la visibilité des langues détectées.
- `PATCH /v1/me/profile` et `POST /v1/me/onboarding-complete` normalisent via
  `language.NormalizeAll` (max 10, BCP-47).
- L'onboarding propose les langues à l'étape 4 et n'écrase pas une valeur déjà
  enregistrée si le tableau est vide.
- Les réglages affichent les langues détectées et permettent de les ajouter en
  un clic ; le texte rappelle qu'elles classent sans filtrer.

## Configuration

Les coefficients du ranking deviennent des `SystemConfig` :

| Clé                          | Défaut | Bornes     |
| ---------------------------- | ------ | ---------- |
| `feed.rank_language_boost`   | `1.08` | `[0.5, 2]` |
| `feed.rank_language_penalty` | `0.92` | `[0.5, 2]` |

Une clé absente ou invalide retombe sur le défaut : aucun redéploiement n'est
nécessaire pour ajuster l'effet.

## Ordre de déploiement

1. Appliquer la migration 00111 (`language_base`) puis déployer le code Go
   (les anciens documents Meilisearch restent visibles grâce à
   `language NOT EXISTS`).
2. Lancer `ReindexAll` pour ajouter `language` aux documents existants.
3. Vérifier dans les réglages que les langues détectées remontent.
4. Rejouer le seed multilingue (voir `docs/CONTENT-GRAPH-PLAN.md`, section
   « Reste à faire — jeu de données multilingue ») pour observer filtre et
   boost sur des données réelles.

## Hors périmètre / suites

- Cache des préférences effectives : `Resolve` fait deux requêtes ; à mettre
  en cache par requête si le moteur personnalisé devient appelé plusieurs fois
  pour un même viewer.
- Backfill des 32 posts / 7 articles sans langue.
- Le catalogue UI (`packages/ui/src/reading-languages.ts`) est partagé entre
  réglages et onboarding, mais reste éditorial : le backend valide tout
  BCP-47, y compris une langue absente du catalogue.
