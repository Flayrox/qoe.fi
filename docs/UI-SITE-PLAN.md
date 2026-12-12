# Plan — site UI (`hi.qoe.fi/ui`) et `/projects`

Statut : **brainstorm validé, non commencé**. Dernière mise à jour : 2026-12-10.

Ce plan décrit la vitrine publique de l'UI, puis la section projets. Le but
n'est pas d'écrire une deuxième liste de composants à la main : c'est de
**dériver** la vitrine des fichiers qui existent déjà, et de la casser en CI
dès qu'elle ment.

## Décisions

| #   | Décision                                                                                      | Raison                                                                                                                                                 |
| --- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | **Le pack est open source** (licence permissive à choisir, MIT par défaut)                    | Le site est la vitrine : les gens prennent le code, on gagne le crédit. Une vitrine de code fermé ne sert à rien.                                      |
| D2  | Le site vit dans `apps/hi`, groupe de routes isolé `(ui)` / `/ui`                             | Même déploiement, même i18n, pas d'infra en plus. Extractible plus tard.                                                                               |
| D3  | Taxonomie **vue utilisateur**, pas vue application                                            | `catalog.json` classe par app (`studio`, `feed`, `admin`). Personne ne cherche « un truc de feed ».                                                    |
| D4  | **Un index, six types** (`foundation`, `primitive`, `pattern`, `block`, `screen`, `project`)  | Même carte, même filtre, même recherche. Un projet et un bouton sont deux lignes du même index.                                                        |
| D5  | L'héritage (`packages/ui/src/ui`, 31 modules) **n'est pas public**                            | Il ne sera pas publié dans le paquet open source. Le montrer en public serait vendre du code qu'on ne livre pas. Il reste visible dans le Lab interne. |
| D6  | Les blocs sont documentés **depuis leur fichier réel** (`packages/ui/src/templates/blocks/*`) | Une copie d'exemple dérive. Un lien vers la source ne dérive pas.                                                                                      |
| D7  | L'ordre vient de **mesures**, pas d'une curation                                              | Usages, tests, date git. Aucun badge « featured » décidé à la main.                                                                                    |
| D8  | Les docs vivent **à côté** du catalogue, pas dedans                                           | Introduction, installation, thème, changelog. uibrik fait pareil, et c'est juste.                                                                      |

## Décisions ajoutées le 2026-12-10

| #   | Décision                                                                                                   | Raison                                                                                                            |
| --- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| D9  | L'open source est **derrière un drapeau** (`pack.config.ts` → `visibility: 'internal'`), pas tout de suite | On prépare le paquet et le site maintenant, on ouvre quand le paquet est propre. Un drapeau, pas une refonte.     |
| D10 | **Toute chose affichée a une provenance nommée** : `code`, `meta`, `git`, `scan`, `contenu`                | Si une valeur n'a pas de source, elle n'a pas le droit d'être sur la page. C'est la règle qui empêche d'inventer. |
| D11 | Chaque primitive a un **dossier à trois parties** : code, `meta.json`, `examples/*.tsx`                    | Le même dossier dans la même PR : la doc ne peut pas vivre dans un autre dépôt ni une autre branche.              |
| D12 | La taxonomie est un **enum versionné** (`packages/ui/pack/taxonomy.ts`), jamais une chaîne libre           | `Inputs` tapé à 50 endroits dérive. Une valeur d'enum se vérifie.                                                 |
| D13 | Le `meta` est du **JSON, donc pas de code** : il cite un id d'exemple                                      | Un fichier de données ne peut ni importer ni calculer. C'est une garantie, pas une contrainte.                    |

## Le problème de la taxonomie actuelle

`catalog.json` (412 entrées) range par app : `contract`, `primitives`,
`composed`, `reading`, `templates`, `studio`, `feed`, `tenants`, `admin`,
`marketing`. C'est la bonne vue pour mesurer la dette. C'est la mauvaise vue
pour trouver un composant.

La vitrine a besoin d'une seconde vue, dérivée des mêmes fichiers :

