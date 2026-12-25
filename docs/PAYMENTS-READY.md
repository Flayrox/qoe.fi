# Paiements — état prêt en mode test et passage en réel

_État au 2026-12-24 · branche `dev` · **mode test Stripe uniquement** : aucune clé live, aucun VPS de production et aucune donnée bancaire n'ont été utilisés._

Ce document résume ce qui est prêt côté paiements (abonnements Plus, octrois manuels, litiges, abonnements créateur) et la courte liste des actions nécessaires avant d'encaisser de vrais paiements.

## 1. Abonnement lecteur Qoefi Plus

- **Checkout** : `POST /v1/billing/checkout` plan `plus` (tarif `STRIPE_PLUS_PRICE_ID`, 3,99 €/mois en test), métadonnées dupliquées session + abonnement (`userId`, `plan`, `subscriberEmail`).
- **Droit** : source unique `SubscriptionGrant` (`grantedBy = 'stripe'`, note `stripe:<subscriptionId>`), un mois par paiement ; renouvellement prolongé par `customer.subscription.updated`, coupure immédiate à l'annulation/impayé (`customer.subscription.deleted`, `subscription.updated` inactif, `invoice.payment_failed`).
- **Portail abonné** : `POST /v1/billing/portal` (client lié par `User.stripeCustomerId`).
- **Idempotence** : clé Redis `stripe:event:<id>` libérée en cas d'échec (le rejeu asynq n'est plus avalé) ; événements Stripe signés et anti-rejeu sur `POST /v1/webhooks/stripe`.
- **Vérifié** : tests Go `billing`/`workers` et événements réels de test (voir § 5).

## 2. Octrois Plus manuels (console admin)

- **Console** `/admin/subscriptions` : recherche de compte, octroi Plus avec fin (date ou durée) et motif obligatoires, révocation, historique ; badges `Manuel` / `Stripe`.
- **Audit** : chaque octroi/révocation journalise avant/après (capacité, motif, identité du compte, dates) dans le journal admin.
- **Séparation des sources** : un octroi manuel (`grantedBy = 'staff-manual'`) n'est jamais écrasé par un renouvellement Stripe ni coupé par un litige Stripe ; un litige ne coupe que les octrois `grantedBy = 'stripe'` du compte concerné.
- **Preuve** : testé en Go (`TestStripe_Dispute_RemovesPlus_RecordsDispute_KeepsManual`, `TestStripe_SubscriptionUpdated_DoesNotOverwriteManualGrant`) et sur la base de dev (octroi manuel resté effectif, octroi Stripe coupé, voir § 3).

## 3. Litiges Stripe (chargebacks)

