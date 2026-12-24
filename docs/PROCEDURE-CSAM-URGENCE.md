# Procédure CSAM et menace imminente

_Date : 2026-12-24 · statut : procédure interne, à relire avant mise en production._

## 1. Objet et principes

Cette procédure s'applique dès qu'un contenu ou un compte semble relever :

- d'un contenu pédocriminel (CSAM, « sexual/minors ») ;
- d'une menace imminente pour la vie ou la sécurité d'une personne (menace de
  mort, violence armée, suicide imminent) ;
- d'une urgence nécessitant une action immédiate.

Principes :

1. **Ne jamais supprimer ni modifier le contenu concerné** avant la fin de la
   conservation des preuves (section 3). Masquer le contenu publiquement est
   possible (il reste en base et dans les journaux).
2. **Ne jamais contacter l'auteur** pour l'informer de la nature du signalement
   avant l'escalade.
3. **Tracer chaque étape** dans `SecurityEvent`, `AdminAuditLog` et le dossier
   d'incident (`/admin/incidents`).
4. **Hors urgence vitale immédiate**, ne pas contacter les autorités soi-même :
   suivre le circuit interne de la section 2. En cas de danger immédiat pour
   une personne, appeler le 112 puis alerter l'astreinte interne.

## 2. Circuit interne de signalement

### Détection automatique (déjà en place)

- La modération (`apps/api/internal/moderation/`) détecte le fast-path
  `MODERATION_CSAM` et la catégorie `sexual/minors` (dépistage IA asynchrone).
- `recordSevereFinding` écrit un événement `SecurityEvent` :
  - `moderation.flagged` pour tout contenu grave ;
  - `moderation.csam` pour un contenu CSAM présumé (ajouté le 2026-12-24).
- Un signal anti-abus est aussi enregistré (`abuse.Observe`).

### Escalade humaine

1. **Premier niveau — astreinte modération** : consulter `/admin/security`
   (journal `SecurityEvent`) et `/admin/reports`. Qualifier le contenu sous
   **1 heure** après la détection.
2. **Second niveau — responsable de permanence** : dès que le contenu est
   qualifié CSAM ou menace imminente, prévenir le responsable de permanence
   par le canal défini ci-dessous (section 4) sous **2 heures**.
3. **Décision de signalement officiel** : le responsable de permanence, ou
   son suppléant désigné, décide du signalement aux autorités et de la mesure
   de suspension du compte.
4. **Mesure conservatoire immédiate** : masquer le contenu et suspendre le
   compte (`PATCH /v1/admin/users/{id}` ou résolution d'un signalement), sans
   supprimer le contenu. Ne pas utiliser un motif détaillé dans les champs
   publics ou notifiés (le motif notifié reste générique).

### Traçabilité

- Créer un incident dans `/admin/incidents` (type `other` si aucun type fermé
  ne convient) avec : identifiant du contenu, identifiant du compte, heure de
  détection, mesures prises, nom de la personne qui a escaladé.
- Ajouter une entrée dans `SecurityEvent` (`eventType` : `moderation.csam` ou
  `moderation.threat`) avec les métadonnées utiles (surface, catégories,
  source, identifiant d'incident).

## 3. Conservation des preuves

- Le contenu dangereux et ses métadonnées restent en base (`Post`, `Article`,
  `Media`, `ModerationReport`, `SecurityEvent`). Ne pas lancer de suppression
  définitive ni de purge de rétention tant que l'incident n'est pas clos.
- `SecurityEvent` conserve `userId`, `publisherId`, `eventType`, `metadata`
  (`surface`, `subjectId`, `categories`, `source`) et `createdAt`.
- Relever et conserver hors ligne (dossier chiffré de l'astreinte) :
  - identifiants du contenu et du compte ;
  - horodatage UTC de détection et de chaque action ;
  - copie du contenu original (texte, image, URL) et, si possible, empreinte
    SHA-256 ;
  - requêtes SQL ou exports `pg_dump` ciblés si une réquisition est annoncée.
- Durée minimale de conservation : **jusqu'à clôture de l'incident et au
  minimum 90 jours**, ou plus si les autorités demandent une conservation.
- Ne jamais copier ces fichiers sur un support personnel non chiffré.

## 4. Contacts d'urgence et configuration

Les coordonnées nominatives relèvent de la décision de Mehmoud. La plateforme
lit les variables d'environnement suivantes (à définir sur le serveur, jamais
dans le dépôt) :

| Variable | Usage |
| --- | --- |
| `MODERATION_ONCALL_EMAIL` | Boîte de l'astreinte modération (1er niveau) |
| `MODERATION_ONCALL_PHONE` | Numéro d'astreinte (optionnel) |
| `MODERATION_ESCALATION_EMAIL` | Responsable de permanence (2e niveau) |
| `MODERATION_CHILD_SAFETY_EMAIL` | Contact désigné « protection des mineurs » |

Contacts officiels publics (à utiliser par le responsable de permanence) :

- **PHAROS** (plateforme de signalement des contenus illicites) :
  https://internet-signalement.gouv.fr — signalement en ligne, y compris
  contenus pédocriminels.
- **119** — Allô Enfance en danger (France) : 24 h/24, 7 j/7.
- **3018** — Cybermalveillance / violences numériques : 3018 (app gratuit
  « 3018 »), pour les victimes et le harcèlement en ligne.
- **112** — urgence vitale immédiate.
- **INHOPE** (réseau international de lignes de signalement CSAM) :
  https://www.inhope.org — liste des lignes membres par pays.

En cas de menace imminente hors de France, suivre le pays concerné et alerter
l'astreinte interne pour décider de la transmission aux autorités locales.

## 5. Délais cibles

| Étape | Délai cible |
| --- | --- |
| Qualification d'un `SecurityEvent` `moderation.csam` / signalement grave | ≤ 1 h |
| Escalade au responsable de permanence | ≤ 2 h |
| Mesure conservatoire (masquage, suspension du compte) | immédiat après qualification |
| Décision de signalement officiel | ≤ 24 h (immédiat si menace vitale) |
| Conservation des preuves | ≥ 90 jours après clôture, ou plus sur demande des autorités |

## 6. Après l'incident

- Rédiger un compte rendu tracé dans le dossier d'incident (faits, décisions,
  délais réels).
- Vérifier que le compte a été sanctionné si nécessaire et que l'utilisateur a
  reçu une notification de sanction générique (motif, durée, lien `/appeals`).
- Mettre à jour cette procédure si le circuit a montré un manque.
- Informer Mehmoud dans le canal prévu, sans les détails les plus sensibles
  (renvoi vers le dossier d'incident).
