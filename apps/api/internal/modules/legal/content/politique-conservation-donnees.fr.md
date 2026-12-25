# Politique de conservation des données

_Dernière mise à jour : {{updatedAt}}_ · _Entrée en vigueur : {{effectiveAt}}_

Cette politique indique combien de temps **qoe.fi** conserve chaque catégorie de données, ce qui est purgé automatiquement et ce qui relève d'une durée de politique. Elle complète la Politique de confidentialité. Pour la suppression d'un compte et l'export de vos données, voir la **Politique de suppression du compte et de portabilité**.

## 1. Principes

- Les données sont conservées **le temps strictement nécessaire** à la finalité poursuivie (article 5.1.e du RGPD).
- Les **purges automatiques** sont planifiées, exécutées par lots et journalisées.
- Les **obligations légales** (comptabilité, preuves, sécurité) priment sur la suppression : les données concernées sont conservées pour la durée légale, puis supprimées.
- Quand la suppression complète ferait obstacle à un droit ou à une obligation, les données sont **anonymisées** ou isolées.
- Les durées ci-dessous s'appliquent aux données des utilisateurs et aux données hébergées pour le compte des créateurs.

## 2. Données purgées automatiquement

| Donnée                                             | Durée de conservation                              | Détail                                                        |
| -------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------- |
| Sessions de lecture (`ReadingSession`)             | **90 jours**                                       | historique technique et temps de lecture                      |
| Impressions du fil de lecture (`FeedImpression`)   | **60 jours**                                       | télémétrie d'affichage dans le fil                            |
| Signaux produit et télémétrie (`FeatureSignal`)    | **180 jours**                                      | agrégats d'usage du studio                                    |
| Livraisons de notifications (`NotificationDelivery`) | **90 jours**                                     | traces techniques d'envoi                                     |
| Traces de webhooks (`WebhookDelivery`)             | **30 jours**                                       | logs de livraison des événements API                          |
| Signaux anti-abus (`AbuseSignal`)                  | **24 heures à 7 jours**                            | 24 h pour les likes et inscriptions, 7 jours pour les signalements et comportements coordonnés |
| Budgets et plafonds d'usage (`CapabilityBudget`)   | **7 jours**                                        | compteurs de requêtes et de modération                        |
| Médias orphelins (`MediaAsset`)                    | **7 jours** de grâce, puis purge définitive         | fichiers non rattachés ou supprimés (statut `DRAFT_ORPHAN`)   |
| Demandes d'effacement traitées (`AccountDeletionRequest`) | **365 jours** après traitement             | registre de preuve des demandes exécutées                     |
| Journal d'audit administratif (`AdminAuditLog`)    | **5 ans**                                          | protégé, purge manuelle interdite                             |

## 3. Durées de conservation de politique

Ces durées sont appliquées par l'équipe ou par les procédures internes. Elles figurent ici pour que vous sachiez combien de temps vos données peuvent être conservées.

| Donnée                                                      | Durée de conservation                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Compte actif                                                | tant que le compte existe                                                                              |
| Compte inactif (sans connexion ni publication)              | suppression ou anonymisation après **36 mois** d'inactivité, après un email d'avertissement            |
| Contenus publiés                                            | jusqu'à leur suppression par l'auteur ou la fermeture du compte                                        |
| Sauvegardes                                                 | **30 jours** glissants maximum                                                                         |
| Journaux techniques et de sécurité                          | **12 mois**                                                                                            |
| Preuves d'acceptation légale (documents acceptés, version, date) | **5 ans** après la fin de la relation                                                            |
| Pièces comptables et fiscales (paiements, remboursements, litiges) | **10 ans** (obligation légale)                                                                 |
| Signalements et décisions de modération                     | **3 ans**                                                                                              |
| Dossiers de recours                                         | **3 ans**                                                                                              |
| Données de paiement                                         | selon Stripe Payments Europe et les obligations comptables                                              |
| Preuve d'opposition à la mesure d'audience (`qoe_cookie_consent`) | **6 mois**, puis la mesure anonyme reprend et l'avis est reproposé                                |
| Intérêts produit (« Me prévenir »)                          | tant que la fonctionnalité est annoncée ; après retrait, seule la preuve du consentement et du retrait est conservée, le temps nécessaire à la démonstration de la conformité |

## 4. Abonnés à une newsletter

- Un abonné sans activité pendant **180 jours** reçoit un email de rappel avec un lien « Rester abonné ».
- Sans réaction dans les **30 jours** qui suivent, son abonnement est **mis en pause** automatiquement : plus aucun envoi, sans suppression de la ligne.
- L'abonné peut se réabonner ou se désinscrire à tout moment. Chaque message contient un lien de désabonnement en un clic.
- Les désinscriptions et la liste d'opposition (`EmailSuppression`) sont conservées pour empêcher tout envoi futur aux adresses concernées.

## 5. Comptes inactifs et suppression

Un compte sans connexion ni publication pendant 36 mois fait l'objet d'un avertissement par email, puis d'une suppression ou d'une anonymisation. La suppression d'un compte sur demande et l'export des données sont décrits dans la **Politique de suppression du compte et de portabilité**.

## 6. Fin de la relation avec un sous-traitant

À la fin de la relation avec un sous-traitant, les données sont restituées puis supprimées, conformément à l'accord de traitement des données et à l'article 28.3.g du RGPD. Les modalités figurent dans l'**Accord de traitement des données**.

## 7. Sécurité des purges

Chaque purge est exécutée par lots bornés et inscrite dans le journal d'audit administratif (table, nombre de lignes supprimées, date, acteur). Le journal d'audit est conservé 5 ans.

## 8. Vos droits

Pour connaître les données conservées vous concernant, demander leur accès, leur rectification ou leur effacement, écrivez à **[EMAIL DPO]**. Vous pouvez aussi saisir la **CNIL** (France) — cnil.fr — ou l'autorité de contrôle de votre lieu de résidence. La Politique de confidentialité détaille vos droits et leurs modalités d'exercice.
