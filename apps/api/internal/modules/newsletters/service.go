// Package newsletters — envoi d'emails aux abonnés par les créateurs.
package newsletters

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"html"
	"log"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/hibiken/asynq"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/qoefi/api/internal/abuse"
	"github.com/qoefi/api/internal/antispam"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/emailguard"
	"github.com/qoefi/api/internal/emailsender"
	"github.com/qoefi/api/internal/emailtrack"
	"github.com/qoefi/api/internal/modules/articles"
	"github.com/qoefi/api/internal/queue"
	"github.com/qoefi/api/internal/subscriptions"
)

const (
	// maxListIssues borne la liste HTTP : chaque ligne porte le HTML complet
	// (jusqu'à 512 Ko), donc 100 lignes est déjà une réponse lourde.
	maxListIssues = int32(100)
	// maxEmailLen : borne RFC 5321 d'une adresse.
	maxEmailLen = 254
	// maxPublisherIDLen : borne d'un id de publication (cuid/uuid).
	maxPublisherIDLen = 100
)

var (
	errNotFound             = errors.New("newsletter introuvable")
	errSubscriptionNotFound = errors.New("abonnement introuvable")
	errForbidden            = errors.New("vous ne gérez pas cette publication")
	errNotDraft             = errors.New("seuls les brouillons ou les envois en échec peuvent être modifiés ou envoyés")
	errConfirmInvalid       = errors.New("lien de confirmation invalide ou déjà utilisé")
	errProRequired          = errors.New("l'envoi d'un message direct sans article public est réservé aux publications Pro")
	errDigestEmpty          = errors.New("aucun article publié sur la période : impossible de générer un digest")
	errInvalidSchedule      = errors.New("date d'envoi programmée invalide")
	errArticleNotFound      = errors.New("article introuvable")
	errArticleForbidden     = errors.New("cet article n'appartient pas à cette publication")
	errArticleHidden        = errors.New("cet article est masqué par la modération")
)

// Service porte les opérations newsletters (côté créateur).
type Service struct {
	q    newsletterQuerier
	ac   *asynq.Client
	pool subscriptions.HasDB
	// emailVerifier lit l'adresse et sa confirmation côté fournisseur
	// (branché par le serveur ; nil = parcours connectés désactivés).
	emailVerifier emailVerifier
	// onReconfirmConfirmed constate une confirmation individuelle auprès du
	// suivi des vagues de reconfirmation (compteurs). Branché par le serveur ;
	// nil en test. On ne fabrique rien ici : `confirmedAt` a déjà été franchi
	// par le chemin normal juste au-dessus.
	onReconfirmConfirmed func(ctx context.Context, publisherID, email string) error
	// budgetPool (optionnel) : plafonne les e-mails de confirmation.
	budgetPool abuse.BudgetDB
	// mfaVerifier (optionnel) : vérifie le facteur fort du compte (2FA exigée
	// avant tout envoi de newsletter). Nil = lecture auth.mfa_factors.
	mfaVerifier mfaVerifier
}

// SetReconfirmConfirmedHook branche le constat de confirmation (module
// imports). Même pattern que les autres injections : pas de cycle d'import,
// appel best-effort qui n'invalide jamais une confirmation.
func (s *Service) SetReconfirmConfirmedHook(fn func(ctx context.Context, publisherID, email string) error) {
	s.onReconfirmConfirmed = fn
}

// emailVerifier est la surface minimale du module users lue par les parcours
// connectés : adresse du compte et confirmation côté fournisseur. Interface
// (et non import direct) pour rester mockable en test.
type emailVerifier interface {
	GetEmailVerification(ctx context.Context, userID string) (string, bool, error)
}

// SetEmailVerifier branche la vérification d'adresse du compte (module users).
func (s *Service) SetEmailVerifier(v emailVerifier) { s.emailVerifier = v }

// budgetPool sert les budgets anti-abus (fiche 06 P0 : confirmations
// plafonnées). Branché par le serveur ; nil = dégradation ouverte (tests,
// environnements sans base directe). abuse n'importe aucun module métier :
// pas de cycle d'import.
func (s *Service) SetBudgetPool(p abuse.BudgetDB) { s.budgetPool = p }

// SetMFAVerifier branche le vérificateur de facteur fort (2FA avant envoi).
// Nil = lecture auth.mfa_factors (table GoTrue).
func (s *Service) SetMFAVerifier(v interface {
	HasVerifiedMFA(ctx context.Context, userID string) (bool, error)
}) {
	if v == nil {
		s.mfaVerifier = nil
		return
	}
	s.mfaVerifier = mfaVerifier(v)
}

// SetPool branche la base pour les vérifications de droits (ex. statut PRO).
func (s *Service) SetPool(p subscriptions.HasDB) { s.pool = p }

func NewService(q newsletterQuerier, ac *asynq.Client) *Service {
	return &Service{q: q, ac: ac}
}

// trackingDB rend la surface de base du suivi des clics quand le pool branché
// la satisfait (pgxpool en production et dans les tests d'intégration).
func (s *Service) trackingDB() (emailtrack.DBTX, bool) {
	if s.pool == nil {
		return nil, false
	}
	db, ok := s.pool.(emailtrack.DBTX)
	return db, ok
}

// EmailClickStats agrège les clics des e-mails de la publication du créateur
// (newsletters et parutions d'articles) : totaux, liens et messages.
func (s *Service) EmailClickStats(ctx context.Context, userID, publisherID string) (emailtrack.PublisherStats, error) {
	var empty emailtrack.PublisherStats
	pubID, err := s.resolvePublisher(ctx, userID, publisherID)
	if err != nil {
		return empty, err
	}
	db, ok := s.trackingDB()
	if !ok {
		return empty, errors.New("base de données indisponible")
	}
	return emailtrack.PublisherClickStats(ctx, db, pubID)
}

// RecordEmailClick résout un jeton de lien suivi et incrémente son compteur.
// La destination vient uniquement de la base (jamais de la requête).
func (s *Service) RecordEmailClick(ctx context.Context, token string) (string, error) {
	db, ok := s.trackingDB()
	if !ok {
		return "", errors.New("base de données indisponible")
	}
	return emailtrack.RecordClick(ctx, db, token)
}

// Issue est une newsletter (brouillon, en cours ou envoyée).
type Issue struct {
	ID           string  `json:"id"`
	PublisherID  string  `json:"publisherId"`
	Subject      string  `json:"subject"`
	PreviewText  *string `json:"previewText"`
	Html         string  `json:"html"`
	Status       string  `json:"status"`
	ReviewStatus string  `json:"reviewStatus,omitempty"`
	// ArticleID : article annoncé par la newsletter. Nil = message libre
	// (Pro) ou digest multi-articles.
	ArticleID *string `json:"articleId"`
	// IsDigest : brouillon généré depuis plusieurs articles (ouvert à tous).
	IsDigest        bool    `json:"isDigest"`
	TotalRecipients int32   `json:"totalRecipients"`
	SentCount       int32   `json:"sentCount"`
	FailedCount     int32   `json:"failedCount"`
	CreatedAt       string  `json:"createdAt"`
	UpdatedAt       string  `json:"updatedAt"`
	SentAt          *string `json:"sentAt"`
	ScheduledAt     *string `json:"scheduledAt"`
}