| Section    | Catégories                                                                    |                Compte réel |
| ---------- | ----------------------------------------------------------------------------- | -------------------------: |
| Fondations | couleurs, typographie, densités, espacements, couches, mouvement              | `tokens.ts`, `contract.ts` |
| Primitives | actions, saisie, sélection, navigation, surcouches, retour, données, identité |                50 dossiers |
| Patterns   | composeur, fil, articles, annotations, réglages, CMS, ebooks                  |                       apps |
| Blocs      | hero, footer, navbar, carte article, newsletter, bento                        |                19 fichiers |
| Écrans     | lecteur, studio, admin, tenants, hi                                           |                          5 |
| Projets    | études de cas                                                                 |                   à écrire |

La catégorie se déclare **une fois** dans le `meta` du composant. Un défaut
est déduit du chemin. Le site ne devine jamais.

## Facettes

| Facette | Valeurs                                  | Source             |
| ------- | ---------------------------------------- | ------------------ |
| Surface | core, studio, admin, tenants, hi, mobile | scan des imports   |
| Statut  | stable, beta, déprécié, hérité           | `meta` + chemin    |
| Clavier | complet, à revoir                        | `meta` + tests axe |
| Densité | suit le contrat, forme libre             | scan des appelants |
| Moteur  | react-aria, natif, maison                | imports            |
| Usage   | 0, 1–3, 4–10, 10+                        | scan               |

Six facettes suffisent. Au-delà, on filtre par peur, pas par besoin.

## Anatomie d'une fiche

```
Bouton · Primitive · stable · 214 usages dans 5 apps
aperçu vivant    [thème] [densité] [clair/sombre]
[ Aperçu ] [ Code ] [ Props ] [ Tokens ] [ Accessibilité ]
import { Button } from '@qoe/ui/button'
utilisé par : 3 projets · 12 tests · derniers changements (git)
lié à : IconButton, Pressable, Link
```

Les props viennent de TypeScript quand c'est lisible, sinon du `meta`.
Jamais recopiées quand la source existe.

## Ordre automatique

| Champ         | Origine          | Effet                             |
| ------------- | ---------------- | --------------------------------- |
| `usages`      | scan             | tri par défaut dans une catégorie |
| `apps`        | scan             | filtre « où c'est prouvé »        |
| `tests`       | scan des `.test` | badge de confiance                |
| `lastChange`  | git              | badge `Nouveau` (< 30 jours)      |
| `kind` hérité | chemin `src/ui/` | exclu du public (D5)              |
| `deprecated`  | `meta`           | bandeau « remplacé par X »        |

Tri : catégorie → usages décroissants → nom. Les zéros descendent en bas avec
un badge `0 usage` assumé.

## Le moteur qui n'invente rien

Trois couches, une seule direction : le code parle, le `meta` précise, la page
affiche. Une page n'a pas d'autre entrée.

| Couche      | Qui l'écrit | Ce qu'elle contient                                        |
| ----------- | ----------- | ---------------------------------------------------------- |
| Code        | nous        | primitive, exports, types, tests, exemples                 |
| `meta.json` | nous        | catégorie, résumé, règles d'usage, note a11y, dépréciation |
| Projection  | script      | registre, table des props, snippets, comptes, liens, pages |

### Contrat de dossier

```
src/primitives/button/
  button.tsx            code
  button.meta.json      ce que le code ne dit pas
  __tests__/
  examples/basic.tsx    vrai fichier, importe '@qoe/ui/button'
  examples/icon.tsx
```

Un exemple importe le **spécifieur public**, jamais un chemin relatif. Si
l'export casse, l'exemple casse. C'est la différence entre « le code est le
même » et « le code y ressemble ».

### Les douze règles

`ui:pack` les vérifie toutes. Une seule casse ⇒ pas de build, pas de mise en
ligne.

| #   | Règle                                                             | Preuve                       |
| --- | ----------------------------------------------------------------- | ---------------------------- |
| V1  | tout export de `packages/ui` a une entrée                         | `unregisteredExports = 0`    |
| V2  | l'entrée pointe un fichier qui exporte bien ce qu'elle annonce    | build                        |
| V3  | la catégorie est une valeur de `taxonomy.ts`                      | build                        |
| V4  | une primitive stable a au moins un exemple                        | build + `/ui/status`         |
| V5  | chaque exemple importe le spécifieur public                       | build                        |
| V6  | chaque exemple compile                                            | `pnpm typecheck`             |
| V7  | **tout bloc de code affiché est un fichier réel, avec son hash**  | `sha256` comparé au fichier  |
| V8  | tout nombre affiché est une liaison de donnée, jamais un littéral | scan des fichiers de contenu |
| V9  | tout chemin d'import affiché existe dans `exports`                | build                        |
| V10 | tout id cité dans un lien existe dans le registre                 | build                        |
| V11 | chaque page note le commit qui l'a produite                       | git                          |
| V12 | en mode public : aucun import `apps/*`, aucun module hérité       | build                        |

