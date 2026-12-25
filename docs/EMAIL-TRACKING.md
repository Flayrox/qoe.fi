# Suivi des e-mails — plan vivant (sans pixel d'ouverture)

> **Décision de principe.** Aucun pixel d'ouverture, aucun pixel tiers, aucune
> IP ni aucun agent utilisateur conservé. Le suivi repose sur les clics, les
> retours du fournisseur (livraison, rebond, plainte) et les désinscriptions.
> Références : annexe `R49` de `docs/AUDIT-CHECKLIST.md` et fiche 04
> (`workin/qoefi_fiche_04_communications_mail_delivrabilite_multilingue.md`,
> §8 et §9).

Dernière mise à jour : 2026-12-25 (migration `00119_email_tracking.sql`).

---

## 1. Ce qui était prévu (annexe R49 + fiche 04)

| Phase / attendu | Contenu prévu | Statut |
| --- | --- | --- |
| Phase 0 — événements serveur | `sent`, `delivered`, `bounce`, `complaint` (journaux de livraison, webhooks signés) + attribution des lectures | **Fait** (voir §2) |
| Phase 1 — clics | Jeton opaque signé, `GET /v1/email/click/{token}` → 302 vers une destination stockée en base, table d'événements, comptage par lien et par e-mail, statistiques studio et admin | **Fait en partie** (2026-12-25, voir §3) |
| Désinscription à un clic | Lien signé + `List-Unsubscribe` / `List-Unsubscribe-Post` RFC 8058, sans seconde confirmation | **Déjà en place**, vérifié et conservé hors suivi |
| Phase 2 — ouvertures estimées | Pixel d'ouverture + classification proxy/bot + opt-out | **Abandonné pour les ouvertures** (pas de pixel) ; classification robots et opt-out restent à faire |
| Phase 3 — attribution | Attribution revenu (fenêtre 7 j), cohortes, A/B d'objet | **À faire** (plus tard) |
| Normes R49 | Jeton non forgeable, pas de `?url=`, idempotence, pas d'identifiant lisible dans l'URL, e-mails sensibles non traqués | **Respecté** pour les clics livrés |

Interdits rappelés : pixel tiers (Meta/Google), pixel d'ouverture, traçage des
e-mails de sécurité/confirmation/avis légaux, IP brute conservée, redirection
ouverte, identifiant lisible dans l'URL.

---

## 2. Ce qui existe réellement dans le code (état au 2026-12-25)