// CreateInput est le contenu rédigeable d'une newsletter.
type CreateInput struct {
	PublisherID string `json:"publisherId"`
	Subject     string `json:"subject"`
	PreviewText string `json:"previewText"`
	Html        string `json:"html"`
	// ArticleID (optionnel) rattache le brouillon à un article de la même
	// publication : chemin par défaut, ouvert à tous les comptes.
	ArticleID *string `json:"articleId"`
	// IsDigest (interne) marque un brouillon généré par CreateDigestDraft :
	// jamais accepté depuis une requête cliente.
	IsDigest bool `json:"-"`
}

// resolvePublication vérifie que l'utilisateur gère la publication (perso ou
// owner d'un média) et renvoie son id.
func (s *Service) resolvePublisher(ctx context.Context, userID, publisherID string) (string, error) {
	if publisherID == "" {
		pubID, err := s.q.GetUserPublisherID(ctx, userID)
		if errors.Is(err, pgx.ErrNoRows) {
			// Utilisateur sans ligne (ou disparu) : pas de publication.
			return "", errForbidden
		}
		if err != nil {
			// Panne base : 500, jamais un 403 qui ferait croire à un refus.
			return "", err
		}
		if pubID == "" {
			return "", errForbidden
		}
		return pubID, nil
	}
	owns, err := s.q.UserOwnsPublisher(ctx, db.UserOwnsPublisherParams{
		ID:          userID,
		PublisherId: pgtype.Text{String: publisherID, Valid: true},
	})
	if err != nil {
		return "", err
	}
	if !owns {
		return "", errForbidden
	}
	return publisherID, nil
}

func fromModel(r db.NewsletterIssue) Issue {
	issue := Issue{
		ID:              r.ID,
		PublisherID:     r.PublisherId,
		Subject:         r.Subject,
		Html:            r.Html,
		Status:          r.Status,
		TotalRecipients: r.TotalRecipients,
		SentCount:       r.SentCount,
		FailedCount:     r.FailedCount,
		CreatedAt:       r.CreatedAt.Time.Format(time.RFC3339),
		UpdatedAt:       r.UpdatedAt.Time.Format(time.RFC3339),
	}
	if r.PreviewText.Valid {
		v := r.PreviewText.String
		issue.PreviewText = &v
	}
	if r.SentAt.Valid {
		v := r.SentAt.Time.Format(time.RFC3339)
		issue.SentAt = &v
	}
	if r.ScheduledAt.Valid {
		v := r.ScheduledAt.Time.UTC().Format(time.RFC3339)
		issue.ScheduledAt = &v
	}
	if r.ArticleId.Valid && r.ArticleId.String != "" {
		v := r.ArticleId.String
		issue.ArticleID = &v
	}
	issue.IsDigest = r.IsDigest
	return issue
}

// SenderIdentity est l'adresse d'envoi fixe d'une publication.
type SenderIdentity struct {
	LocalPart string `json:"localPart"`
	Address   string `json:"address"`
}

// EnsureSenderIdentity attribue (une seule fois) puis retourne le pseudo
// d'envoi de la publication. Le pseudo est lié à la publication, jamais à son
// nom ni à son slug : un renommage ne change pas l'adresse.
func (s *Service) EnsureSenderIdentity(ctx context.Context, pubID string) (string, error) {
	senderQuerier, ok := s.q.(interface {
		GetEmailSenderIdentityByPublisher(ctx context.Context, publisherid pgtype.Text) (db.EmailSenderIdentity, error)
		CreateEmailSenderIdentity(ctx context.Context, arg db.CreateEmailSenderIdentityParams) (int64, error)
	})
	if !ok {
		return "", errors.New("identité d'envoi indisponible")
	}
	get := func(ctx context.Context, pub string) (string, error) {
		row, err := senderQuerier.GetEmailSenderIdentityByPublisher(ctx, pgtype.Text{String: pub, Valid: true})
		if errors.Is(err, pgx.ErrNoRows) {
			return "", nil
		}
		if err != nil {
			return "", err
		}
		if row.Status != "active" {
			return "", nil
		}
		return row.LocalPart, nil
	}
	create := func(ctx context.Context, pub, local string) (int64, error) {
		return senderQuerier.CreateEmailSenderIdentity(ctx, db.CreateEmailSenderIdentityParams{
			PublisherId: pgtype.Text{String: pub, Valid: true},
			LocalPart:   local,
		})
	}
	return emailsender.EnsureIdentity(ctx, get, create, nil, pubID)
}

// SenderIdentity retourne l'adresse d'envoi de la publication gérée par le
// créateur (la crée au premier affichage).
func (s *Service) SenderIdentity(ctx context.Context, userID, publisherID string) (SenderIdentity, error) {
	pubID, err := s.resolvePublisher(ctx, userID, publisherID)
	if err != nil {
		return SenderIdentity{}, err
	}
	local, err := s.EnsureSenderIdentity(ctx, pubID)
	if err != nil {
		return SenderIdentity{}, err
	}
	return SenderIdentity{LocalPart: local, Address: emailsender.Address(local)}, nil
}

// ListIssues renvoie les newsletters de la publication du créateur (DESC).
func (s *Service) ListIssues(ctx context.Context, userID, publisherID string) ([]Issue, error) {
	pubID, err := s.resolvePublisher(ctx, userID, publisherID)
	if err != nil {
		return nil, err
	}
	rows, err := s.q.ListNewsletterIssuesByPublisher(ctx, db.ListNewsletterIssuesByPublisherParams{
		PublisherId: pubID,
		Limit:       maxListIssues,
	})
	if err != nil {
		return nil, err
	}
	out := make([]Issue, 0, len(rows))
	for _, r := range rows {
		out = append(out, fromModel(r))
	}
	return out, nil
}

func validateIssueInput(in *CreateInput) error {
	subj, err := antispam.SanitizeAndValidateText(in.Subject, 1, 200, antispam.TextOptions{
		AllowNewlines: false,
		CheckXSS:      true,
	})
	if err != nil {
		return err
	}
	in.Subject = subj
	if in.PreviewText != "" {
		prev, err := antispam.SanitizeAndValidateText(in.PreviewText, 0, 500, antispam.TextOptions{
			AllowNewlines: false,
			CheckXSS:      true,
		})
		if err != nil {
			return err
		}
		in.PreviewText = prev
	}
	in.Html = strings.TrimSpace(in.Html)
	if in.Html == "" {
		// Refus client typé : un champ vide est une 400, pas une panne.
		return &antispam.RejectionError{HTTPStatus: 400, Code: antispam.CodeContentTooShort,
			Message: "Le sujet et le contenu HTML sont requis."}
	}
	if len(in.Html) > antispam.MaxArticleBodyBytes {
		return &antispam.RejectionError{HTTPStatus: 400, Code: antispam.CodeContentTooLarge,
			Message: "Le contenu HTML dépasse la taille maximale autorisée."}
	}
	// Assainissement serveur AVANT stockage : scripts, iframes, formulaires,
	// gestionnaires d'événements, styles dangereux, images locales et pixels
	// espions sont retirés. Le HTML stocké est déjà propre.
	clean, report := emailguard.SanitizeHTML(in.Html)
	if strings.TrimSpace(clean) == "" {
		return &antispam.RejectionError{HTTPStatus: 400, Code: antispam.CodeContentTooShort,
			Message: "Le contenu HTML ne contient rien d'utilisable après nettoyage."}
	}
	if len(report.RemovedElements) > 0 || report.BlockedLinks > 0 || report.TrackingImages > 0 {
		log.Printf("[newsletters] HTML assaini : éléments retirés=%v liens bloqués=%d images retirées=%d",
			report.RemovedElements, report.BlockedLinks, report.TrackingImages)
	}
	in.Html = clean
	return nil
}

