# Modèles d’e-mails — inventaire et relecture

Relecture complète des e-mails émis par la plateforme (y compris
`email_delivery.go`, traité avec le chantier « préférences de notification »).
Prévisualisation locale : `pnpm email:preview` génère les 23 modèles (16 échantillons
qoe.fi + 7 modèles GoTrue ; HTML + texte + index) dans `.mail-preview/index.html`,
sans base ni réseau. Tous les liens
sortants utilisent les origines publiques centralisées (`publicurl.Base`,
`publicurl.Reader`, `publicurl.Studio`, surchargeables par `QOE_CONFIRM_BASE_URL`,
`QOE_PUBLIC_URL`, `QOE_STUDIO_URL`). Les en-têtes RFC (Reply-To, List-Id,
List-Unsubscribe, Auto-Submitted, X-Qoefi-Message-Type) sont posés par
`workers/email_provider.go`.

## Inventaire

| #   | Modèle / fichier                                                                   | Déclencheur                                                                                                                                                                                                              | Type de message                                                      | Objet                                                                                        | Texte                                  | Désinscription                                                                                                              | Liens / pied de page                                                                                                                                 |
| --- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `workers/email_content.go`, `email_preview.go`, `confirm_email.go`                 | Inscription newsletter (double opt-in)                                                                                                                                                                                   | `subscriber.confirm`                                                 | « Confirmez votre abonnement — {publication} » (FR/EN)                                       | Oui                                    | Non (pas encore abonné)                                                                                                     | Lien de confirmation signé `/v1/newsletters/confirm`, publication, support ; consentement + identité qoe.fi                                          |
| 2   | `workers/email_content.go`, `email_preview.go`, `welcome_email.go`                 | Confirmation d’abonnement                                                                                                                                                                                                | `subscriber.welcome`                                                 | « Bienvenue chez {publication} » (FR/EN)                                                     | Oui                                    | Oui (lien visible + `List-Unsubscribe`)                                                                                     | Publication, désinscription signée, préférences d’affichage ; consentement + identité qoe.fi                                                         |
| 3   | `workers/newsletter.go` (`buildNewsletterEmail`)                                   | Envoi d’une newsletter créateur                                                                                                                                                                                          | `creator.newsletter`                                                 | Sujet saisi par le créateur                                                                  | Oui (dérivée du HTML)                  | Oui (lien + `List-Unsubscribe`)                                                                                             | Publication, lien « Afficher dans le navigateur », désinscription signée ; coquille commune qoe.fi                                                   |
| 4   | `modules/articles/email.go` + `workers/newsletter.go` (`buildArticleReleaseEmail`) | Publication / envoi d’un article aux abonnés                                                                                                                                                                             | `newsletter.article_published`                                       | Titre ou `emailSubject`                                                                      | Oui (explicite, sans fuite du paywall) | Oui (lien + `List-Unsubscribe`)                                                                                             | Article (domaine personnalisé > sous-domaine > `qoe.fi/p/{slug}`), désinscription signée ; consentement + identité qoe.fi                            |
| 5   | `workers/import_send.go`                                                           | Vague d’envoi d’import encadré (reconfirmation)                                                                                                                                                                          | `import.reconfirm`                                                   | « {publication} — un message à lire avant de vous abonner / a message before you subscribe » | Oui (bilingue FR/EN)                   | Oui (lien conditionnel + `List-Unsubscribe`)                                                                                | Confirmation signée, désinscription signée ; raison de réception bilingue + qoe.fi                                                                   |
| 6   | `workers/staff_campaign.go`                                                        | Campagne staff (lancement de fonctionnalité, annonce compte, campagne d’une publication)                                                                                                                                 | `staff.campaign`                                                     | Sujet FR ou EN saisi par le staff                                                            | Oui (dérivée du HTML)                  | Selon le cas : promesse de lancement ou publication (lien + `List-Unsubscribe`) ; sinon lien vers `/settings/notifications` | Désinscription adaptée, ou préférences de notification pour un compte sans publication ; identité qoe.fi                                             |
| 7   | `workers/security_alert.go`                                                        | Nouvelle connexion, mot de passe, e-mail, 2FA, clé API, quarantaine                                                                                                                                                      | `security.alert`                                                     | `[qoe.fi] …`                                                                                 | Oui                                    | Non (e-mail de sécurité)                                                                                                    | Audit de sécurité (`QOE_STUDIO_URL/settings#security-audit`), support ; mention qoe.fi, non désabonnable                                             |
| 8   | `workers/legal_notice.go`                                                          | Publication d’une nouvelle version d’un document à accepter                                                                                                                                                              | `legal.version_notice`                                               | « {document} : nouvelle version ({version}) — qoe.fi »                                       | Oui (liens conservés)                  | Non (message de service)                                                                                                    | Portail de re-consentement (`QOE_PUBLIC_URL` par défaut), support ; mention qoe.fi                                                                   |
| 9   | `workers/legal_review.go`                                                          | Rappel d’échéance de revue réglementaire (superadmins)                                                                                                                                                                   | `legal.review_reminder`                                              | `[qoe.fi] {palier} — {document}`                                                             | Oui (lien conservé)                    | Non (rappel interne)                                                                                                        | Console conformité (`adminBase/admin/compliance`), support ; mention qoe.fi                                                                          |
| 10  | `workers/email_delivery.go`                                                        | Notifications en file (`NotificationDelivery`) et avis de modération `SYSTEM_ALERT`                                                                                                                                      | `service.transactional` / `webhook.disabled` (selon lot préférences) | Selon notification / `metadata.title`                                                        | Oui (lot préférences)                  | Lien « préférences de notification » vers `/settings/notifications` (lot préférences)                                       | Géré avec l’interrupteur global `emailEnabled`                                                                                                       |
| 11  | `modules/settings/email_send.go` + `email_settings.go`                             | E-mail de test créateur et aperçu studio                                                                                                                                                                                 | `service.transactional` (sujet préfixé `[TEST]`)                     | Réutilise les modèles 1 et 2                                                                 | Oui                                    | Identique au modèle prévisualisé                                                                                            | Même moteur de rendu que les envois réels                                                                                                            |
| 12  | `docker/gotrue-templates/*.{html,txt}`                                             | Authentification Supabase/GoTrue : 7 modèles — confirmation d’inscription, changement d’e-mail, lien magique, récupération de mot de passe, réauthentification, invitation et notification de changement de mot de passe | Auth GoTrue (hors registre `MessageTypePolicy`)                      | Sujets GoTrue                                                                                | Oui (paires `.txt`)                    | Non (transactionnel de sécurité)                                                                                            | `{{ .ConfirmationURL }}` (sauf notification de mot de passe, qui n’a que `{{ .Email }}`), support + qoe.fi ; raison de réception et note de sécurité |