| Événement | Où il est enregistré aujourd'hui | Qui l'affiche |
| --- | --- | --- |
| **Envoi accepté / échoué** | `NewsletterDelivery`, `ArticleReleaseDelivery` (`status`, `sentAt`, `error`), `NotificationDelivery`, `StaffCampaignDelivery`, `SubscriberImportReconfirmRequest`, `legal_notice_delivery`, `legal_review_reminder` | Console admin `/admin/email-health` (total « Envois enregistrés » sur 30 j) et `/admin/notifications` ; compteurs dans le studio `/newsletters` (destinataires, échecs) |
| **Livraison** | `EmailDeliverabilityEvent.eventType = 'delivered'` (webhook Resend `email.delivered`, `POST /internal/events/mail-events` pour Stalwart) | Console admin `/admin/email-health` (compteur et dénominateur des taux) |
| **Rebond dur** | `EmailDeliverabilityEvent.eventType = 'hard_bounce'` + `EmailSuppression` (`scope = global`, raison `hard_bounce`) | Console admin `/admin/email-health` (compteur, taux, liste de suppression, alertes dashboard) |
| **Rebond mou** | `EmailDeliverabilityEvent.eventType = 'soft_bounce'` ; suppression globale au 5e rebond mou sur 14 jours sans livraison (`EmailSuppression`, raison `soft_bounce`) | Console admin `/admin/email-health` |
| **Plainte** | `EmailDeliverabilityEvent.eventType = 'complaint'` + `EmailSuppression` (`scope = global`, raison `complaint`) | Console admin `/admin/email-health` (compteur, taux, alerte) |
| **Clics** | `EmailTrackedLink` (un lien suivi par message × e-mail × URL, jeton opaque) et `EmailClick` (une ligne par lien × e-mail, compteur `clicks`, dernière date). Aucune IP, aucun user-agent | Studio `/newsletters` onglet **Historique** (totaux, par e-mail envoyé, liens les plus cliqués) ; console admin `/admin/email-health` (tuiles « Clics suivis » / « Lecteurs ayant cliqué » et liens les plus cliqués) ; API `GET /v1/newsletters/stats` et `GET /v1/admin/email-health` |
| **Désinscription** | `Subscriber.receiveArticles = false` + `EmailSuppression` (`scope = publisher`, raison `unsubscribe`) ; lien direct signé HMAC (`/v1/newsletters/unsubscribe`), RFC 8058 + `List-Unsubscribe-Post`, `GET` et `POST` | Console admin `/admin/email-health` via la liste de suppression (motif « Désabonnement ») ; console admin `/admin/subscriptions` |
| **Réponses** | **Non suivies** : elles arrivent dans la boîte `Reply-To` (`support@qoe.fi`, ou l'adresse du créateur en offre Pro). Rien n'est enregistré dans l'application | — |
| **Ouvertures** | **Rien** : aucun pixel n'est inséré. `docs/EMAIL-DELIVERABILITY.md` et la politique cookies le disent explicitement | — |

Précisions utiles :

- Le suivi des clics ne couvre que le **corps des newsletters**
  (`creator.newsletter`) et les **parutions d'articles**
  (`newsletter.article_published`). Les e-mails transactionnels et sensibles
  (confirmation, bienvenue, sécurité, avis légaux, rappels, imports, staff,
  désinscription, maintien d'abonnement) ne sont **pas** réécrits.
- Dans une newsletter, seuls les liens du corps saisi par le créateur sont
  suivis ; le pied de page (désinscription, support) reste direct. Dans une
  parution d'article, le lien de l'article et les liens du contenu sont suivis ;
  la racine de la publication, le support et la désinscription restent directs.
- Un clic = une requête `GET /v1/email/click/{token}`. Il n'y a **pas encore**
  de filtrage des préchargements de liens (scanners de sécurité de messagerie) :
  un tel préchargement peut donc être compté comme un clic.
- La fenêtre admin des clics est de 30 jours, comme le reste de
  `/admin/email-health` (filtre sur `lastClickedAt`). Les statistiques créateur
  portent sur toute la durée conservée de ses messages.

---

## 3. Fait le 2026-12-25 (clics sans pixel)

- [x] **Tables** (`00119_email_tracking.sql`) : `EmailTrackedLink` et
  `EmailClick`. Le comptage est exact par lien et par e-mail (une ligne par
  couple e-mail × lien, incrémentée à chaque clic), sans IP ni user-agent.
- [x] **Jeton opaque** aléatoire (256 bits, base64url) : aucune adresse e-mail,
  aucun identifiant ni URL de destination dans le lien. La destination est
  lue uniquement en base ; la route n'accepte aucun paramètre d'URL (pas
  d'open redirect).
- [x] **Route de redirection interne** `GET /v1/email/click/{token}` → `302`
  vers la destination stockée, `Cache-Control: no-store`,
  `Referrer-Policy: no-referrer`. Jeton inconnu → `404` lisible. Un échec
  d'écriture du compteur ne bloque jamais la redirection.
- [x] **Réécriture des liens** au moment de l'envoi réel (`workers/newsletter.go`,
  package `internal/emailtrack`) pour les newsletters et les parutions
  d'articles. Idempotente par message × e-mail × URL. Les routes
  `/v1/newsletters/{unsubscribe,confirm,keep}` sont explicitement exclues.
- [x] **Désinscription à un clic** RFC 8058 conservée et vérifiée : le lien
  visible et l'en-tête `List-Unsubscribe` pointent toujours directement vers
  `/v1/newsletters/unsubscribe`, et le `POST` one-click fonctionne.
  La désinscription continue d'écrire `EmailSuppression`.
- [x] **Statistiques créateur** : `GET /v1/newsletters/stats?publisherId=`
  (propriétaire uniquement, `403` pour un étranger ; `401` sans session) —
  totaux, destinataires distincts, détail par e-mail envoyé, liens les plus
  cliqués. Affichage dans le studio `/newsletters`, onglet **Historique**.
- [x] **Statistiques admin** : `GET /v1/admin/email-health` expose `clicks`,
  `clickedEmails` et `topLinks` sur 30 jours ; la console
  `/admin/email-health` affiche deux tuiles et la liste des liens les plus
  cliqués. Capacité inchangée : `admin.deliveries.read`.
- [x] **Tests** : `internal/emailtrack` (réécriture, exclusions, jeton opaque,
  redirection, comptage par lien et par e-mail, statistiques publication et
  globale), `modules/newsletters` (route 302/404, statistiques propriétaire /
  étranger, désinscription one-click), `workers` (envoi réel avec lien suivi et
  parution d'article), `modules/admin` (santé e-mail avec clics), studio et
  admin (Vitest).
- [x] **Documentation** : ce fichier, `docs/EMAIL-DELIVERABILITY.md`,
  `docs/EMAIL-TEMPLATES.md`, `docs/AUDIT-CHECKLIST.md` (annexe R49),
  `docs/openapi/API-SURFACE.md` régénérée.

### Comment voir les chiffres

- **Côté auteur (studio)** : `/newsletters` → onglet **Historique** → bloc
  « Clics dans les e-mails » (clics, lecteurs distincts, par e-mail envoyé,
  liens les plus cliqués). Le créateur ne voit que sa publication.
- **Côté admin** : `/admin/email-health` → tuiles « Clics suivis » et
  « Lecteurs ayant cliqué », puis « Liens les plus cliqués ». Fenêtre 30 jours.
- **API** : `GET /v1/newsletters/stats?publisherId=...` (JWT créateur) et
  `GET /v1/admin/email-health` (capacité `admin.deliveries.read`).

### Comment vérifier en local

```bash
cd apps/api
go test ./internal/emailtrack ./internal/modules/newsletters \
  ./internal/workers -run 'TestTrackHTMLText|TestRecordClick|TestHTTP_EmailClick|TestNewsletterSend_TrackingLinks|TestArticleReleaseTrackingLinks' -count=1
go test ./internal/modules/admin -run 'TestEmailHealth' -count=1
go test ./cmd/server -run 'TestAPISurface|TestSecurityAudit' -count=1
```

---

## 4. Ce qui reste, et pourquoi

- [ ] **Ouvertures** : **écartées** (décision vie privée, pas de pixel
  d'ouverture). Ne pas rouvrir sans décision produit et base légale écrites ;
  de toute façon un pixel est bloqué ou préchargé (Apple Mail Privacy
  Protection, Gmail), donc un chiffre d'ouverture resterait « estimé ».
- [ ] **Filtrage des robots / préchargements de liens** : non fait. Des scanners
  de sécurité (Microsoft Safe Links, etc.) peuvent ouvrir un lien avant le
  lecteur ; un clic compte aujourd'hui tout `GET` valide. Il faut choisir une
  heuristique (sans conserver d'IP ni d'user-agent) et la tester.
- [ ] **Opt-out par destinataire pour le suivi** : non fait. La fiche 04 §8-B
  demande une information claire et un retrait effectif pour le suivi
  individuel ; aujourd'hui seul le comptage agrégé est exposé au créateur.
  À décider avant d'exposer une vue nominative des clics par abonné.
- [ ] **Vue nominative par abonné côté créateur** : non exposée (agrégats
  seulement). La donnée existe en base par e-mail × lien ; l'ouvrir exige
  l'arbitrage ci-dessus et une décision de rétention.
- [ ] **Attribution des lectures, abonnements et revenus** (fenêtre 7 jours),
  **cohortes** et **A/B d'objet** : non faits. Nécessitent un modèle
  d'attribution stable et des volumes ; c'est la phase 3 de R49.
- [ ] **Rollup journalier et purge** : non faits. `EmailClick` garde une ligne
  agrégée par lien × e-mail (pas d'historique clic par clic) ; il reste à fixer
  la durée de conservation (90 jours pour les événements bruts selon R49) et un
  éventuel agrégat journalier avant purge.
- [ ] **Suivi des réponses** : non prévu dans l'immédiat. Les réponses vont
  dans la boîte `Reply-To` (`support@qoe.fi` ou l'adresse Pro du créateur), hors
  application ; il n'y a pas de collecte ni de comptage.
- [ ] **E-mails transactionnels et sensibles** : volontairement hors périmètre
  (confirmation, bienvenue, sécurité, avis légaux, imports, staff, rappels).
  R49 interdit de les traquer.
- [ ] **Désinscription comptée dans les statistiques de clics** : non. Elle a
  son propre circuit (`EmailSuppression`) ; le lien de désinscription n'est
  jamais réécrit, c'est une garantie volontaire.
- [ ] **Inactivité** : les clics ne réactivent pas automatiquement un abonné en
  pause et ne modifient pas `lastActivityAt` — la politique d'inactivité
  (`docs/EMAIL-DELIVERABILITY.md`) reste fondée sur les signaux compte, lecture
  et désinscription. Utiliser les clics comme signal d'activité est une
  décision produit à prendre.