// CreateDraft crée un brouillon de newsletter pour la publication du créateur.
// Si un article est fourni, il doit appartenir à la même publication ; le
// sujet par défaut reprend son titre et le corps par défaut porte le titre,
// un extrait court et le lien public de l'article.
func (s *Service) CreateDraft(ctx context.Context, userID string, in CreateInput) (*Issue, error) {
	pubID, err := s.resolvePublisher(ctx, userID, in.PublisherID)
	if err != nil {
		return nil, err
	}
	articleRef, article, err := s.resolveNewsletterArticle(ctx, pubID, in.ArticleID)
	if err != nil {
		return nil, err
	}
	if article != nil {
		if strings.TrimSpace(in.Subject) == "" {
			in.Subject = article.Title
		}
		if strings.TrimSpace(in.Html) == "" {
			in.Html = buildArticleNewsletterHTML(*article)
		}
	}
	if err := validateIssueInput(&in); err != nil {
		return nil, err
	}
	preview := pgtype.Text{}
	if in.PreviewText != "" {
		preview = pgtype.Text{String: in.PreviewText, Valid: true}
	}
	row, err := s.q.CreateNewsletterIssue(ctx, db.CreateNewsletterIssueParams{
		PublisherId: pubID,
		Subject:     in.Subject,
		PreviewText: preview,
		Html:        in.Html,
		ArticleId:   articleRef,
		IsDigest:    in.IsDigest,
	})
	if err != nil {
		return nil, err
	}
	issue := fromModel(row)
	if status := s.reviewStatusForNewIssue(ctx, pubID); status != "" {
		s.setIssueReviewStatus(ctx, issue.ID, status)
		issue.ReviewStatus = status
	}
	return &issue, nil
}

// UpdateDraft met à jour un brouillon (DRAFT ou FAILED).
func (s *Service) UpdateDraft(ctx context.Context, userID, issueID string, in CreateInput) (*Issue, error) {
	issue, err := s.checkOwnership(ctx, userID, issueID)
	if err != nil {
		return nil, err
	}
	articleRef, _, err := s.resolveNewsletterArticle(ctx, issue.PublisherId, in.ArticleID)
	if err != nil {
		return nil, err
	}
	if err := validateIssueInput(&in); err != nil {
		return nil, err
	}
	if issue.Status != "DRAFT" && issue.Status != "FAILED" {
		return nil, errNotDraft
	}
	preview := pgtype.Text{}
	if in.PreviewText != "" {
		preview = pgtype.Text{String: in.PreviewText, Valid: true}
	}
	row, err := s.q.UpdateNewsletterIssueDraft(ctx, db.UpdateNewsletterIssueDraftParams{
		ID:          issueID,
		Subject:     in.Subject,
		PreviewText: preview,
		Html:        in.Html,
		ArticleId:   articleRef,
	})
	if err != nil {
		// Hors DRAFT / FAILED (déjà envoyée ou en cours) ou issue inconnue : l'update est refusé
		// proprement — pas de modification d'une issue en cours d'envoi.
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errNotDraft
		}
		return nil, err
	}
	res := fromModel(row)
	// Contenu modifié : une première newsletter déjà validée repasse en revue.
	if status := s.reviewStatusForNewIssue(ctx, issue.PublisherId); status == "pending" {
		s.setIssueReviewStatus(ctx, issueID, status)
		res.ReviewStatus = status
	}
	return &res, nil
}

// DeleteDraft supprime un brouillon ou une issue en échec (DRAFT ou FAILED).
func (s *Service) DeleteDraft(ctx context.Context, userID, issueID string) error {
	issue, err := s.checkOwnership(ctx, userID, issueID)
	if err != nil {
		return err
	}
	if issue.Status != "DRAFT" && issue.Status != "FAILED" {
		return errNotDraft
	}
	rows, err := s.q.DeleteNewsletterIssueDraft(ctx, issueID)
	if err != nil {
		return err
	}
	if rows == 0 {
		// L'issue est passée SENDING entre le contrôle et le DELETE : la
		// suppression n'a rien fait, on ne rapporte pas un faux succès.
		return errNotDraft
	}
	return nil
}

// Send passe un brouillon ou une issue en échec en SENDING et enqueue la tâche de distribution.
// Anti-spam : seuls les brouillons ou issues échouées peuvent être envoyés (une issue déjà
// SENDING ou SENT renvoie errNotDraft) — pas de double envoi simultané.
// Le message libre sans article est réservé au forfait Pro ; une newsletter
// rattachée à un article et un digest multi-articles sont ouverts à tous.
func (s *Service) Send(ctx context.Context, userID, issueID string) error {
	issue, err := s.checkOwnership(ctx, userID, issueID)
	if err != nil {
		return err
	}
	// 🛡️ Garde PRO : seul l'envoi d'un message libre sans article l'exige.
	// Un article annoncé ou un digest multi-articles est ouvert à tous.
	if !issue.ArticleId.Valid && !issue.IsDigest && s.pool != nil && !subscriptions.HasPro(ctx, s.pool, issue.PublisherId, time.Now()) {
		return errProRequired
	}
	if issue.Status != "DRAFT" && issue.Status != "FAILED" {
		return errNotDraft
	}
	// 2FA du compte expediteur : exigee avant tout envoi de newsletter.
	if err := s.checkMFA(ctx, userID); err != nil {
		return err
	}
	// Garde-fous par publication : coupe-feu/suspension, revue humaine de la
	// première newsletter, noms interdits, plafond par campagne.
	if _, err := s.checkSendAllowed(ctx, issue.PublisherId, issueID); err != nil {
		return err
	}
	// Verrou atomique D'ABORD : deux envois concurrents ne peuvent pas tous
	// deux passer le contrôle de statut, puis remettre les livraisons en
	// file et enqueue deux distributions. Le second perd la course ici.
	if _, err := s.q.SetNewsletterIssueSending(ctx, issueID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotDraft
		}
		return err
	}
	// Reprise d'un envoi en échec : les livraisons FAILED repartent en file,
	// après le verrou (si l'enqueue échoue, elles sont simplement restées
	// QUEUED sans envoi — l'issue repasse DRAFT juste en dessous).
	if issue.Status == "FAILED" {
		if err := s.q.ResetFailedNewsletterDeliveries(ctx, issueID); err != nil {
			if rerr := s.q.ResetNewsletterIssueToDraft(ctx, issueID); rerr != nil {
				log.Printf("[newsletters] send %s : repli DRAFT impossible: %v", issueID, rerr)
			}
			return err
		}
	}
	if err := queue.PublishNewsletterSend(s.ac, queue.NewsletterSendPayload{IssueID: issueID}); err != nil {
		// Sans distribution enfilée, l'issue resterait SENDING pour toujours
		// (aucun worker ne la reprendrait) : on la rend éditable.
		if rerr := s.q.ResetNewsletterIssueToDraft(ctx, issueID); rerr != nil {
			log.Printf("[newsletters] send %s : repli DRAFT impossible: %v", issueID, rerr)
		}
		return err
	}
	return nil
}

// maxScheduleAhead borne une programmation lointaine : au-delà d'un an, la
// tâche différée n'a plus de sens et la date est presque toujours une faute.
const maxScheduleAhead = 366 * 24 * time.Hour

// validateScheduledAt exige une date strictement future et bornée.
func validateScheduledAt(scheduledAt time.Time) error {
	if scheduledAt.IsZero() {
		return errInvalidSchedule
	}
	now := time.Now().UTC()
	if !scheduledAt.After(now) || scheduledAt.Sub(now) > maxScheduleAhead {
		return errInvalidSchedule
	}
	return nil
}