- **Migration** : `00112_stripe_disputes.sql` (table `StripeDispute` : charge, client, compte, email, montant, devise, motif, statut, échéance de preuve, résolution, note).
- **Webhook** : `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed` → enregistrement/upsert du litige, résolution du compte par metadata, `User.stripeCustomerId` ou lecture de la charge (`GET /v1/charges/{id}`), coupure des octrois Plus **Stripe** uniquement, alerte dans la console.
- **Console** :
  - alerte sur le tableau de bord admin tant qu'un litige n'est pas réglé (`dashboard-disputes-alert`) et panneau dédié dans `/admin/subscriptions` ;
  - dossier de preuve copiable (email, date de compte, octrois avant/après, abonnements liés, compteurs d'usage lectures/likes/bookmarks/surlignages, date de préparation) — rien n'est envoyé automatiquement à Stripe ;
  - marquage « réglé » avec note, audité et protégé par une vérification renforcée (step-up N2).
- **Vérifié en tests automatisés** : gel `frozen` puis reprise `released` sur litige gagné, refus 403 enregistré `failed` sans forçage, présence dans l'overview admin, et écran revenus (gains, soldes, versements, remboursements, litiges).
- **Vérifié contre Stripe test (2026-12-25)** avec la clé restreinte actuelle sur le compte sandbox `acct_1TYrWeHIUbTzEV5O` : `GET /v1/accounts/{id}`, `GET /v1/balance` et `GET /v1/payouts` répondent `200` ; `POST /v1/accounts/{id}` (même cadence `daily`, aucun changement) répond `403` « This application is not authorized to edit this account. » ; `POST /v1/accounts/{id}/login_links` répond `403` (permission absente de la clé restreinte). Le code enregistre donc le gel `failed` avec l'erreur et l'admin est alerté, sans contournement ; le lien de tableau de bord Stripe retombe sur `https://connect.stripe.com/express`.
- **Vérifié sur un vrai litige de test** (2026-12-24) : PaymentIntent de 3,99 € avec la carte de test de litige Stripe (`pm_card_createDispute`), événement réel `charge.dispute.created` (`du_1UqM9AHIUb0MMBND7x4UtQrc`, `fraudulent`, `needs_response`) récupéré depuis l'API Stripe puis posté signé au webhook local :
  - ligne `StripeDispute` créée avec `userId`, email, montant, échéance de preuve ;
  - octroi Plus Stripe du compte coupé (`endsAt` passé au moment du litige), octroi Plus manuel du même compte intact ;
  - `GET /v1/admin/payments/disputes` renvoie le litige non réglé et son dossier de preuve (deux octrois, dont le manuel effectif, compteurs d'usage à zéro).
- **Remboursements (mode test)** : chaque paiement est journalisé dans `StripePayment` (montant brut, commission 10 %/5 % Pro, part nette créateur, montants remboursés/litigés, total reversé) et chaque remboursement dans `StripeRefund` (migration `00116_stripe_payments_refunds.sql`). Depuis `/admin/subscriptions` (panneau Paiements Stripe), un superadmin peut rembourser un paiement totalement ou partiellement : motif obligatoire, confirmation forte, step-up N2, appel `POST /v1/refunds` avec `Idempotency-Key`, audit `payment.refund` (avant/après), puis même comptabilité que le webhook : LTV de l'abonné et portefeuille du créateur diminués au prorata de la commission, abonnement et octrois Stripe coupés si remboursement total. Les événements Stripe `charge.refunded`, `refund.created` et `refund.updated` produisent les mêmes effets, sans double compte (idempotence par id de remboursement Stripe).
- **Cohérence des compteurs** : `billing.Ledger` est la source unique pour paiement, remboursement et litige ; test de cycle complet paiement → remboursement admin → litige retenu/gagné → remboursement Stripe (`TestStripe_CyclePaiementRemboursementLitige`).
- **Gel des versements créateur (litiges)** : migration `00117_creator_payout_freezes.sql` (`CreatorPayoutFreeze`). Quand un litige s'ouvre sur un paiement relié à un compte Connect, le worker passe la cadence de versement du compte à `manual` (`POST /v1/accounts/{id}` avec `settings[payouts][schedule][interval]`), enregistre le motif, la date et la cadence précédente, et l'admin voit le gel dans `/admin/subscriptions` (section « Gel des versements créateur », + alerte litige du tableau de bord). Quand le litige est gagné (`won`, `warning_closed`, `charge_refunded`) et qu'aucun autre litige n'est retenu pour ce créateur, la cadence précédente est restaurée et le gel passe à `released`. Si Stripe refuse par permission insuffisante (erreur 403), le gel local est marqué `failed` avec l'erreur, visible en admin et côté créateur, sans forcer ni faire échouer le webhook en boucle.
- **Écran revenus créateur** : `GET /v1/billing/creator/earnings?publisherId=…` (propriétaire de la publication) et section « Revenus » dans le panneau Monétisation existant du studio : total gagné net, solde en attente et disponible Stripe, prochains versements et calendrier, remboursements, litiges, état du gel et lien vers le tableau de bord Stripe (lien de connexion Express si la clé l'autorise).

## 4. Abonnements créateur (paywall / Studio)

- **Formule** : `POST /v1/billing/tiers` crée désormais le **tarif Stripe mensuel EUR automatiquement** (produit + prix Stripe sur le compte plateforme) quand le créateur ne fournit pas d'identifiant ; le tarif est relu et vérifié (montant, devise, cadence, actif). Un identifiant fourni reste accepté et vérifié. Sans Stripe configuré, la formule reste créable mais non payable (comportement historique).
- **Connect** :
  - `POST /v1/billing/connect` crée/récupère le compte Express FR et renvoie le lien d'onboarding hébergé Stripe ; les URLs de retour pointent vers le studio (`BILLING_STUDIO_BASE_URL`, défaut `NEXT_PUBLIC_CONSOLE_URL`) : `/monetization?connect=return` et `?connect=refresh` ;
  - `GET /v1/billing/connect/status` (protégé, propriétaire de la publication) renvoie l'état : connecté, `detailsSubmitted`, `chargesEnabled`, `payoutsEnabled`, exigences Stripe en cours ;
  - Studio `/monetization` : panneau « Compte Stripe » avec bouton **Connecter Stripe** / **Reprendre l'inscription Stripe**, badges `Non connecté` / `À terminer` / `Compte actif`, message si Stripe n'est pas configuré, messages de retour `connect=return|refresh` ; le champ manuel `price_…` a été retiré du formulaire.
- **Checkout créateur** : `POST /v1/billing/checkout` plan `publication` refuse tant que la publication n'a pas de compte Connect (`409 CONNECT_REQUIRED`) ; sinon session Stripe avec `transfer_data[destination]` = compte Connect du créateur et `application_fee_percent` = 10 % (5 % si la publication a un droit Pro effectif), métadonnées `creatorId`, `tierId`, `userId`, `subscriberEmail`.
- **Webhooks et comptabilité** :
  - `checkout.session.completed` (publication) : `Subscriber` premium + lien `stripeCustomerId` / `stripeSubscriptionId` / `tierId` + `User.stripeCustomerId` ;
  - `invoice.payment_succeeded` : LTV abonnné + part créateur. Chaque paiement est compté **une seule fois** (la session Checkout ne compte plus de montant, seule la facture le fait) ; commission 10 % (ou 5 % Pro) déduite, solde et mouvement `WalletTransaction` (`DEPOSIT`) écrits dans la même transaction ; `customer.subscription.deleted` / `invoice.payment_failed` passent l'abonné en `CANCELED` / `PAST_DUE`.
- **Vérifié de bout en bout en mode test** (2026-12-24) :
  - création d'une formule « Membre Premium Test » à 5,00 €/mois → tarif Stripe `price_1UqMAdHIUb0MMBNDdKGfNOej` créé automatiquement et relu (EUR, 500 cts, mensuel, actif) ;
  - sans compte Connect → `409 CONNECT_REQUIRED` ;
  - avec un compte Connect de test existant du sandbox (`acct_1TYrWeHIUbTzEV5O`, non onboardé) → `GET /v1/billing/connect/status` renvoie `connected=true`, `chargesEnabled=false` et la liste des exigences ; session Checkout créée pour le lecteur test avec le bon tarif (500 cts, EUR) et les métadonnées ;
  - paiement réel effectué sur la page hébergée Stripe Checkout en mode test (carte de test 4242…), abonnement actif créé par Stripe avec `transfer_data[destination]` = compte Connect et `application_fee_percent = 10` ;
  - événements réels `checkout.session.completed` et `invoice.payment_succeeded` postés signés au webhook local : `Subscriber` premium relié au client/abonnement/formule, LTV +500 cts par paiement (1 000 cts pour deux paiements, pas de double comptage), portefeuille du créateur +450 cts nets par paiement de 500 cts (900 cts au total), mouvements `DEPOSIT` à l'identique.
- **Ce qui ne peut pas être testé sans le compte Stripe du créateur** :
  - la **création/onboarding d'un compte Connect** via `POST /v1/billing/connect` : la clé restreinte de test actuelle (`rk_test_…`) n'a pas la permission `connected_account_write` ; l'endpoint répond proprement `503` et le journal serveur indique la permission manquante. Aucun compte n'a été créé à la place du créateur ;
  - l'onboarding réel Express (identité, IBAN, KYC), l'activation des capacités `card_payments`/`transfers`, les virements vers le compte bancaire du créateur et les litiges/remboursements réels. Le test a utilisé un compte sandbox déjà existant (non onboardé) pour vérifier le reste de la chaîne ; en réel, le créateur finalise lui-même chez Stripe via le lien hébergé, sans que qoe.fi ne demande ni ne stocke de données bancaires.
- **Test Stripe local** : comme aucun tunnel public n'est configuré vers l'API de dev, les événements réels ont été récupérés depuis l'API Stripe puis postés signés sur `POST /v1/webhooks/stripe` local (`200 {"received":true}`) ; le worker asynq les a traités. En production, Stripe livrera directement ces événements au webhook public.

## 5. Vérifications automatisées

- Go : `go build ./...` ; `go test ./internal/modules/billing` (dont `GetAccount`, `CreatePrice`, `Refund`, création auto de tarif + revérification) ; `go test ./internal/workers -run TestStripe` (litiges, remboursements admin/webhook, cycle complet paiement → remboursement → litige, non-écrasement des octrois manuels, abonnement créateur compte le paiement une fois, renouvellement, portefeuille net de commission).
- Studio : `vitest run src/app/(creator)/monetization/__tests__/monetization-client.test.tsx` (14 tests : portail, formules, états Connect, retours Stripe, erreurs) et `tsc --noEmit`.
- Admin : tests ciblés données/actions/panneaux abonnements et litiges.
- Base de dev : migration `00112_stripe_disputes.sql` appliquée (version 112). `00113_email_deliverability.sql` appartient à un autre chantier en cours et n'a pas été appliquée ni commitée ici.

## 6. Actions pour passer en réel (liste courte)

1. **Clés Stripe live** : renseigner `STRIPE_SECRET_KEY` (live ou clé restreinte live) et `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` ; la clé doit couvrir Checkout Sessions, Customers, Prices/Products, Subscriptions, Invoices, Charges (lecture), Accounts (lecture **et écriture Connect** pour créer les comptes Express, les liens d'onboarding et la pause/reprise des versements `settings[payouts][schedule]`), Balance et Payouts (lecture pour l'écran revenus), Refunds (écriture pour les remboursements admin), Webhooks. Renseigner `STRIPE_PLUS_PRICE_ID` avec le tarif live du Plus.
2. **Webhook public** : créer l'endpoint public HTTPS `https://<api>/v1/webhooks/stripe`, y abonner au minimum `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_succeeded`, `invoice.payment_failed`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed` ; renseigner `STRIPE_WEBHOOK_SECRET` (secret de signature live) et vérifier une livraison test depuis le dashboard Stripe.
3. **Origines et URLs** : `BILLING_RETURN_BASE_URL` (retour paiement/portail, ex. `https://qoe.fi`) et `BILLING_STUDIO_BASE_URL` (ou `NEXT_PUBLIC_CONSOLE_URL`, ex. `https://studio.qoe.fi`) en HTTPS ; vérifier que `/billing?checkout=success` et `/monetization?connect=return|refresh` existent en prod.
4. **Compte plateforme Stripe Connect** : activer le compte plateforme (profil, coordonnées, conditions Stripe Connect), vérifier que les comptes Express FR peuvent recevoir `card_payments` et `transfers`, et tester un onboarding créateur réel de bout en bout (KYC créateur fait chez Stripe, jamais par qoe.fi).
5. **Base de production** : appliquer les migrations manquantes (dont `00112_stripe_disputes.sql`) selon la procédure de déploiement habituelle ; vérifier l'accès de l'API et du worker à la même base/Redis.
6. **Clé Stripe de production** : ajouter la permission `Refunds: write` à la clé restreinte et activer les événements webhook `charge.refunded`, `refund.created`, `refund.updated` (déjà gérés par le worker en test) ; garder `charge.dispute.*`.
7. **Vérifications légales et commerciales** : publier des CGV/mentions/accord créateur complets (société, e-mail, TVA, commission 10 %/5 %, traitement des remboursements et litiges, durées, résiliation), vérifier les obligations TVA/facturation, le DPA Stripe et la conservation des preuves ; les documents `docs/legal/` restent à compléter avant publication.
8. **Exploitation** : décider qui traite les litiges et sous quel délai (l'alerte console existe ; brancher aussi une alerte e-mail/astreinte), définir la procédure de remboursement, et faire un petit paiement réel + remboursement + litige de test avant ouverture (puis nettoyer les données de test).
8. **Sécurité** : ne jamais committer les clés, garder les secrets dans l'environnement de production, tourner les clés restreintes éventuellement exposées, et vérifier que la console admin reste réservée aux rôles autorisés.