Hors modèles qoe.fi : les reçus et e-mails de paiement Stripe sont émis par
Stripe. Les notifications in-app ne génèrent pas d’e-mail en dehors de
`NotificationDelivery`.

**Suivi des clics (sans pixel).** Au moment de l'envoi réel, les liens http(s)
du corps des newsletters (modèle 3) et des parutions d'articles (modèle 4) sont
réécrits vers le redirecteur interne `/v1/email/click/{token}` (jeton opaque,
destination stockée en base). Les liens de désinscription, de confirmation, de
maintien, le pied de page plateforme et tous les autres modèles (transactionnel,
sécurité, légal, import, staff, bienvenue, rappels) restent directs et ne sont
jamais suivis. Détail : `docs/EMAIL-TRACKING.md`.

## Corrections appliquées

- **Coquille commune** (`modules/articles/email.go`, reprise par
  `workers/newsletter.go`) : plus de lien `<a href="">Se désabonner</a>` ni de
  lien d’en-tête vide quand l’URL est absente ; `lang` configurable (`fr`/`en`) ;
  raison de réception personnalisable ; pied de page harmonisé avec identité
  `qoe.fi`, lien support et consentement ; suppression du doublon de gabarit
  entre `newsletter.go` et `articles/email.go`.
- **Identité** : remplacement des « qoefi » visibles par « qoe.fi » (pied de
  newsletter, avis légaux, rappels, version texte des articles) ; modèles
  GoTrue harmonisés sur « qoe.fi ».
- **Newsletter / parution** : version texte complétée (raison de réception,
  identité, mention Premium pour les articles verrouillés) ; URLs de repli
  basées sur `QOE_PUBLIC_URL` ; plus de placeholder de désabonnement vide sans
  `NEWSLETTER_UNSUB_SECRET`.