// Schedule programme l'envoi différé d'un brouillon (ou d'un envoi en échec).
// Mêmes gardes que Send (propriété, statut, offre PRO) : la date est stockée
// en base puis une tâche asynq différée est enfilée pour l'heure dite.
func (s *Service) Schedule(ctx context.Context, userID, issueID string, scheduledAt time.Time) (*Issue, error) {
	scheduledAt = scheduledAt.UTC()
	if err := validateScheduledAt(scheduledAt); err != nil {
		return nil, err
	}
	issue, err := s.checkOwnership(ctx, userID, issueID)
	if err != nil {
		return nil, err
	}
	if !issue.ArticleId.Valid && !issue.IsDigest && s.pool != nil && !subscriptions.HasPro(ctx, s.pool, issue.PublisherId, time.Now()) {
		return nil, errProRequired
	}
	if issue.Status != "DRAFT" && issue.Status != "FAILED" {
		return nil, errNotDraft
	}
	// Même exigence de 2FA qu'un envoi immédiat (l'envoi programmé enverra
	// plus tard avec les mêmes droits).
	if err := s.checkMFA(ctx, userID); err != nil {
		return nil, err
	}
	row, err := s.q.ScheduleNewsletterIssue(ctx, db.ScheduleNewsletterIssueParams{
		ID:          issueID,
		ScheduledAt: pgtype.Timestamp{Time: scheduledAt, Valid: true},
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errNotDraft
		}
		return nil, err
	}
	if err := queue.PublishNewsletterScheduledSend(s.ac, issueID, scheduledAt); err != nil {
		// Sans tâche en file, la date resterait affichée sans envoi : on
		// annule la programmation pour laisser le brouillon éditable.
		if _, cerr := s.q.CancelNewsletterIssueSchedule(ctx, issueID); cerr != nil {
			log.Printf("[newsletters] schedule %s : annulation après échec enqueue impossible: %v", issueID, cerr)
		}
		return nil, err
	}
	res := fromModel(row)
	return &res, nil
}

// CancelSchedule retire la date d'envoi programmée d'un brouillon. La tâche
// différée éventuellement déjà en file relira la base et ne fera rien.
func (s *Service) CancelSchedule(ctx context.Context, userID, issueID string) (*Issue, error) {
	issue, err := s.checkOwnership(ctx, userID, issueID)
	if err != nil {
		return nil, err
	}
	if issue.Status != "DRAFT" && issue.Status != "FAILED" {
		return nil, errNotDraft
	}
	row, err := s.q.CancelNewsletterIssueSchedule(ctx, issueID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errNotDraft
		}
		return nil, err
	}
	res := fromModel(row)
	return &res, nil
}

// DigestInput est la demande de génération d'un digest.
type DigestInput struct {
	PublisherID string `json:"publisherId"`
	Days        int    `json:"days"`
	Limit       int    `json:"limit"`
}

// CreateDigestDraft génère un BROUILLON de newsletter à partir des articles
// publiés récemment. Il ne déclenche aucun envoi : le créateur relit, modifie
// puis utilise le flux d'envoi existant. Le digest est marqué `isDigest` et
// reste ouvert à tous les forfaits à l'envoi.
func (s *Service) CreateDigestDraft(ctx context.Context, userID string, in DigestInput) (*Issue, error) {
	pubID, err := s.resolvePublisher(ctx, userID, in.PublisherID)
	if err != nil {
		return nil, err
	}
	days := in.Days
	if days <= 0 {
		days = 7
	}
	if days > 90 {
		days = 90
	}
	limit := in.Limit
	if limit <= 0 {
		limit = 5
	}
	if limit > 20 {
		limit = 20
	}

	rows, err := s.q.ListArticlesForDigest(ctx, db.ListArticlesForDigestParams{
		PublisherId: pubID,
		CreatedAt: pgtype.Timestamp{
			Time:  time.Now().UTC().AddDate(0, 0, -days),
			Valid: true,
		},
		Limit: int32(limit),
	})
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, errDigestEmpty
	}

	publisherName := rows[0].PublisherName
	// Le sujet est validé à 200 caractères : on borne le nom pour qu'un nom
	// de publication très long ne fasse pas échouer la génération.
	subjectName := publisherName
	if runes := []rune(subjectName); len(runes) > 80 {
		subjectName = string(runes[:80])
	}
	// Date du digest en UTC : la base et les emails raisonnent en UTC, une
	// date locale décale le libellé d'un jour autour de minuit.
	subject := fmt.Sprintf("Digest — %s — %s", subjectName, time.Now().UTC().Format("02/01/2006"))
	preview := fmt.Sprintf("%d article%s récent%s de %s",
		len(rows), plural(len(rows)), plural(len(rows)), publisherName)

	return s.CreateDraft(ctx, userID, CreateInput{
		PublisherID: pubID,
		Subject:     subject,
		PreviewText: preview,
		Html:        buildDigestHTML(rows, publisherName),
		IsDigest:    true,
	})
}

func plural(n int) string {
	if n > 1 {
		return "s"
	}
	return ""
}

var digestTagRE = regexp.MustCompile(`(?s)<[^>]*>`)

// digestExcerpt retire le HTML et borne l'extrait (runes, jamais au milieu
// d'un caractère UTF-8).
func digestExcerpt(content string) string {
	text := html.UnescapeString(digestTagRE.ReplaceAllString(content, " "))
	text = strings.Join(strings.Fields(text), " ")
	runes := []rune(text)
	if len(runes) > 220 {
		return strings.TrimSpace(string(runes[:220])) + "…"
	}
	return text
}

// digestArticleURL construit l'URL publique canonique d'un article tenant :
// /{categorie}/{slug}. La racine vient du module articles (source unique :
// domaine custom, sous-domaine, repli /p/{slug}) — aucun hôte recopié ici.
func digestArticleURL(customDomain, subdomain pgtype.Text, categorySlug, slug string) string {
	if (customDomain.Valid && customDomain.String != "") || (subdomain.Valid && subdomain.String != "") {
		return articles.PublisherPublicURL(subdomain, customDomain) + "/" + url.PathEscape(categorySlug) + "/" + url.PathEscape(slug)
	}
	return articles.ArticlePublicURL(subdomain, customDomain, slug)
}

// buildDigestHTML rend le corps éditable du digest. Tout le contenu éditorial
// est échappé : les titres viennent de la base, pas d'un éditeur HTML.
func buildDigestHTML(rows []db.ListArticlesForDigestRow, publisherName string) string {
	var b strings.Builder
	b.WriteString(`<h1>` + html.EscapeString(publisherName) + ` — les derniers articles</h1>`)
	b.WriteString(`<p>Une sélection des publications récentes, à lire sur le site.</p>`)

	for _, row := range rows {
		link := digestArticleURL(row.CustomDomain, row.Subdomain, row.CategorySlug, row.Slug)
		b.WriteString(`<h2><a href="` + html.EscapeString(link) + `">` +
			html.EscapeString(row.Title) + `</a></h2>`)
		if row.ImageUrl.Valid && row.ImageUrl.String != "" {
			b.WriteString(`<p><a href="` + html.EscapeString(link) + `"><img src="` +
				html.EscapeString(row.ImageUrl.String) + `" alt="" /></a></p>`)
		}
		if excerpt := digestExcerpt(row.Content); excerpt != "" {
			b.WriteString(`<p>` + html.EscapeString(excerpt) + `</p>`)
		}
		b.WriteString(`<p><a href="` + html.EscapeString(link) + `">Lire l'article</a>`)
		if row.ReadingTime > 0 {
			b.WriteString(fmt.Sprintf(` · %d min`, row.ReadingTime))
		}
		b.WriteString(`</p>`)
	}
	return b.String()
}

