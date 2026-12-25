# Data retention policy

_Last updated: {{updatedAt}}_ · _Effective: {{effectiveAt}}_

This policy states how long **qoe.fi** keeps each category of data, what is purged automatically and what follows a policy duration. It supplements the Privacy policy. For account deletion and data export, see the **Account deletion and data portability policy**.

## 1. Principles

- Data is kept for **no longer than strictly necessary** for the purpose pursued (Article 5.1.e GDPR).
- **Automatic purges** are scheduled, executed in batches and logged.
- **Legal obligations** (accounting, evidence, security) take precedence over deletion: the data concerned is kept for the statutory period, then deleted.
- Where full deletion would prevent a right or an obligation, data is **anonymised** or isolated.
- The durations below apply to user data and to data hosted on behalf of creators.

## 2. Automatically purged data

| Data                                                  | Retention period                                  | Detail                                                               |
| ----------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------- |
| Reading sessions (`ReadingSession`)                   | **90 days**                                       | technical history and reading time                                   |
| Feed impressions (`FeedImpression`)                   | **60 days**                                       | display telemetry in the feed                                        |
| Product signals and telemetry (`FeatureSignal`)       | **180 days**                                      | studio usage aggregates                                              |
| Notification deliveries (`NotificationDelivery`)      | **90 days**                                       | technical delivery traces                                            |
| Webhook deliveries (`WebhookDelivery`)                | **30 days**                                       | API event delivery logs                                              |
| Anti-abuse signals (`AbuseSignal`)                    | **24 hours to 7 days**                            | 24 h for likes and signups, 7 days for reports and coordinated behaviour |
| Budgets and usage limits (`CapabilityBudget`)         | **7 days**                                        | request and moderation counters                                      |
| Orphan media (`MediaAsset`)                           | **7 days** grace, then permanent purge            | unattached or deleted files (status `DRAFT_ORPHAN`)                  |
| Processed deletion requests (`AccountDeletionRequest`) | **365 days** after processing                    | evidence register of executed requests                               |
| Administrative audit log (`AdminAuditLog`)            | **5 years**                                       | protected, manual purge forbidden                                    |

## 3. Policy retention periods

These periods are applied by the team or by internal procedures. They are listed here so you know how long your data may be kept.

| Data                                                                            | Retention period                                                                                          |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Active account                                                                  | for as long as the account exists                                                                         |
| Inactive account (no sign-in or publication)                                    | deleted or anonymised after **36 months** of inactivity, following a warning email                        |
| Published content                                                               | until deleted by the author or the account is closed                                                      |
| Backups                                                                         | **30 rolling days** maximum                                                                               |
| Technical and security logs                                                     | **12 months**                                                                                             |
| Proof of legal acceptance (accepted documents, version, date)                   | **5 years** after the end of the relationship                                                             |
| Accounting and tax records (payments, refunds, disputes)                        | **10 years** (legal obligation)                                                                           |
| Reports and moderation decisions                                                | **3 years**                                                                                               |
| Appeal files                                                                    | **3 years**                                                                                               |
| Payment data                                                                    | per Stripe Payments Europe and accounting obligations                                                     |
| Proof of objection to audience measurement (`qoe_cookie_consent`)               | **6 months**, then anonymous measurement resumes and the notice is shown again                            |
| Product interests ("Notify me")                                                 | for as long as the feature is announced; after withdrawal, only the proof of consent and withdrawal is kept, for as long as needed to demonstrate compliance |

## 4. Newsletter subscribers

- A subscriber with no activity for **180 days** receives a reminder email with a "Stay subscribed" link.
- Without any reaction within the following **30 days**, their subscription is **paused** automatically: no further emails are sent, without deleting the record.
- The subscriber can resubscribe or unsubscribe at any time. Every message contains a one-click unsubscribe link.
- Unsubscriptions and the suppression list (`EmailSuppression`) are kept to prevent any future sending to the addresses concerned.

## 5. Inactive accounts and deletion

An account with no sign-in or publication for 36 months receives an email warning, followed by deletion or anonymisation. Account deletion on request and data export are described in the **Account deletion and data portability policy**.

## 6. End of the relationship with a processor

At the end of the relationship with a processor, data is returned and then deleted, in accordance with the data processing agreement and Article 28.3.g GDPR. The arrangements are set out in the **Data processing agreement**.

## 7. Security of purges

Each purge is executed in bounded batches and recorded in the administrative audit log (table, number of rows deleted, date, actor). The audit log is kept for 5 years.

## 8. Your rights

To find out which data concerning you is kept, or to request access, rectification or erasure, write to **[DPO EMAIL]**. You may also contact the **CNIL** (France) — cnil.fr — or the supervisory authority of your place of residence. The Privacy policy details your rights and how to exercise them.
