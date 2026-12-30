package newsletters

import (
	"context"

	"github.com/jackc/pgx/v5/pgtype"
	db "github.com/qoefi/api/internal/database"
)

// newsletterQuerier : surface sqlc du module newsletters (mockable en test).
type newsletterQuerier interface {
	ActivateVerifiedSubscriber(ctx context.Context, arg db.ActivateVerifiedSubscriberParams) error
	AttachSubscriberToAccount(ctx context.Context, arg db.AttachSubscriberToAccountParams) error
	ConfirmSubscriberByToken(ctx context.Context, arg db.ConfirmSubscriberByTokenParams) (string, error)
	GetSubscriberLocale(ctx context.Context, arg db.GetSubscriberLocaleParams) (string, error)
	SubscribePending(ctx context.Context, arg db.SubscribePendingParams) error
	CreateNewsletterIssue(ctx context.Context, arg db.CreateNewsletterIssueParams) (db.NewsletterIssue, error)
	ScheduleNewsletterIssue(ctx context.Context, arg db.ScheduleNewsletterIssueParams) (db.NewsletterIssue, error)
	CancelNewsletterIssueSchedule(ctx context.Context, id string) (db.NewsletterIssue, error)
	DeleteNewsletterIssueDraft(ctx context.Context, id string) (int64, error)
	FinishNewsletterIssue(ctx context.Context, arg db.FinishNewsletterIssueParams) (string, error)
	GetNewsletterIssue(ctx context.Context, id string) (db.NewsletterIssue, error)
	GetEmailSenderIdentityByPublisher(ctx context.Context, publisherid pgtype.Text) (db.EmailSenderIdentity, error)
	CreateEmailSenderIdentity(ctx context.Context, arg db.CreateEmailSenderIdentityParams) (int64, error)
	GetUserPublisherID(ctx context.Context, id string) (string, error)
	ListNewsletterIssuesByPublisher(ctx context.Context, arg db.ListNewsletterIssuesByPublisherParams) ([]db.NewsletterIssue, error)
	ResetNewsletterIssueToDraft(ctx context.Context, id string) error
	ListArticlesForDigest(ctx context.Context, arg db.ListArticlesForDigestParams) ([]db.ListArticlesForDigestRow, error)
	GetArticleForNewsletter(ctx context.Context, id string) (db.GetArticleForNewsletterRow, error)
	ListArticlesForNewsletter(ctx context.Context, arg db.ListArticlesForNewsletterParams) ([]db.ListArticlesForNewsletterRow, error)
	ResetFailedNewsletterDeliveries(ctx context.Context, issueid string) error
	SetNewsletterIssueSending(ctx context.Context, id string) (string, error)
	UnsubscribeNewsletterSubscriber(ctx context.Context, arg db.UnsubscribeNewsletterSubscriberParams) error
	UpdateNewsletterIssueDraft(ctx context.Context, arg db.UpdateNewsletterIssueDraftParams) (db.NewsletterIssue, error)
	UserOwnsPublisher(ctx context.Context, arg db.UserOwnsPublisherParams) (bool, error)
	GetUserEmail(ctx context.Context, id string) (string, error)
	ListReaderSubscriptions(ctx context.Context, arg db.ListReaderSubscriptionsParams) ([]db.ListReaderSubscriptionsRow, error)
	ResolvePublisherIDForSubscription(ctx context.Context, identifier string) (string, error)
	GetReaderSubscriptionByPublisher(ctx context.Context, arg db.GetReaderSubscriptionByPublisherParams) (db.GetReaderSubscriptionByPublisherRow, error)
	UpdateReaderSubscription(ctx context.Context, arg db.UpdateReaderSubscriptionParams) (db.UpdateReaderSubscriptionRow, error)
	DeleteReaderSubscription(ctx context.Context, arg db.DeleteReaderSubscriptionParams) (string, error)
}

var _ newsletterQuerier = (*db.Queries)(nil)