// resolveNewsletterArticle valide l'article éventuellement rattaché à une
// newsletter : il doit exister, appartenir à la même publication et ne pas
// être masqué par la modération. Un article non publié reste accepté pour
// son créateur (il le lit dans le studio).
func (s *Service) resolveNewsletterArticle(ctx context.Context, publisherID string, articleID *string) (pgtype.Text, *db.GetArticleForNewsletterRow, error) {
	if articleID == nil || strings.TrimSpace(*articleID) == "" {
		return pgtype.Text{}, nil, nil
	}
	id := strings.TrimSpace(*articleID)
	row, err := s.q.GetArticleForNewsletter(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return pgtype.Text{}, nil, errArticleNotFound
	}
	if err != nil {
		return pgtype.Text{}, nil, err
	}
	if row.PublisherId != publisherID {
		return pgtype.Text{}, nil, errArticleForbidden
	}
	if row.IsHiddenByModerator {
		return pgtype.Text{}, nil, errArticleHidden
	}
	return pgtype.Text{String: row.ID, Valid: true}, &row, nil
}

// LinkableArticle est un article que le créateur peut annoncer dans une
// newsletter (publié, visible). L'URL publique est calculée par Go.
type LinkableArticle struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Excerpt string `json:"excerpt"`
	URL     string `json:"url"`
}

// ListLinkableArticles liste les articles publiés de la publication, du plus
// récent au plus ancien, pour le sélecteur d'article du studio.
func (s *Service) ListLinkableArticles(ctx context.Context, userID, publisherID string) ([]LinkableArticle, error) {
	pubID, err := s.resolvePublisher(ctx, userID, publisherID)
	if err != nil {
		return nil, err
	}
	rows, err := s.q.ListArticlesForNewsletter(ctx, db.ListArticlesForNewsletterParams{
		PublisherId: pubID,
		Limit:       100,
	})
	if err != nil {
		return nil, err
	}
	out := make([]LinkableArticle, 0, len(rows))
	for _, r := range rows {
		out = append(out, LinkableArticle{
			ID:      r.ID,
			Title:   r.Title,
			Excerpt: digestExcerpt(r.Content),
			URL:     digestArticleURL(r.CustomDomain, r.Subdomain, r.CategorySlug, r.Slug),
		})
	}
	return out, nil
}

// buildArticleNewsletterHTML rend le corps par défaut d'une newsletter qui
// annonce un article : titre cliquable, extrait court et bouton « Lire
// l'article ». Tout le contenu vient de la base et est échappé ; les liens
// seront réécrits au moment de l'envoi par le suivi de clics existant.
func buildArticleNewsletterHTML(a db.GetArticleForNewsletterRow) string {
	link := html.EscapeString(digestArticleURL(a.CustomDomain, a.Subdomain, a.CategorySlug, a.Slug))
	var b strings.Builder
	b.WriteString(`<h2><a href="` + link + `">` + html.EscapeString(a.Title) + `</a></h2>`)
	if a.ImageUrl.Valid && a.ImageUrl.String != "" {
		b.WriteString(`<p><a href="` + link + `"><img src="` + html.EscapeString(a.ImageUrl.String) + `" alt="" /></a></p>`)
	}
	if excerpt := digestExcerpt(a.Content); excerpt != "" {
		b.WriteString(`<p>` + html.EscapeString(excerpt) + `</p>`)
	}
	b.WriteString(`<p><a href="` + link + `">Lire l'article</a>`)
	if a.ReadingTime > 0 {
		b.WriteString(fmt.Sprintf(` · %d min`, a.ReadingTime))
	}
	b.WriteString(`</p>`)
	return b.String()
}

// checkOwnership vérifie que l'issue appartient à une publication du créateur
// et renvoie l'issue (le statut sert aux gardes anti-double-envoi).
func (s *Service) checkOwnership(ctx context.Context, userID, issueID string) (db.NewsletterIssue, error) {
	issue, err := s.q.GetNewsletterIssue(ctx, issueID)
	if errors.Is(err, pgx.ErrNoRows) {
		return db.NewsletterIssue{}, errNotFound
	}
	if err != nil {
		// Panne base : 500, pas un 404 « newsletter introuvable ».
		return db.NewsletterIssue{}, err
	}
	owns, err := s.q.UserOwnsPublisher(ctx, db.UserOwnsPublisherParams{
		ID:          userID,
		PublisherId: pgtype.Text{String: issue.PublisherId, Valid: true},
	})
	if err != nil {
		return db.NewsletterIssue{}, err
	}
	if !owns {
		return db.NewsletterIssue{}, errForbidden
	}
	return issue, nil
}

// Unsubscribe désactive receiveArticles pour un abonné (lien public, sans auth).
func (s *Service) Unsubscribe(ctx context.Context, publisherID, email string) error {
	publisherID = strings.TrimSpace(publisherID)
	email = strings.TrimSpace(email)
	if publisherID == "" || email == "" {
		return &antispam.RejectionError{HTTPStatus: 400, Code: antispam.CodeContentTooShort,
			Message: "publisherId et email requis."}
	}
	// Bornes RFC 5321 / ids : une adresse de 2 Mo ne doit pas atteindre la base.
	if len(email) > maxEmailLen || len(publisherID) > maxPublisherIDLen {
		return &antispam.RejectionError{HTTPStatus: 400, Code: antispam.CodeContentTooLarge,
			Message: "Paramètres de désabonnement invalides."}
	}
	if err := s.q.UnsubscribeNewsletterSubscriber(ctx, db.UnsubscribeNewsletterSubscriberParams{
		PublisherId: publisherID,
		Email:       email,
	}); err != nil {
		return err
	}
	// Trace d'activité (clic de désinscription) et sortie de l'éventuel état
	// « en pause pour inactivité » : un désabonné n'est plus un abonné en pause.
	s.clearSubscriberInactivity(ctx, publisherID, email)
	// Opposition durable : le désabonnement n'est pas qu'un booléen sur
	// Subscriber — il entre dans EmailSuppression (scope publisher) pour que
	// les prochains envois (newsletters, releases, imports) ne matérialisent
	// plus cette adresse, même si elle se réinscrit ou est réimportée.
	s.recordUnsubscribeSuppression(ctx, publisherID, email)
	return nil
}

// subscriberActivityExecer est la surface minimale d'écriture dont le service
// a besoin pour dater l'activité et sortir de la pause d'inactivité. Le pool
// de production et celui des tests l'implémentent ; un pool nil ou un mock
// sans Exec laisse simplement ces écritures best-effort de côté.
type subscriberActivityExecer interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

func (s *Service) activityExecer() subscriberActivityExecer {
	if s.pool == nil {
		return nil
	}
	ex, ok := s.pool.(subscriberActivityExecer)
	if !ok {
		return nil
	}
	return ex
}

