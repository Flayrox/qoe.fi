# Restauration et retour arrière — preuve locale

_Date du test : 2026-12-24 · portée : cluster PostgreSQL local de développement
(127.0.0.1:55432), bases jetables `*_test`. Aucun accès au VPS de production._

## Ce qui a été testé

Script : `scripts/test-restore-local.sh` (relançable à volonté, sans Docker ni
VPS). Il crée une base source jetable avec une table de 1 000 lignes, la dump
avec `pg_dump -Fc`, la restaure dans une base cible vierge avec `pg_restore`,
puis vérifie le nombre de lignes et la somme des montants.

Il simule ensuite un mauvais déploiement sur la cible (colonne parasite, table
parasite, suppression de 100 lignes) puis effectue le retour arrière par
`DROP` + `pg_restore --clean --if-exists` du dump. Il vérifie que l'état
d'avant est exactement retrouvé (1 000 lignes, même somme, colonne et table
parasites absentes).

## Résultat mesuré (2026-12-24, 23:45 UTC)

```
$ bash scripts/test-restore-local.sh
dump: qoe_restore_20261224T234554Z.dump (12K) en 0 s
restauration: 1 s
vérification restauration: OK (1000:50050000)
retour arrière (drop + restore): 0 s
vérification retour arrière: OK (1000:50050000:0:0)
PREUVE LOCALE RESTAURATION/ROLLBACK: SUCCÈS
```

Le dump était volontairement petit (1 000 lignes) : le test prouve la
procédure et le bon fonctionnement des outils, pas la durée sur la base de
production (à mesurer lors du test réel sur une copie de prod, hors VPS).

## Procédure de production (à exécuter sur le VPS par une personne habilitée)

1. **Sauvegarde pré-déploiement** : `scripts/deploy-prod.sh` crée déjà un dump
   dans `/root/migration/pre-<horodatage>/` avant chaque déploiement. Ne jamais
   déployer sans vérifier la présence et la taille de ce dump.
2. **Avant un changement risqué (migration destructive)** : refaire un dump
   dédié et le copier hors du répertoire de travail, avec `sha256sum` noté.
   Vérifier la restauration sur une base jetable locale (`scripts/test-restore-local.sh`
   montre la méthode) avant de toucher la production.
3. **Retour arrière applicatif** : remettre les images GHCR au SHA précédent
   (fichier `.deployed-sha` sur le VPS) et relancer la stack.
4. **Retour arrière de données** :
   - arrêter l'API et les workers (pas de nouvelles écritures) ;
   - restaurer le dump pré-déploiement dans une base neuve puis basculer, ou
     `pg_restore --clean --if-exists` sur la base cible selon la procédure
     `scripts/deploy-prod.sh` ;
   - vérifier les tables critiques (`User`, `Post`, `Article`, `Notification`,
     `ModerationReport`) et les journaux ;
   - redémarrer l'API puis les fronts, surveiller `/readyz` et `/admin/health`.
5. **Migrations goose** : `goose up` uniquement, pas de rollback automatique
   des migrations. Le retour arrière passe par le dump, ou par une migration
   corrective écrite et testée.

## Limites et reste à faire

- La copie hors-site des sauvegardes (S3/Backblaze) et la date du test réel
  sur une copie de la base de production restent à décider par Mehmoud.
- Ce document ne remplace pas la procédure d'astreinte ni le plan de reprise
  d'activité.