- **Import encadré** : nom de publication et URLs échappés dans le HTML ;
  désinscription conditionnelle (aucun lien vide) ; pied de page corrigé (il
  affirmait à tort que le destinataire était déjà abonné) ; identité dans le
  texte.
- **Campagnes staff** : vraie alternative texte (avant : HTML brut dans la
  partie texte) ; `lang` aligné sur la langue du destinataire ; raison de
  réception localisée ; lien réel vers les préférences de notification pour les
  campagnes de compte (sans publication) ; désinscription toujours visible dans
  le pied de page quand elle s’applique.
- **Notifications transactionnelles abonné** : titre échappé dans le `<h1>` ;
  URL support/origine pilotée par `QOE_PUBLIC_URL` ; pied de page « Propulsé
  par qoe.fi » ; correction « nouvelles publishers » → « nouvelles
  publications ».
- **Alertes sécurité** : lien d’audit basé sur `QOE_STUDIO_URL`
  (`publicurl.Studio`) au lieu de l’ancienne variable `STUDIO_URL` ; pied de
  page HTML et texte avec identité qoe.fi, support et mention non
  désabonnable.
- **Avis légaux et rappels** : liens échappés, base portail en repli sur
  `publicurl.Reader`, identité qoe.fi dans le pied de page et le sujet ; type
  de message du rappel corrigé en `legal.review_reminder` ; lien de la console
  conservé dans la version texte ; document HTML complet (`<!doctype html>`,
  `lang="fr"`) au lieu d'un fragment `<div>`.
- **GoTrue** : pied de page uniforme (raison de réception, lien support,
  qoe.fi), note de sécurité ajoutée aux écrans qui en manquaient, parité
  HTML/texte.
- **GoTrue — invitation et changement de mot de passe** : `invite.html/.txt`
  (invitation à rejoindre qoe.fi, CTA `{{ .ConfirmationURL }}`, mention
  « aucun compte créé tant que vous n’avez pas accepté ») et
  `password_changed.html/.txt` (notification de sécurité après changement de
  mot de passe, `{{ .Email }}`, lien vers `https://qoe.fi/settings/security`,
  contact support, mention non désabonnable).

## Tester un envoi réel en local

1. Démarrer le puits SMTP local : `pnpm mail:dev` (écoute sur
   `127.0.0.1:1025`, capture dans `.mail-outbox/*.eml`).
2. Dans un autre terminal : `pnpm email:test -- --to=moi@example.com` envoie un
   e-mail de bienvenue et une notification, rendus par les mêmes fonctions que
   la production. Options : `--kind=welcome|notification|both`, `--from=...`.
3. L’outil ne lit que l’environnement du shell (jamais les fichiers `.env`) et
   n’utilise ni base, ni file, ni API. Un fournisseur distant
   (`EMAIL_PROVIDER=resend` ou `SMTP_HOST` non loopback) est refusé sauf
   `EMAIL_TEST_ALLOW_REMOTE=1` explicite.

## Points à vérifier côté exploitation

- Les modèles `docker/gotrue-templates/` ne sont actifs que si GoTrue/Supabase
  pointe vers ces fichiers ; dans `supabase/config.toml` les blocs
  `[auth.email.template.*]` sont commentés par défaut. Pour l’invitation,
  décommenter `[auth.email.template.invite]` et pointer `content_path` vers le
  modèle. La notification de changement de mot de passe est un modèle interne
  GoTrue nommé `password_changed_notification` : l’activer explicitement avec
  `GOTRUE_MAILER_NOTIFICATIONS_PASSWORD_CHANGED_ENABLED=true`,
  `GOTRUE_MAILER_TEMPLATES_PASSWORD_CHANGED_NOTIFICATION` (chemin du gabarit) et
  `GOTRUE_MAILER_SUBJECTS_PASSWORD_CHANGED_NOTIFICATION` ; sans cela GoTrue ne
  l’envoie jamais.
- `QOE_PUBLIC_URL`, `QOE_CONFIRM_BASE_URL`, `QOE_STUDIO_URL` et
  `NEWSLETTER_UNSUB_SECRET` doivent être définis dans chaque environnement pour
  que les liens pointent vers le bon hôte.