// clearSubscriberInactivity date la dernière activité et efface l'état de
// pause/rappel d'inactivité (confirmation, désinscription, maintien
// d'abonnement). Best-effort : ne fait jamais échouer l'action métier.
func (s *Service) clearSubscriberInactivity(ctx context.Context, publisherID, email string) {
	ex := s.activityExecer()
	if ex == nil {
		return
	}
	if _, err := ex.Exec(ctx, `
		UPDATE "Subscriber"
		SET "isPaused" = false,
		    "pausedAt" = NULL,
		    "pauseReason" = NULL,
		    "inactivityReminderSentAt" = NULL,
		    "lastActivityAt" = now(),
		    "updatedAt" = now()
		WHERE "publisherId" = $1 AND LOWER(email) = LOWER($2)`, publisherID, email); err != nil {
		log.Printf("[newsletters] activité abonné (%s / %s): %v", publisherID, email, err)
	}
}

// KeepOutcome décrit l'issue d'un clic « Rester abonné ».
type KeepOutcome string

const (
	KeepReactivated         KeepOutcome = "reactivated"
	KeepAlreadyUnsubscribed KeepOutcome = "already_unsubscribed"
	KeepNotFound            KeepOutcome = "not_found"
)

// KeepResult porte l'issue et la langue de l'abonné (pour la page HTML).
type KeepResult struct {
	Outcome KeepOutcome
	Locale  string
}