### État mesuré (2026-12-10, vague F1)

```
node scripts/ui-pack.mjs
Taxonomie   6 types · 38 catégories · 0 défaut
Primitives  50 dossiers · 50 fiches · 0 sans meta
Statuts     40 stables · 10 beta · 40 avec usage réel
Sans import 1 · toast
Poids       232 886 octets JS · 0 octet CSS
V1..V12     0 violation
```

Le registre est `packages/ui/registry/index.json`, commité. Il est produit par
`scripts/lib/pack/generate.mjs` : exports et props lus par le parseur
TypeScript, poids mesuré par esbuild, usages lus dans les apps, exemples = de
vrais appels de production (pas des fichiers d'exemple fabriqués).
`pnpm ui:pack --check` régénère en mémoire et compare : il tourne en CI
(static-checks) et échoue sur un registre retouché à la main.

### Le site (F2, 2026-12-11)

| Route                   | Rôle                                                                      | Preuve                               |
| ----------------------- | ------------------------------------------------------------------------- | ------------------------------------ |
| `/ui`                   | catalogue : 11 catégories, 50 cartes, recherche et filtre de statut       | 50 liens rendus, compté sur le HTML  |
| `/ui/primitives/[slug]` | fiche : résumé, règles, a11y, import + copie, props, tokens, poids, usage | 50 routes via `generateStaticParams` |
| `/ui/status`            | grille de complétude : fiche, exemple, a11y, usages, poids                | 50 lignes, aucun trou caché          |

Le site lit le registre par `@qoe/ui/registry`, le chemin public du paquet,
jamais par un fichier relatif : il voit exactement ce qui est livré.

Contraintes tenues :

- aucun `<button>`, `<input>` ni table native (ratchet à 0) : `Button`, `Input`,
  grille CSS et `dl` ;
- copie française en macros Lingui, EN sans `msgstr` vide
  (`QOE_I18N_ZONES=apps/hi/src` reste à 0) ; les métadonnées sont en anglais
  parce que la garde compte `title`/`description` comme de la copie ;
- aucun paquet ajouté.

Reste : `/projects`. La palette `⌘K` cherche
dans tout l'index (composants, blocs, patterns, tokens, règles, pages) et se
construit depuis le registre : un token ajouté dans `tokens.css` — ou un
pattern choisi par la règle — apparaît dans la palette sans toucher au code
de la palette.

### Les patterns (F6, 2026-12-11)

Le plan ne nomme aucun dossier de patterns : il nomme sept rayons et dit
« apps ». La règle est donc écrite dans `scripts/lib/pack/patterns.mjs` et
elle décide, pas une liste :

1. parcourir `apps/studio`, `apps/core`, `apps/tenants` (`.tsx`, Lab
   `src/app/dev` et tests exclus) ;
2. retenir un fichier pour un rayon si son nom ou son dossier parent contient
   un mot-clé du rayon (`composer|editor`, `feed`, `reader|ebook`,
   `annotat|highlight`, `settings`, `cms|dashboard|publish`, `article`) ;
3. exiger au moins trois spécifieurs distincts de `@qoe/ui` — un pattern
   compose le contrat ;
4. un fichier ne sert qu'à un rayon, examiné dans l'ordre annotations → fil →
   lecture → composition → CMS → réglages → article ; le nom passe avant le
   dossier, puis le nombre d'imports, puis le chemin.

Résultat mesuré : **7 rayons sur 7**, aucun vide —
`ArticleAnnotatorView` (annotation), `FeedDashboard` (fil), `EbookReader`
(lecture), `ComposerToolbar` (composition), `PublishModal` (CMS),
`SettingsPageClient` (réglages), `articles-client` (article). Un rayon vide
resterait vide et la commande l'imprimerait : la règle ne complète jamais.

Les sept fichiers ont un `meta.json` voisin (titre et résumé français), comme
les primitives et les blocs. Le rayon, lui, vient de la règle, jamais du
meta. `/ui/patterns` liste les fiches, `/ui/patterns/<id>` les détaille avec
la même fiche que les blocs (`EntryFiche`) ; un fichier d'app n'a pas
d'export public, donc la fiche le dit au lieu d'afficher un import.

### Les écrans (F6, 2026-12-11)

Même principe : la règle est dans `scripts/lib/pack/screens.mjs`.

1. Cinq familles, une app chacune : `core` → lecteur, `studio` → studio,
   `admin` → admin, `tenants` → publications, `hi` → vitrine.
2. Un écran = un fichier `page.tsx` sous `apps/<app>/src/app`, hors Lab
   (`dev`), hors section `/ui` du pack (le site ne se documente pas lui-même)
   et hors repli `[...not_found]`.
3. La route est le chemin du fichier, groupes `(reader)` retirés : c'est
   l'URL servie, paramètres compris (`/tenant/[domain]/about`).
4. Le titre vient de la bannière `// … — …` du fichier quand elle commence
   par une route ; sinon du texte qui précède le tiret. Le résumé suit la
   même cascade. Pas de repli sur `metadata.title` : beaucoup de pages y
   mettent le titre de leur cas « introuvable ».

Résultat mesuré : **116 écrans**, cinq familles servies, aucune vide —
Lecteur 30, Studio 27, Admin 39, Publications 16, Vitrine 4. La commande
imprime « Écrans 116 fiches · 5 famille(s) servie(s) · 0 vide(s) » ; une
famille sans route resterait vide et serait nommée.

`/ui/ecrans` groupe les cartes par famille ; `/ui/ecrans/<id>` montre la
route, puis la fiche partagée. Une preuve a été faite : un `page.tsx`
temporaire sous `apps/admin/.../proof-screen` est apparu dans la palette et
répondait 200, puis a été retiré et régénéré — arbre propre, aucune ligne de
la palette modifiée.

### Le mode public (F7, 2026-12-11)

`QOE_PACK=public` passe ses trois gardes à 0, sans exception ajoutée.

- `packages/ui/package.json` n'est plus `private: true` : le paquet peut être
  publié, et V12 ne le refuse plus.
- `./toast` pointe sur `src/primitives/toast/toast.tsx`. L'API d'appel
  (`toast.success`, `toastDismiss`) a rejoint le primitif : le rendu et la
  file react-aria étaient déjà dans ce fichier. `src/ui/toast.tsx` n'est plus
  qu'une façade `export *`, sans logique.
- V12 lisait le fichier hôte d'un exemple, donc un écran d'app qui importe un
  voisin en relatif (`../`) faisait refuser sept exemples valables. La règle
  lit maintenant l'extrait affiché (`exampleSnippets`), qui est ce que le
  public voit ; un extrait qui importe `apps/` reste refusé, et deux tests le
  prouvent.

Le mode privé est inchangé : 420 composants au catalogue, `/ui` et les fiches
en 200, palette à sept groupes.

### Le paquet hors monorepo (F8, 2026-12-11)

Le critère n'est pas le manifeste : un tarball de `@qoe/ui` s'installe dans un
projet temporaire hors du dépôt et rend un bouton, un badge et un toast.

- **Licence** : `LICENSE` (MIT) à la racine et dans le paquet, champ `license`
  identique. Le dépôt n'en avait aucune, donc le choix est ouvert : changer de
  licence demande de remplacer les deux fichiers et le champ, rien d'autre.
- **`files`** : `src`, `registry`, `LICENSE`, avec les motifs négatifs
  `!src/**/__tests__`, `!src/**/*.test.*`, `!src/**/*.spec.*`. Le tarball
  contient 303 fichiers, aucun test, aucune capture.
- **Imports resserrés** : le pack importait `@qoe/utils` (barillet), dont
  `paywall` tire `@qoe/config`, qui évalue `env` à l'import. Hors monorepo,
  un simple bouton levait « Invalid environment variables ». Les 115 fichiers
  importent maintenant `@qoe/utils/cn`, `@qoe/utils/action` ou
  `@qoe/config/article-url` : le bundle du consommateur passe de 1,4 Mo à
  639 Ko et rend sans variable d'environnement.
- **Preuve** : `pnpm --filter @qoe/ui pack`, installation npm du tarball
  (copie réelle, pas de lien) avec les tarballs des paquets `@qoe/*` dont il
  dépend, bundle esbuild et rendu `react-dom/server` : bouton, badge, toast et
  registre (191 fiches).
- `scripts/lib/pack/publish.test.mjs` verrouille licence, motifs `files`,
  cibles d'`exports`, service de `./toast` et absence du barillet.

Défilement des pages du pack : `scroll-smooth` sur `<html>` (et
`scroll-behavior: smooth` dans `base.css`) transformait chaque saut en
animation, qui reste figée quand l'onglet n'est pas au premier plan. Le saut
est maintenant instantané (`scroll-behavior: auto`), et les pages
`/ui`, `/ui/blocs`, une fiche de bloc, `/ui/fondations` et `/ui/status`
atteignent leur dernière section par un vrai défilement. Les blocs sont livrés : chaque fichier de
`templates/blocks` devient une entrée du registre (18 fiches, un fichier
ajouté apparaît après régénération, même sans `meta.json`). L'anneau de focus
de F3 est prouvé dans la Preview : champ au focus, `box-shadow` lu depuis
`FOCUS_RING` (anneau 2 px + décalage 2 px), capture à 1280 px.

### Exceptions nommées (mesurées, pas choisies)

- **10 primitives en `beta`** : `accordion`, `annotation-mark`, `bevel-button`,
  `card`, `combobox`, `pagination`, `stepper`, `surface`, `toast`, `toolbar`.
  Aucune n'est montée hors du Lab (le scan des cinq apps le mesure). Les
  déclarer `stable` serait le mensonge que V4 sert à empêcher.
- **`toast` sans import public** : l'entrée `./toast` du manifeste pointe
  encore sur `src/ui/toast.tsx` (hérité). La primitive du contrat existe,
  elle n'a donc aucun spécifieur. Corriger demanderait de déplacer l'export
  public : décision séparée, hors de ce lot.
- **`field`** couvre `field-error.tsx` : un seul module dans le dossier, le
  titre de la fiche le dit (« Erreur de champ »).

V7 est la règle qui compte. L'onglet « Code » n'est pas une copie : le
générateur stocke `{ file, startLine, endLine, sha256 }` et lit la région au
build. Si le fichier change sans que le snippet suive, le hash diffère.

V8 interdit un `214 usages` tapé dans la prose. Le texte porte
`<Count of="button" k="usages" />`, et un scan refuse les phrases du type
« N composants » dans les fichiers de contenu.

V11 donne une phrase honnête en pied de page : « à jour au commit `4bbf7940` ».
En mode interne, ça suffit à savoir si la fiche est périmée.

### Le pipeline

```
ui-scan.mjs → entités → validation V1..V12 → emit
                                          ├─ registry/index.json  (commité)
                                          └─ site data par route (une page = un fichier)
```

Le registre est **commité**, comme `catalog.json`. Un diff de doc se voit donc
en revue de PR. `ui:pack --check` échoue si le commit ne correspond pas au
scan.

Page **`/ui/status`** : une grille `composant × (fiche, exemple, test, a11y,
usages)`. Les trous se voient d'un coup d'œil. C'est ce tableau qui garantit
que la vitrine ne dérive pas, plus que la page d'accueil.

## `/projects`

Un projet est une entrée `kind: 'project'`, avec les mêmes facettes.

| Champ            | Exemple                                           |
| ---------------- | ------------------------------------------------- |
| format           | magazine, blog, portfolio, produit                |
| rôle             | design, engineering, les deux                     |
| année            | 2026                                              |
| statut           | en ligne, étude de cas, archivé                   |
| `ui.used`        | ids du registre                                   |
| `ui.contributed` | ce que le projet a ajouté au pack                 |
| récit            | problème, contraintes, construit, résultat mesuré |

Liens croisés :

- la fiche projet affiche « N composants du pack » ;
- la fiche composant affiche « utilisé par N projets ».

Un projet hors monorepo ne peut pas être mesuré : il est marqué **déclaré**,

**Bloqué, non inventé (2026-12-11).** Aucune source de projets n'existe
dans le dépôt : ni fichier de données, ni dossier de cas d'étude, et
`projects: []` dans `scripts/ui-pack.mjs`. Pour ouvrir `/projects`, il faut
lire une vraie source (un dossier de cas d'étude, une table Go, ou un
manifeste `projects/*.json`) et la brancher comme les blocs : aucune entrée
ne sera écrite à la main.
pas mesuré. Les deux chiffres ne se mélangent pas.

## Open source : derrière un drapeau (D9)

`packages/ui/pack/config.ts` exporte `visibility: 'internal' | 'public'`,
piloté par une variable (`QOE_PACK=public`). Défaut : `internal`.

- **`internal`** (aujourd'hui) : le site existe, les fiches existent, mais pas
  d'onglet Installation, pas de licence, pas de lien npm, pas de bouton « copier
  l'installation ».
- **`public`** : installation, `LICENSE`, paquet npm, lien « Source » sur
  chaque fiche, badges de version.

Un seul build, une seule branche de rendu. Un test joue **les deux modes** : en
public, V12 s'exécute et échoue sur un import `apps/*`, un module hérité ou un
`private: true` resté dans le manifeste.

Le drapeau ne remplace pas le travail de publication. Il rend le passage
réversible et vérifiable. Contraintes quand on basculera :

- **Paquet publiable** : `packages/ui/package.json` est `private: true`
  aujourd'hui. Il faut retirer ce champ, figer les exports, choisir un nom
  public (scope `@qoe/ui` ou nom simple) et versionner.
- **Aucun import d'application** dans `packages/ui` : pas de `next/*` dans les
  primitives, pas de chemin `apps/*`. À vérifier avant publication.
- **Aucun module hérité** dans le paquet public (D5).
- **Dépendances déclarées** : react, react-aria, tailwind. Versions en
  `peerDependencies`, pas en dépendances cachées.
- **Tokens obligatoires** : le pack ne rend rien de correct sans
  `tokens.ts` + le preset Tailwind. La page Installation doit le dire.
- **Modèle de distribution** : paquet npm, pas copier-coller à la shadcn. La
  source de vérité reste le monorepo. `registry.json` public à
  `/ui/registry.json` pour les outils.
- **Crédibilité** : `LICENSE`, `CONTRIBUTING.md`, changelog généré depuis
  git, lien « Source » sur chaque fiche.
- **Risques à lever avant publication** : licences des dépendances et des
  icônes, noms de clients dans les exemples, données de démonstration.

Rien de tout ça n'est fait. Aucune publication, aucun `git push` sans demande.

## Suite — idées classées par valeur

Le plan couvre le socle. Voici ce qui vient après, classé par valeur réelle,
et ce qui n'en vaut pas la peine.

### Palier S — sans ça, le site est une brochure

| Idée                                                                     | Valeur                                            | Coût   |
| ------------------------------------------------------------------------ | ------------------------------------------------- | ------ |
| Recherche `⌘K` sur l'index entier (fiches, blocs, tokens, docs, projets) | on trouve quelque chose à 50 fiches               | 1 lot  |
| `/ui/status` public : grille de complétude                               | la preuve que rien n'est caché                    | ½ lot  |
| Aperçu vivant + onglets Code / Props / Tokens / A11y, thème et densité   | c'est une fiche, pas une capture                  | 2 lots |
| Blocs et patterns réels (19 blocs, 7 patterns)                           | on vient pour une section, pas pour un bouton     | 2 lots |
| Ancres stables + table d'alias (renommage d'un composant)                | un lien mort en public coûte plus qu'un composant | ½ lot  |

### Palier A — ce qui en fait un pack

| Idée                                                                           | Valeur                                        | Coût   |
| ------------------------------------------------------------------------------ | --------------------------------------------- | ------ |
| Installation réelle (`pnpm add`, tokens, preset) + endpoint `/r/<id>.json`     | crédit immédiat, compatible avec l'écosystème | 1 lot  |
| Serveur MCP + page « Agents » : un agent lit le registre et ajoute le bon code | différenciateur 2026, uibrik le fait déjà     | 2 lots |
| Changelog généré depuis git, global et par composant                           | confiance, zéro maintenance                   | 1 lot  |
| « Copier le prompt » par fiche                                                 | presque gratuit, très partagé                 | ½ lot  |
| Playground de tokens : changer une variable, tous les aperçus suivent          | vend le contrat mieux que la prose            | 1 lot  |
| Coût mesuré (poids JS/CSS par composant)                                       | honnêteté que presque personne n'affiche      | 1 lot  |

### Palier B — profondeur

| Idée                                                                       | Valeur                                        | Coût   |
| -------------------------------------------------------------------------- | --------------------------------------------- | ------ |
| Recettes : compositions réelles extraites des apps                         | pont entre primitives et écrans               | 2 lots |
| Comparateur ancien/nouveau + guide de migration `src/ui` → contrat         | utile pour nous, vital pour un v1 public      | 2 lots |
| Fiche clavier par composant (ordre de tabulation, raccourcis)              | l'a11y devient vérifiable, pas déclarative    | 1 lot  |
| Docs versionnées (v0, v1)                                                  | au premier tag public                         | 2 lots |
| Chaîne de décision par composant (lien vers la ligne d'audit qui l'a créé) | crédit par transparence, coût presque nul     | ½ lot  |
| Playground de props généré depuis la table                                 | agréable, mais les exemples suffisent souvent | 2 lots |
| Recherche par intention (« modale de confirmation »)                       | utile à 200 items, pas à 50                   | 2 lots |

### Palier C — pas maintenant

- RTL (quand on livre du RTL), favoris locaux, flux RSS, kit Figma, commentaires.
- Chiffres d'usage venus de l'extérieur : on ne les a pas, donc on ne les affiche pas.

### À ne pas faire

- Paywall `Pro`, badge `Featured` manuel, 400 items one-shot, fonds décoratifs.
- Captures d'écran figées : elles mentent en trois semaines.

### Ordre proposé

F0 → F1 → F2, puis recherche `⌘K` + `/ui/status` + alias (le site devient
utilisable), puis blocs et patterns + installation + changelog, puis MCP.

## Vagues

| Vague | Livrable                                                                                                 | Preuve                                                         |
| ----- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| F0    | **fait** — taxonomie, 12 règles, 26 tests de fixtures                                                    | `pnpm test:scripts` 180/180, `pnpm ui:pack`                    |
| F1    | **registre fait** — 50 fiches, provenance mesurée, `--check` en CI                                       | `pnpm ui:pack --check`, 0 violation                            |
| F2    | **fait** — les 50 fiches, `/ui` et `/ui/status`                                                          | 50 routes rendues, ratchet à 0                                 |
| F3    | **fait** — `/ui/fondations` : 139 tokens lus dans `tokens.css`, 9 tables et 5 règles de `contract.ts`    | token ajouté au CSS visible sans toucher au site               |
| F4    | **fait (fiches)** — 50 fiches ; recherche à remplacer par `⌘K`                                           | registre à jour, 0 violation                                   |
| F4    | Les 50 fiches + recherche `⌘K` multi-types                                                               | `componentsWithoutDocs` = 0                                    |
| F5    | `/projects` (2 cas réels) + liens croisés                                                                | garde des ids                                                  |
| F6    | **fait (blocs)** — 18 blocs + `/ui/blocs` et une fiche par bloc ; patterns faits (7), écrans restent     | chaque bloc pointe son fichier source, hash V7                 |
| F6    | **fait (patterns)** — règle sur les trois apps, 7 rayons trouvés, `/ui/patterns` + une fiche par pattern | la palette trouve chaque pattern sans modification de son code |
| F6    | **fait (écrans)** — règle sur les cinq apps, 116 routes, `/ui/ecrans` + une fiche par écran              | 116 pages 200, défilement mesuré, palette à jour sans code     |
| F7    | **fait** — mode public vert sans exception (`QOE_PACK=public`), toast servi par l'export public          | les deux modes à 0, 420 composants au catalogue                |
| F8    | **fait** — licence MIT, `files` sans tests, exports servis, imports resserrés                                             | tarball installé hors monorepo, rendu OK         |

## Composants à refaire (liste ouverte)

Idées de l'utilisateur, à remplir au fil de l'eau. Un item ici n'est pas une
décision : c'est une envie. Il devient un lot quand on sait quoi remplacer.

| Id          | Inspiration | Pourquoi | Remplace | Statut |
| ----------- | ----------- | -------- | -------- | ------ |
| _à remplir_ |             |          |          |        |