// KeepSubscription traite un clic « Rester abonné » : un abonné actif ou en
// pause est confirmé comme toujours intéressé (dernière activité maintenant,
// rappel effacé, pause levée, réception réactivée). On ne réactive JAMAIS un
// abonné désabonné ni une adresse sous opposition (EmailSuppression) : le
// consentement retiré reste durable.
func (s *Service) KeepSubscription(ctx context.Context, publisherID, email string) (KeepResult, error) {
	publisherID = strings.TrimSpace(publisherID)
	email = strings.ToLower(strings.TrimSpace(email))
	if publisherID == "" || email == "" || len(email) > maxEmailLen || len(publisherID) > maxPublisherIDLen {
		return KeepResult{}, &antispam.RejectionError{HTTPStatus: 400, Code: antispam.CodeContentTooShort,
			Message: "publisherId et email requis."}
	}
	if s.pool == nil {
		return KeepResult{}, errors.New("base de données indisponible")
	}
	ex := s.activityExecer()
	if ex == nil {
		return KeepResult{}, errors.New("base de données indisponible")
	}

	var (
		id              string
		receive, paused bool
		locale          string
	)
	err := s.pool.QueryRow(ctx, `
		SELECT id, "receiveArticles", "isPaused", COALESCE(locale, 'fr')
		FROM "Subscriber"
		WHERE "publisherId" = $1 AND LOWER(email) = LOWER($2)
		LIMIT 1`, publisherID, email).Scan(&id, &receive, &paused, &locale)
	if errors.Is(err, pgx.ErrNoRows) {
		return KeepResult{Outcome: KeepNotFound, Locale: "fr"}, nil
	}
	if err != nil {
		return KeepResult{}, err
	}

	// Opposition active (désinscription, rebond, plainte) : ne jamais réactiver.
	var suppressed bool
	if err := s.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM "EmailSuppression"
			WHERE LOWER(email) = LOWER($1)
			  AND (scope = 'global' OR (scope = 'publisher' AND "publisherId" = $2))
		)`, email, publisherID).Scan(&suppressed); err != nil {
		return KeepResult{}, err
	}
	if suppressed || (!receive && !paused) {
		return KeepResult{Outcome: KeepAlreadyUnsubscribed, Locale: locale}, nil
	}

	if _, err := ex.Exec(ctx, `
		UPDATE "Subscriber"
		SET "receiveArticles" = true,
		    "isPaused" = false,
		    "pausedAt" = NULL,
		    "pauseReason" = NULL,
		    "inactivityReminderSentAt" = NULL,
		    "lastActivityAt" = now(),
		    "updatedAt" = now()
		WHERE id = $1`, id); err != nil {
		return KeepResult{}, err
	}
	return KeepResult{Outcome: KeepReactivated, Locale: locale}, nil
}

// recordUnsubscribeSuppression inscrit la désinscription dans EmailSuppression
// (scope publisher). Best-effort : le désabonnement Subscriber est déjà acté.
func (s *Service) recordUnsubscribeSuppression(ctx context.Context, publisherID, email string) {
	execer, ok := s.pool.(interface {
		Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
	})
	if !ok || execer == nil {
		return
	}
	var raw [12]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return
	}
	id := "supp_" + hex.EncodeToString(raw[:])
	if _, err := execer.Exec(ctx, `
		INSERT INTO "EmailSuppression" (id, email, scope, "publisherId", reason, source)
		SELECT $1, LOWER(TRIM($2)), 'publisher', $3, 'unsubscribe', 'newsletter_unsubscribe'
		WHERE NOT EXISTS (
			SELECT 1 FROM "EmailSuppression"
			WHERE LOWER(email) = LOWER(TRIM($2)) AND scope = 'publisher' AND "publisherId" = $3
		)
		ON CONFLICT DO NOTHING
	`, id, email, publisherID); err != nil {
		log.Printf("[newsletters] suppression désinscription (%s / %s): %v", publisherID, email, err)
	}
}

// NewConfirmationToken tire un jeton opaque de confirmation (256 bits, hex).
// Générateur unique du domaine : inscriptions publiques, clé API et
// reconfirmations d'import utilisent le même format — le lien vérifie
// (email, publication, token) + signature HMAC, et le token est consommé à
// usage unique (ConfirmSubscriberByToken le met à NULL).
func NewConfirmationToken() (string, error) {
	var raw [32]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(raw[:]), nil
}

// ConfirmSubscriber consomme un token de confirmation double opt-in : active
// receiveArticles, horodate confirmedAt et efface le token (usage unique).
// Retourne errConfirmInvalid si le token ne correspond pas (lien expiré,
// déjà consommé ou falsifié) — la sig HMAC a déjà été vérifiée côté handler.
// ConfirmLocaleRaw lit la langue brute de l'abonné ("" si ligne absente).
// Le handler normalise via workers.NormalizeEmailLocale (QOE_EMAIL_LOCALES)
// — le service ne dépend pas de workers (pas de cycle d'import).
func (s *Service) ConfirmLocaleRaw(ctx context.Context, publisherID, email string) string {
	locale, err := s.q.GetSubscriberLocale(ctx, db.GetSubscriberLocaleParams{
		Email:       email,
		PublisherId: publisherID,
	})
	if err != nil {
		return ""
	}
	return locale
}

func (s *Service) ConfirmSubscriber(ctx context.Context, publisherID, email, token string) error {
	if publisherID == "" || email == "" || token == "" {
		return errConfirmInvalid
	}
	_, err := s.q.ConfirmSubscriberByToken(ctx, db.ConfirmSubscriberByTokenParams{
		Email:             email,
		PublisherId:       publisherID,
		ConfirmationToken: pgtype.Text{String: token, Valid: true},
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return errConfirmInvalid
	}
	if err != nil {
		return err
	}
	// Preuve de consentement : date du consentement effectif (confirmation).
	s.recordConsentConfirmed(ctx, publisherID, email)
	// Confirmation volontaire : la personne réagit, on efface un éventuel
	// rappel/pause d'inactivité et on date l'activité.
	s.clearSubscriberInactivity(ctx, publisherID, email)
	// Rattachement au compte (fiche 01 §4) : si un compte qoe.fi utilise cette
	// adresse comme identifiant, l'abonnement confirmé y apparaît — sans créer
	// de doublon d'envoi (l'affichage n'est pas un nouvel abonnement) et sans
	// jamais réactiver quoi que ce soit (on ne touche qu'à userId, sur une
	// ligne qu'on vient d'activer par ce même clic). Un compte ne récupère
	// ainsi que les abonnements de SA propre adresse vérifiée d'inscription.
	if err := s.q.AttachSubscriberToAccount(ctx, db.AttachSubscriberToAccountParams{
		Email:       email,
		PublisherId: publisherID,
	}); err != nil {
		log.Printf("[newsletters] rattachement %s: %v", email, err)
	}
	// Confirmation effective → email de bienvenue (localisé, personnalisé,
	// coupable par le créateur côté worker). Best-effort : une panne Redis
	// n'invalide JAMAIS une confirmation.
	if err := queue.PublishSubscriberWelcome(s.ac, queue.SubscriberWelcomePayload{
		Email:       email,
		PublisherID: publisherID,
	}); err != nil {
		log.Printf("[newsletters] subscriber.welcome enqueue: %v", err)
	}
	// Si ce clic solde une demande de reconfirmation d'import, on l'impute à
	// la vague (compteurs). Best-effort également : un échec ici ne change
	// rien à la confirmation, déjà actée et définitive.
	if s.onReconfirmConfirmed != nil {
		if err := s.onReconfirmConfirmed(ctx, publisherID, email); err != nil {
			log.Printf("[newsletters] reconfirm impute %s/%s: %v", publisherID, email, err)
		}
	}
	return nil
}

// SelfSubscribeResult distingue les deux issues du parcours connecté.
type SelfSubscribeResult struct {
	// Active est vrai quand l'abonnement est effectif immédiatement (adresse
	// vérifiée) ; faux quand un e-mail de confirmation vient de partir.
	Active bool `json:"active"`
}

// SubscribeSelf abonne le compte connecté à une publication, sans ressaisir
// d'adresse (fiche 01 §2 : qoe.fi sait déjà qu'il contrôle son adresse).
// Règles : l'adresse demandée doit être exactement celle du compte (sinon
// 403 — saisir l'adresse d'un compte ne prouve pas qu'on en est titulaire) ;
// si elle est confirmée côté fournisseur, activation directe (légitime :
// adresse vérifiée + action explicite + session) ; sinon, parcours invité
// (pending + e-mail de confirmation). La réponse ne distingue pas les cas
// au-delà du flag `active`, et ne révèle jamais l'existence d'un compte.
func (s *Service) SubscribeSelf(ctx context.Context, userID, email, publisherID string) (SelfSubscribeResult, error) {
	return s.SubscribeSelfWithMeta(ctx, userID, email, publisherID, ConsentMeta{Source: "account_verified"})
}

// SubscribeSelfWithMeta abonne le compte connecté en enregistrant la preuve de
// consentement (source, IP hachée, agent utilisateur, version du texte).
// Un compte connecté est le SEUL cas où l'abonnement est actif sans clic sur
// un lien, et seulement si l'adresse du compte est vérifiée côté fournisseur.
func (s *Service) SubscribeSelfWithMeta(ctx context.Context, userID, email, publisherID string, meta ConsentMeta) (SelfSubscribeResult, error) {
	if s.emailVerifier == nil {
		return SelfSubscribeResult{}, errors.New("parcours connecté indisponible")
	}
	if strings.TrimSpace(publisherID) == "" {
		return SelfSubscribeResult{}, errors.New("publisherId requis")
	}
	want := strings.ToLower(strings.TrimSpace(email))
	if want == "" || !strings.Contains(want, "@") {
		return SelfSubscribeResult{}, errors.New("adresse email invalide")
	}
	accountEmail, confirmed, err := s.emailVerifier.GetEmailVerification(ctx, userID)
	if err != nil {
		return SelfSubscribeResult{}, err
	}
	if want != accountEmail {
		return SelfSubscribeResult{}, errForbidden
	}
	if !confirmed {
		return SelfSubscribeResult{}, s.subscribePending(ctx, accountEmail, publisherID, meta)
	}
	return SelfSubscribeResult{Active: true}, s.subscribeActive(ctx, userID, accountEmail, publisherID, meta)
}

// subscribePending enregistre une demande en attente et enfile la confirmation
// (même contrat que les voies publiques : jamais d'activation sans clic).
func (s *Service) subscribePending(ctx context.Context, email, publisherID string, meta ConsentMeta) error {
	// Coupe-feu inscriptions (fiche 06 §10), troisième voie (connectée).
	// budgetPool est nil en test → désengagé (dégradation ouverte).
	if abuse.SignupKillEngaged(ctx, s.budgetPool) {
		return abuse.ErrSignupSuspended
	}
	token, err := NewConfirmationToken()
	if err != nil {
		return err
	}
	if err := s.q.SubscribePending(ctx, db.SubscribePendingParams{
		Email:       email,
		PublisherID: publisherID,
		Token:       token,
	}); err != nil {
		return err
	}
	s.recordConsentPending(ctx, publisherID, email, meta)
	// Budget anti-abus (fiche 06 P0) : comme les deux autres voies, la demande
	// reste enregistrée en attente mais aucun e-mail ne part au-delà du
	// plafond — sans le dire (réponse neutre).
	if !abuse.ConfirmAllowed(ctx, s.budgetPool, email, publisherID, time.Now()) {
		log.Printf("[newsletters] confirmation non envoyée (budget épuisé) %s", email)
		return nil
	}
	if err := queue.PublishSubscriberConfirm(s.ac, queue.SubscriberConfirmPayload{
		Email:       email,
		PublisherID: publisherID,
	}); err != nil {
		log.Printf("[newsletters] subscriber.confirm enqueue: %v", err)
	}
	return nil
}

// subscribeActive active directement un abonnement pour une adresse vérifiée
// (compte connecté + adresse confirmée côté fournisseur). Seul cas où
// `confirmedAt` est posé sans clic sur un lien : la preuve (adresse vérifiée)
// préexiste et l'action est explicite. Rattache aussi l'abonnement au compte.
func (s *Service) subscribeActive(ctx context.Context, userID, email, publisherID string, meta ConsentMeta) error {
	uid := pgtype.UUID{}
	if err := uid.Scan(userID); err != nil {
		return err
	}
	if err := s.q.ActivateVerifiedSubscriber(ctx, db.ActivateVerifiedSubscriberParams{
		Email:       email,
		PublisherID: publisherID,
		UserID:      uid,
	}); err != nil {
		return err
	}
	s.recordConsentPending(ctx, publisherID, email, meta)
	s.recordConsentConfirmed(ctx, publisherID, email)
	s.clearSubscriberInactivity(ctx, publisherID, email)
	if err := queue.PublishSubscriberWelcome(s.ac, queue.SubscriberWelcomePayload{
		Email:       email,
		PublisherID: publisherID,
	}); err != nil {
		log.Printf("[newsletters] subscriber.welcome enqueue: %v", err)
	}
	return nil
}

// ReaderSubscriptionPublisher décrit la publication associée à un abonnement lecteur.
type ReaderSubscriptionPublisher struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Slug      string  `json:"slug"`
	Subdomain *string `json:"subdomain"`
	LogoURL   *string `json:"logoUrl"`
	Type      string  `json:"type"`
}

// ReaderSubscription représente un abonnement newsletter du lecteur connecté.
type ReaderSubscription struct {
	ID              string                      `json:"id"`
	PublisherID     string                      `json:"publisherId"`
	Email           string                      `json:"email"`
	ReceiveArticles bool                        `json:"receiveArticles"`
	IsActive        bool                        `json:"isActive"`
	IsPremium       bool                        `json:"isPremium"`
	Status          string                      `json:"status"`
	CreatedAt       string                      `json:"createdAt"`
	Publisher       ReaderSubscriptionPublisher `json:"publisher"`
}

// ReaderSubscriptionStatus résume l'état d'abonnement du lecteur pour une publication.
type ReaderSubscriptionStatus struct {
	Subscribed      bool    `json:"subscribed"`
	ReceiveArticles bool    `json:"receiveArticles"`
	IsActive        bool    `json:"isActive"`
	SubscriptionID  *string `json:"subscriptionId,omitempty"`
}

// UpdateReaderSubscriptionInput est le corps de PATCH /v1/me/subscriptions/{id}.
type UpdateReaderSubscriptionInput struct {
	ReceiveArticles *bool `json:"receiveArticles"`
	IsActive        *bool `json:"isActive,omitempty"`
}

// UpdateReaderSubscriptionResult est la réponse de PATCH /v1/me/subscriptions/{id}.
type UpdateReaderSubscriptionResult struct {
	Success         bool `json:"success"`
	ReceiveArticles bool `json:"receiveArticles"`
	IsActive        bool `json:"isActive"`
}

// resolveReaderIdentity convertit le userID en UUID PostgreSQL et complète
// l'adresse e-mail depuis la table User si elle était absente des claims JWT.
func (s *Service) resolveReaderIdentity(ctx context.Context, userID, email string) (pgtype.UUID, string, error) {
	uid := pgtype.UUID{}
	_ = uid.Scan(strings.TrimSpace(userID))
	email = strings.ToLower(strings.TrimSpace(email))
	if email == "" && uid.Valid {
		dbEmail, err := s.q.GetUserEmail(ctx, strings.TrimSpace(userID))
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return pgtype.UUID{}, "", err
		}
		email = strings.ToLower(strings.TrimSpace(dbEmail))
	}
	return uid, email, nil
}

// ListReaderSubscriptions retourne tous les abonnements newsletters du lecteur connecté.
func (s *Service) ListReaderSubscriptions(ctx context.Context, userID, email string) ([]ReaderSubscription, error) {
	uid, resolvedEmail, err := s.resolveReaderIdentity(ctx, userID, email)
	if err != nil {
		return nil, err
	}
	rows, err := s.q.ListReaderSubscriptions(ctx, db.ListReaderSubscriptionsParams{
		UserID: uid,
		Email:  resolvedEmail,
	})
	if err != nil {
		return nil, err
	}
	out := make([]ReaderSubscription, 0, len(rows))
	for _, r := range rows {
		var sub *string
		if r.PublisherSubdomain.Valid {
			v := r.PublisherSubdomain.String
			sub = &v
		}
		var logo *string
		if r.PublisherLogoUrl.Valid {
			v := r.PublisherLogoUrl.String
			logo = &v
		}
		out = append(out, ReaderSubscription{
			ID:              r.ID,
			PublisherID:     r.PublisherId,
			Email:           r.Email,
			ReceiveArticles: r.ReceiveArticles,
			IsActive:        r.IsActive,
			IsPremium:       r.IsPremium,
			Status:          string(r.Status),
			CreatedAt:       r.CreatedAt.Time.UTC().Format(time.RFC3339),
			Publisher: ReaderSubscriptionPublisher{
				ID:        r.PublisherID,
				Name:      r.PublisherName,
				Slug:      r.PublisherSlug,
				Subdomain: sub,
				LogoURL:   logo,
				Type:      string(r.PublisherType),
			},
		})
	}
	return out, nil
}

// GetReaderSubscriptionStatus retourne l'état d'abonnement du lecteur pour une publication
// résolue par id, slug, sous-domaine ou ownerId (publication PERSONAL).
func (s *Service) GetReaderSubscriptionStatus(ctx context.Context, userID, email, publisherIdentifier string) (ReaderSubscriptionStatus, error) {
	identifier := strings.TrimSpace(publisherIdentifier)
	if identifier == "" {
		return ReaderSubscriptionStatus{}, nil
	}
	pubID, err := s.q.ResolvePublisherIDForSubscription(ctx, identifier)
	if errors.Is(err, pgx.ErrNoRows) {
		return ReaderSubscriptionStatus{}, nil
	}
	if err != nil {
		return ReaderSubscriptionStatus{}, err
	}
	uid, resolvedEmail, err := s.resolveReaderIdentity(ctx, userID, email)
	if err != nil {
		return ReaderSubscriptionStatus{}, err
	}
	row, err := s.q.GetReaderSubscriptionByPublisher(ctx, db.GetReaderSubscriptionByPublisherParams{
		PublisherID: pubID,
		UserID:      uid,
		Email:       resolvedEmail,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return ReaderSubscriptionStatus{}, nil
	}
	if err != nil {
		return ReaderSubscriptionStatus{}, err
	}
	subID := row.ID
	return ReaderSubscriptionStatus{
		Subscribed:      row.IsActive && row.ReceiveArticles,
		ReceiveArticles: row.ReceiveArticles,
		IsActive:        row.IsActive,
		SubscriptionID:  &subID,
	}, nil
}

// UpdateReaderSubscription met à jour les préférences (receiveArticles, isActive)
// d'un abonnement appartenant au lecteur connecté.
func (s *Service) UpdateReaderSubscription(ctx context.Context, userID, email, subscriptionID string, in UpdateReaderSubscriptionInput) (UpdateReaderSubscriptionResult, error) {
	subscriptionID = strings.TrimSpace(subscriptionID)
	if subscriptionID == "" {
		return UpdateReaderSubscriptionResult{}, errSubscriptionNotFound
	}
	if in.ReceiveArticles == nil {
		return UpdateReaderSubscriptionResult{}, &antispam.RejectionError{
			HTTPStatus: 400,
			Code:       antispam.CodeContentTooShort,
			Message:    "receiveArticles requis",
		}
	}
	uid, resolvedEmail, err := s.resolveReaderIdentity(ctx, userID, email)
	if err != nil {
		return UpdateReaderSubscriptionResult{}, err
	}
	isActive := pgtype.Bool{}
	if in.IsActive != nil {
		isActive = pgtype.Bool{Bool: *in.IsActive, Valid: true}
	}
	row, err := s.q.UpdateReaderSubscription(ctx, db.UpdateReaderSubscriptionParams{
		ReceiveArticles: *in.ReceiveArticles,
		IsActive:        isActive,
		ID:              subscriptionID,
		UserID:          uid,
		Email:           resolvedEmail,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return UpdateReaderSubscriptionResult{}, errSubscriptionNotFound
	}
	if err != nil {
		return UpdateReaderSubscriptionResult{}, err
	}
	return UpdateReaderSubscriptionResult{
		Success:         true,
		ReceiveArticles: row.ReceiveArticles,
		IsActive:        row.IsActive,
	}, nil
}

// DeleteReaderSubscription désabonne le lecteur (receiveArticles = false ;
// isActive = false uniquement si l'abonnement n'est pas premium).
func (s *Service) DeleteReaderSubscription(ctx context.Context, userID, email, subscriptionID string) error {
	subscriptionID = strings.TrimSpace(subscriptionID)
	if subscriptionID == "" {
		return errSubscriptionNotFound
	}
	uid, resolvedEmail, err := s.resolveReaderIdentity(ctx, userID, email)
	if err != nil {
		return err
	}
	if _, err := s.q.DeleteReaderSubscription(ctx, db.DeleteReaderSubscriptionParams{
		ID:     subscriptionID,
		UserID: uid,
		Email:  resolvedEmail,
	}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return errSubscriptionNotFound
		}
		return err
	}
	return nil
}
