package feed

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/qoefi/api/internal/abuse"
	"github.com/qoefi/api/internal/cache"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/identity"
	"github.com/qoefi/api/internal/modules/articles"
	"github.com/qoefi/api/internal/modules/posts"
	"github.com/qoefi/api/internal/observability"
	"github.com/redis/go-redis/v9"
)

// FeedResult est la réponse paginée du feed (miroir de getFeedItemsAction TS).
type FeedResult struct {
	Items      []posts.FeedSlice `json:"items"`
	NextCursor string            `json:"nextCursor"`
	HasMore    bool              `json:"hasMore"`
}

type Service struct {
	pool *pgxpool.Pool
	q    ServiceQuerier
	rc   *redis.Client
	// metrics est le registre des décisions d'éligibilité. Nil = registre du
	// processus ; les tests injectent un registre isolé pour compter sans
	// dépendre de l'état global.
	metrics *observability.Registry
}

// registry rend le registre effectif du service.
func (s *Service) registry() *observability.Registry {
	if s.metrics != nil {
		return s.metrics
	}
	return observability.Default()
}

func NewService(pool *pgxpool.Pool, rc *redis.Client) *Service {
	return &Service{pool: pool, q: db.New(pool), rc: rc}
}

// invalidate invalide les caches du feed (following + trending). Une
// invalidation ratée est journalisée : silencieuse, elle servirait du
// contenu périmé sans que rien ne le signale.
func (s *Service) invalidate(ctx context.Context, prefixes ...string) {
	if err := cache.InvalidateNamespaces(ctx, s.rc, prefixes...); err != nil {
		log.Printf("[feed] invalidation cache: %v", err)
	}
}

// canViewProfileContent applique la visibilité du profil (PUBLIC | FOLLOWERS |
// PRIVATE) et le blocage symétrique aux listes de contenu d'un profil.
func (s *Service) canViewProfileContent(ctx context.Context, publisherID, ownerID, viewerID string) (bool, error) {
	if publisherID == "" {
		return true, nil
	}
	if ownerID == "" {
		var err error
		ownerID, err = s.q.GetPublisherOwner(ctx, publisherID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return true, nil
			}
			return false, err
		}
	}
	// Publication sans propriétaire résolu (média sans owner actif) : aucune
	// visibilité à interroger, et surtout aucun uuid vide à envoyer.
	if ownerID == "" {
		return true, nil
	}
	if viewerID != "" && viewerID == ownerID {
		return true, nil
	}

	visibility, err := s.q.GetUserProfileVisibility(ctx, ownerID)
	if err != nil {
		if !errors.Is(err, pgx.ErrNoRows) {
			return false, err
		}
		visibility = "PUBLIC"
	}

	if viewerID != "" {
		blocked, err := s.q.IsBlockedEitherWay(ctx, db.IsBlockedEitherWayParams{
			ReaderId:  toUUID(viewerID),
			CreatorId: toUUID(ownerID),
		})
		if err != nil {
			return false, err
		}
		if blocked {
			return false, nil
		}
	}

	if visibility == "PUBLIC" {
		return true, nil
	}
	if viewerID == "" {
		return false, nil
	}
	_, err = s.q.GetExistingFollow(ctx, db.GetExistingFollowParams{
		ReaderId:    toUUID(viewerID),
		PublisherId: publisherID,
	})
	if err == nil {
		return true, nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return false, err
}

// canViewAuthorContent applique la visibilité du profil de l'auteur et le
// blocage symétrique à un contenu adressé par son id (fil direct).
func (s *Service) canViewAuthorContent(ctx context.Context, authorID, viewerID string) (bool, error) {
	var pubID pgtype.Text
	if err := s.pool.QueryRow(ctx, `SELECT "publisherId" FROM "User" WHERE id = $1`, toUUID(authorID)).Scan(&pubID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return true, nil
		}
		return false, err
	}
	if !pubID.Valid || pubID.String == "" {
		return true, nil
	}
	return s.canViewProfileContent(ctx, pubID.String, authorID, viewerID)
}

// ParseCursor interprète le curseur opaque (offset numérique) ; défaut 0.
func ParseCursor(cursor string) int {
	if cursor == "" {
		return 0
	}
	n, err := strconv.Atoi(cursor)
	if err != nil || n < 0 {
		return 0
	}
	return n
}

// FollowingFeed retourne le feed des publications suivies, paginé (offset).
func (s *Service) FollowingFeed(ctx context.Context, viewerID string, limit, offset int) (FeedResult, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	// take+1 pour détecter hasMore.
	fetch := limit + 1

	ownerIDs, err := s.q.GetFollowedPersonalPublisherOwnerIDs(ctx, toUUID(viewerID))
	if err != nil {
		return FeedResult{}, err
	}
	if len(ownerIDs) == 0 {
		return FeedResult{Items: []posts.FeedSlice{}, NextCursor: "", HasMore: false}, nil
	}

	rows, err := s.q.FindFollowingFeed(ctx, db.FindFollowingFeedParams{
		ViewerID:  toUUID(viewerID),
		AuthorIds: toUUIDSlice(ownerIDs),
		TakeCount: int32(fetch),
		SkipCount: int32(offset),
	})
	if err != nil {
		return FeedResult{}, err
	}

	return s.finalize(ctx, rows, viewerID, limit, offset)
}

// Trending retourne les pensées les plus engagées des 7 derniers jours.
func (s *Service) Trending(ctx context.Context, viewerID string, limit, offset int) (FeedResult, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	fetch := limit + 1

	rows, err := s.q.FindTrending(ctx, db.FindTrendingParams{
		ViewerID:  toUUID(viewerID),
		TakeCount: int32(fetch),
		SkipCount: int32(offset),
	})
	if err != nil {
		return FeedResult{}, err
	}

	return s.finalizeTrending(ctx, rows, viewerID, limit, offset)
}

// finalizeIDs assemble les slices et gère la pagination (take+1 → hasMore),
// à partir d'une liste d'IDs. Partagé par toutes les variantes de feed.
func (s *Service) finalizeIDs(ctx context.Context, ids []string, viewerID string, limit, offset int, keepUnavailableParents bool) (FeedResult, error) {
	hasMore := len(ids) > limit
	if hasMore {
		ids = ids[:limit]
	}

	slices, err := s.buildSlices(ctx, ids, viewerID, keepUnavailableParents)
	if err != nil {
		return FeedResult{}, err
	}

	result := FeedResult{Items: slices, HasMore: hasMore}
	if hasMore {
		result.NextCursor = strconv.Itoa(offset + len(ids))
	}
	return result, nil
}

// finalize assemble les slices et gère la pagination (take+1 → hasMore).
func (s *Service) finalize(ctx context.Context, rows []db.FindFollowingFeedRow, viewerID string, limit, offset int) (FeedResult, error) {
	var ids []string
	for _, r := range rows {
		ids = append(ids, r.ID)
	}
	return s.finalizeIDs(ctx, ids, viewerID, limit, offset, false)
}

func (s *Service) finalizeTrending(ctx context.Context, rows []db.FindTrendingRow, viewerID string, limit, offset int) (FeedResult, error) {
	var ids []string
	for _, r := range rows {
		ids = append(ids, r.ID)
	}
	return s.finalizeIDs(ctx, ids, viewerID, limit, offset, false)
}

// UserPosts retourne les pensées publiques d'un utilisateur (profil), résolu
// par slug OU subdomain de sa publication. Paginé (offset), auth optionnelle.
func (s *Service) UserPosts(ctx context.Context, username, viewerID string, limit, offset int) (FeedResult, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	fetch := limit + 1

	pub, err := s.q.GetPublisherBySlugOrSubdomain(ctx, username)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return FeedResult{}, fmt.Errorf("profil: publication: %w", err)
	}
	var ownerID string
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			if s.pool != nil {
				var uID string
				errUser := s.pool.QueryRow(ctx, `
					SELECT id::text
					FROM "User"
					WHERE LOWER(username) = LOWER($1) OR id::text = $1
					LIMIT 1`, username).Scan(&uID)
				if errUser != nil {
					if errors.Is(errUser, pgx.ErrNoRows) {
						return FeedResult{}, ErrNotFound
					}
					return FeedResult{}, errUser
				}
				ownerID = uID
			} else {
				return FeedResult{}, ErrNotFound
			}
		} else {
			return FeedResult{}, err
		}
	} else {
		var errOwner error
		ownerID, errOwner = s.q.GetPublisherOwner(ctx, pub.ID)
		if errOwner != nil {
			if errors.Is(errOwner, pgx.ErrNoRows) {
				return FeedResult{Items: []posts.FeedSlice{}, HasMore: false}, nil
			}
			return FeedResult{}, fmt.Errorf("profil: proprietaire: %w", errOwner)
		}
	}

	// Profil privé / réservé aux abonnés : les listes de contenu suivent la
	// même règle que le profil. Un blocage, dans un sens ou l'autre, vide la
	// liste sans révéler l'existence du contenu.
	if pub.ID == "" {
		var pID pgtype.Text
		if err := s.pool.QueryRow(ctx, `SELECT "publisherId" FROM "User" WHERE id = $1`, toUUID(ownerID)).Scan(&pID); err == nil && pID.Valid {
			pub.ID = pID.String
		}
	}
	if pub.ID != "" {
		allowed, err := s.canViewProfileContent(ctx, pub.ID, ownerID, viewerID)
		if err != nil {
			return FeedResult{}, fmt.Errorf("profil: acces: %w", err)
		}
		if !allowed {
			return FeedResult{Items: []posts.FeedSlice{}, NextCursor: "", HasMore: false}, nil
		}
	}

	rows, err := s.q.FindPostsByAuthor(ctx, db.FindPostsByAuthorParams{
		AuthorID:  toUUID(ownerID),
		ViewerID:  toUUID(viewerID),
		TakeCount: int32(fetch),
		SkipCount: int32(offset),
	})
	if err != nil {
		return FeedResult{}, fmt.Errorf("profil: posts: %w", err)
	}

	var ids []string
	for _, r := range rows {
		ids = append(ids, r.ID)
	}
	// Profil : on garde les réponses au parent indisponible pour afficher
	// un placeholder explicite côté UI (jamais le contenu du compte bloqué).
	res, err := s.finalizeIDs(ctx, ids, viewerID, limit, offset, true)
	if err != nil {
		return FeedResult{}, fmt.Errorf("profil: assemblage: %w", err)
	}
	return res, nil
}

// FeedArticle est un article du feed mobile (écran principal), avec auteur /
// publication / catégorie dénormalisés — miroir de ArticleCard web.
type FeedArticle struct {
	ID          string            `json:"id"`
	Title       string            `json:"title"`
	Slug        string            `json:"slug"`
	Content     string            `json:"content"`
	ImageURL    *string           `json:"imageUrl"`
	IsPremium   bool              `json:"isPremium"`
	Visibility  string            `json:"visibility"`
	ReadingTime int               `json:"readingTime"`
	CreatedAt   string            `json:"createdAt"`
	PublisherID string            `json:"publisherId"`
	Author      FeedArticleAuthor `json:"author"`
	Publisher   FeedArticlePub    `json:"publisher"`
	Category    *FeedArticleCat   `json:"category"`
}

// FeedArticleAuthor est l'auteur dénormalisé d'un article du feed.
type FeedArticleAuthor struct {
	ID          string  `json:"id"`
	Name        *string `json:"name"`
	Username    *string `json:"username"`
	LogoURL     *string `json:"logoUrl"`
	IsCertified bool    `json:"isCertified"`
	Type        string  `json:"type"`
}

// FeedArticlePub est la publication dénormalisée d'un article du feed.
type FeedArticlePub struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Slug      string  `json:"slug"`
	Subdomain *string `json:"subdomain"`
	LogoURL   *string `json:"logoUrl"`
	Type      string  `json:"type"`
}

// FeedArticleCat est la catégorie d'un article du feed.
type FeedArticleCat struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Slug string `json:"slug"`
}

// ThreadPost est une pensée de fil avec la première page de ses réponses.
// `repliesCursor` / `repliesTruncated` remplacent le plafond silencieux : le
// client sait qu'il reste des réponses et lit la suite par la pagination
// unique (R314).
type ThreadPost struct {
	posts.FeedPost
	Replies          []posts.FeedPost `json:"replies"`
	RepliesCursor    string           `json:"repliesCursor"`
	RepliesTruncated bool             `json:"repliesTruncated"`
}

// Thread retourne une pensée + sa chaîne parent/repost + ses réponses.
// ⚠️ La chaîne d'ancêtres (root → … → parent direct) est chargée et peuplée
//
//	dans `Parent` pour que le mobile affiche ce qu'il y a au-dessus d'une
//	réponse (parité ThoughtThreadParentContext web).
func (s *Service) Thread(ctx context.Context, postID, viewerID string) (*ThreadPost, error) {
	rows, err := s.q.GetPostsByIDs(ctx, db.GetPostsByIDsParams{Ids: []string{postID}, ViewerID: toUUID(viewerID)})
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, ErrNotFound
	}
	allowed, err := s.canViewAuthorContent(ctx, rows[0].AuthorID, viewerID)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, ErrNotFound
	}

	all := map[string]*db.GetPostsByIDsRow{}
	for i := range rows {
		all[rows[i].ID] = &rows[i]
	}

	// ids parents/reposts/réponses à charger.
	want := map[string]bool{postID: true}
	var extras []string
	add := func(id *string) {
		if id != nil && *id != "" && !want[*id] {
			want[*id] = true
			extras = append(extras, *id)
		}
	}

	// 1) Chaîne d'ancêtres & citations (quotes) : on remonte les parents et posts cités
	//    (boucle bornée à 100 pour éviter les cycles). On collecte les ids,
	//    on les charge en bloc, puis on répète pour les parents des parents.
	more := true
	for more && len(extras) < 100 {
		more = false
		for _, id := range append([]string{postID}, extras...) {
			if r, ok := all[id]; ok {
				if pid := posts.ParentIDOf(r); pid != nil && !want[*pid] {
					want[*pid] = true
					extras = append(extras, *pid)
					more = true
				}
				if rid := posts.RepostIDOf(r); rid != nil && !want[*rid] {
					want[*rid] = true
					extras = append(extras, *rid)
					more = true
				}
			}
		}
		if more {
			extraRows, err := s.q.GetPostsByIDs(ctx, db.GetPostsByIDsParams{Ids: extras, ViewerID: toUUID(viewerID)})
			if err != nil {
				return nil, err
			}
			for i := range extraRows {
				all[extraRows[i].ID] = &extraRows[i]
			}
		}
	}

	// 2) Réponses : une page de la pagination unique, par « rootId ». Le BFS
	//    plafonné à 500 en silence est remplacé : le client reçoit un curseur
	//    et charge la suite (R314). Les réponses profondes arrivent par la même
	//    requête, avec la même politique de visibilité.
	canonicalRoot := postID
	if r, ok := all[postID]; ok && r.RootId.Valid && r.RootId.String != "" {
		canonicalRoot = r.RootId.String
	}
	replyPage, err := posts.ReplyPageFor(ctx, s.q, posts.ReplyScopeThread, "", canonicalRoot, "", viewerID, "", posts.MaxReplyLimit)
	if err != nil {
		return nil, err
	}
	replyIDs := make([]string, 0, len(replyPage.Items))
	for _, item := range replyPage.Items {
		replyIDs = append(replyIDs, item.ID)
		add(&item.ID)
	}

	if len(extras) > 0 {
		extraRows, err := s.q.GetPostsByIDs(ctx, db.GetPostsByIDsParams{Ids: extras, ViewerID: toUUID(viewerID)})
		if err != nil {
			return nil, err
		}
		for i := range extraRows {
			all[extraRows[i].ID] = &extraRows[i]
		}
	}

	// 3) Charger les posts cités (reposts / quotes) par les réponses
	var missingQuotes []string
	for _, id := range replyIDs {
		if r, ok := all[id]; ok {
			if rid := posts.RepostIDOf(r); rid != nil && !want[*rid] {
				want[*rid] = true
				missingQuotes = append(missingQuotes, *rid)
			}
		}
	}
	if len(missingQuotes) > 0 {
		extraRows, err := s.q.GetPostsByIDs(ctx, db.GetPostsByIDsParams{Ids: missingQuotes, ViewerID: toUUID(viewerID)})
		if err != nil {
			return nil, err
		}
		for i := range extraRows {
			all[extraRows[i].ID] = &extraRows[i]
		}
		extras = append(extras, missingQuotes...)
	}

	// Le fil est PUBLIC (auth optionnelle) : la visibilité de la pensée
	// elle-même doit être vérifiée, pas seulement celle du profil. Une pensée
	// « followers » reste indistinguable d'une pensée inexistante.
	if err := s.dropInvisiblePosts(ctx, all, viewerID); err != nil {
		return nil, err
	}
	if all[postID] == nil {
		return nil, ErrNotFound
	}

	allIDs := append([]string{postID}, extras...)
	attachments, err := posts.AttachmentsFor(ctx, s.q, allIDs)
	if err != nil {
		return nil, err
	}
	polls, err := posts.PollsFor(ctx, s.q, allIDs, viewerID)
	if err != nil {
		return nil, err
	}

	// État follow des auteurs (isFollowing).
	authorIDs := make([]string, 0, len(all))
	for _, r := range all {
		authorIDs = append(authorIDs, r.AuthorID)
	}
	following, err := posts.FollowingFor(ctx, s.q, viewerID, authorIDs)
	if err != nil {
		return nil, err
	}
	quoted, err := posts.QuotedArticlesFor(ctx, s.q, posts.QuoteRefsFrom(all), viewerID)
	if err != nil {
		return nil, err
	}
	roots, err := posts.RootArticlesFor(ctx, s.q, posts.RootArticleIDs(all), viewerID)
	if err != nil {
		return nil, err
	}
	graph := posts.LoadViewerGraph(ctx, s.pool, viewerID, authorIDs, following)

	reasonCache := map[string]string{}
	parentReason := func(parentID string) string {
		return s.parentUnavailableReason(ctx, parentID, viewerID, reasonCache)
	}
	target := posts.BuildFeedPostWithAncestors(all[postID], all, attachments, polls, map[string]bool{}, quoted, graph)
	markThreadAncestorParents(&target, all, parentReason)
	posts.AttachRootArticle(&target, roots)
	thread := &ThreadPost{
		FeedPost:         target,
		RepliesCursor:    replyPage.NextCursor,
		RepliesTruncated: replyPage.HasMore,
	}

	// Réponses triées par date croissante. Chaque réponse dont le parent est
	// absent de la fermeture visible porte le même placeholder que la cible :
	// sans ce marquage, le client la promeut silencieusement à la racine.
	// Même forme que /replies : un tombstone de la page garde sa place, avec un
	// contenu et un auteur vides. Sans ça, Thread() sautait silencieusement les
	// réponses supprimées et le fil ne correspondait plus à sa pagination.
	for _, item := range replyPage.Items {
		reply, ok := threadReplyFor(item, func(id string) (*posts.FeedPost, bool) {
			r, found := all[id]
			if !found {
				return nil, false
			}
			fp := posts.BuildFeedPost(r, all, attachments, polls, quoted, graph)
			markThreadParentUnavailable(&fp, all, parentReason)
			posts.AttachRootArticle(&fp, roots)
			return &fp, true
		})
		if ok {
			thread.Replies = append(thread.Replies, reply)
		}
	}
	return thread, nil
}

// PostReplies renvoie une page de réponses d'un post, ou de tout son fil.
// `scope=thread` remonte à la racine de conversation : une réponse profonde et
// son ancêtre partagent alors le même curseur, donc l'ordre ne dépend pas du
// point d'entrée.
func (s *Service) PostReplies(ctx context.Context, postID, viewerID, scope, cursor string, limit int) (posts.ReplyPage, error) {
	if scope != posts.ReplyScopeThread {
		scope = posts.ReplyScopeChildren
	}
	if s.pool == nil {
		return posts.ReplyPage{}, fmt.Errorf("feed: base indisponible")
	}
	if scope == posts.ReplyScopeThread {
		var root pgtype.Text
		if err := s.pool.QueryRow(ctx,
			`SELECT COALESCE("rootId", id) FROM "Post" WHERE id = $1`, postID).Scan(&root); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return posts.ReplyPage{}, ErrNotFound
			}
			return posts.ReplyPage{}, fmt.Errorf("feed: racine du fil: %w", err)
		}
		return posts.ReplyPageFor(ctx, s.q, scope, "", root.String, "", viewerID, cursor, limit)
	}

	// Réponses directes : le parent peut être un tombstone (supprimé, masqué).
	// Ses enfants restent atteignables — c'est tout l'intérêt de garder la
	// ligne — donc on ne filtre pas sur "deletedAt" pour l'existence.
	var exists bool
	if err := s.pool.QueryRow(ctx,
		`SELECT EXISTS(SELECT 1 FROM "Post" WHERE id = $1)`, postID).Scan(&exists); err != nil {
		return posts.ReplyPage{}, fmt.Errorf("feed: post: %w", err)
	}
	if !exists {
		return posts.ReplyPage{}, ErrNotFound
	}
	return posts.ReplyPageFor(ctx, s.q, scope, postID, "", "", viewerID, cursor, limit)
}

// UserReplies renvoie l'onglet « réponses » d'un profil : les réponses vivantes
// d'un compte, de la plus récente à la plus ancienne, avec le même curseur
// (createdAt, id) que les fils. L'hydratation réutilise celle du feed.
func (s *Service) UserReplies(ctx context.Context, username, viewerID, cursor string, limit int) (FeedResult, error) {
	if s.pool == nil {
		return FeedResult{}, fmt.Errorf("feed: base indisponible")
	}
	page := posts.NormalizeReplyLimit(limit)

	var ownerID string
	if err := s.pool.QueryRow(ctx, `
		SELECT COALESCE(
			(SELECT u.id::text FROM "Publisher" p JOIN "User" u ON u."publisherId" = p.id
			  WHERE p.slug = $1 OR p.subdomain = $1 LIMIT 1),
			(SELECT u.id::text FROM "User" u
			  WHERE LOWER(u.username) = LOWER($1) OR u.id::text = $1 LIMIT 1))`, username).Scan(&ownerID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return FeedResult{}, ErrNotFound
		}
		return FeedResult{}, fmt.Errorf("profil: resolution: %w", err)
	}

	// Même règle que le profil : un compte privé non suivi ne rend rien.
	allowed, err := s.canViewAuthorContent(ctx, ownerID, viewerID)
	if err != nil {
		return FeedResult{}, fmt.Errorf("profil: acces: %w", err)
	}
	if !allowed {
		return FeedResult{Items: []posts.FeedSlice{}, HasMore: false}, nil
	}

	cursorAt, cursorID, err := posts.DecodeReplyCursor(cursor)
	if err != nil {
		return FeedResult{}, err
	}
	rows, err := s.q.ListAuthorReplyIDsPage(ctx, db.ListAuthorReplyIDsPageParams{
		AuthorID:  toUUID(ownerID),
		ViewerID:  toUUID(viewerID),
		CursorAt:  cursorAt,
		CursorID:  cursorID,
		TakeCount: int32(page + 1),
	})
	if err != nil {
		return FeedResult{}, fmt.Errorf("profil: reponses: %w", err)
	}

	ids := make([]string, 0, page)
	for i, row := range rows {
		if i == page {
			break
		}
		ids = append(ids, row.ID)
	}
	result, err := s.finalizeIDs(ctx, ids, viewerID, len(ids), 0, true)
	if err != nil {
		return FeedResult{}, err
	}
	if len(rows) > page {
		last := rows[page-1]
		result.NextCursor = posts.EncodeReplyCursor(last.CreatedAt.Time, last.ID)
		result.HasMore = true
	}
	return result, nil
}

// ArticleFeedResult est la réponse paginée du feed d'articles (mobile).
type ArticleFeedResult struct {
	Items      []FeedArticle `json:"items"`
	NextCursor string        `json:"nextCursor"`
	HasMore    bool          `json:"hasMore"`
}

// publishedArticleRow est la vue commune des lignes sqlc d'articles publiés
// (RecentArticles et PublicationArticles ont le même shape de colonnes).
type publishedArticleRow struct {
	ID                 string
	Title              string
	Slug               string
	Content            string
	Image              pgtype.Text
	IsPremium          bool
	Visibility         db.ContentVisibility
	ReadingTime        int32
	CreatedAt          pgtype.Timestamp
	PublisherID        string
	AuthorID           string
	AuthorName         pgtype.Text
	AuthorUsername     pgtype.Text
	AuthorLogo         pgtype.Text
	AuthorCertified    bool
	PublisherName      string
	PublisherSlug      string
	PublisherSubdomain pgtype.Text
	PublisherLogo      pgtype.Text
	PublisherType      db.PublisherType
	CategoryID         pgtype.Text
	CategoryName       pgtype.Text
	CategorySlug       pgtype.Text
}

// truncatePaywall applique la troncature zéro-fuite du paywall à un contenu
// servi par un endpoint PUBLIC du feed.
//
// ⚠️ Les cartes et les payloads de feed sont servis à des visiteurs anonymes :
// aucun entitlement n'est résolvable à ce niveau. Servir `Article.content` brut
// pour un article premium ferait fuiter le passage réservé dans le réseau, le
// DOM des cartes et les extraits rendus (fuite silencieuse du paywall).
func truncatePaywall(content string, visibility db.ContentVisibility, tierID *string) string {
	cut := articles.SliceContentAtPaywall(
		content, articles.UserEntitlements{}, string(visibility), tierID,
	)
	return cut.Content
}

// buildFeedArticle construit la carte d'article du feed depuis la vue commune.
func buildFeedArticle(r *publishedArticleRow) FeedArticle {
	authorType := identity.FromPublisherType(string(r.PublisherType))
	authorLogo := pgtypeTextPtr(r.AuthorLogo)
	return FeedArticle{
		ID:          r.ID,
		Title:       r.Title,
		Slug:        r.Slug,
		Content:     truncatePaywall(r.Content, r.Visibility, nil),
		ImageURL:    pgtypeTextPtr(r.Image),
		IsPremium:   r.IsPremium,
		Visibility:  string(r.Visibility),
		ReadingTime: int(r.ReadingTime),
		CreatedAt:   r.CreatedAt.Time.Format(time.RFC3339),
		PublisherID: r.PublisherID,
		Author: FeedArticleAuthor{
			ID:          r.AuthorID,
			Name:        pgtypeTextPtr(r.AuthorName),
			Username:    pgtypeTextPtr(r.AuthorUsername),
			LogoURL:     authorLogo,
			IsCertified: r.AuthorCertified,
			Type:        authorType,
		},
		Publisher: FeedArticlePub{
			ID:        r.PublisherID,
			Name:      r.PublisherName,
			Slug:      r.PublisherSlug,
			Subdomain: pgtypeTextPtr(r.PublisherSubdomain),
			LogoURL:   pgtypeTextPtr(r.PublisherLogo),
			Type:      string(r.PublisherType),
		},
		Category: feedArticleCat(&r.CategoryID, &r.CategoryName, &r.CategorySlug),
	}
}

// feedArticleCat construit la catégorie d'un article du feed (nil si absente).
func feedArticleCat(id, name, slug *pgtype.Text) *FeedArticleCat {
	if id == nil || !id.Valid {
		return nil
	}
	return &FeedArticleCat{
		ID:   id.String,
		Name: name.String,
		Slug: slug.String,
	}
}

// SitemapArticle est une entrée slim du catalogue SEO (sitemap index) :
// slug + owner + date de MAJ, sans contenu.
type SitemapArticle struct {
	Slug      string `json:"slug"`
	Owner     string `json:"owner"`
	UpdatedAt string `json:"updatedAt"`
}

// SitemapArticlesResult pagine le catalogue (total stable pendant la page).
type SitemapArticlesResult struct {
	Items  []SitemapArticle `json:"items"`
	Total  int64            `json:"total"`
	Limit  int              `json:"limit"`
	Offset int              `json:"offset"`
}

// maxSitemapLimit borne une page du catalogue SEO (shard de sitemap).
const maxSitemapLimit = 1000

// SitemapArticles retourne le catalogue indexable paginé (endpoint SEO
// public consommé par l'index de sitemaps : milliers d'articles couverts,
// là où le feed plafonne à 100 avec le contenu complet).
func (s *Service) SitemapArticles(ctx context.Context, limit, offset int) (SitemapArticlesResult, error) {
	if limit <= 0 || limit > maxSitemapLimit {
		limit = maxSitemapLimit
	}
	if offset < 0 {
		offset = 0
	}
	total, err := s.q.CountPublishedArticles(ctx)
	if err != nil {
		return SitemapArticlesResult{}, err
	}
	rows, err := s.q.ListSitemapArticles(ctx, db.ListSitemapArticlesParams{
		Limit:  int32(limit),
		Offset: int32(offset),
	})
	if err != nil {
		return SitemapArticlesResult{}, err
	}
	items := make([]SitemapArticle, 0, len(rows))
	for _, r := range rows {
		updated := ""
		if r.UpdatedAt.Valid {
			updated = r.UpdatedAt.Time.Format("2006-01-02T15:04:05Z07:00")
		}
		items = append(items, SitemapArticle{Slug: r.Slug, Owner: r.Owner, UpdatedAt: updated})
	}
	return SitemapArticlesResult{Items: items, Total: total, Limit: limit, Offset: offset}, nil
}

// RecentArticles retourne les articles publiés récents (feed mobile), paginés.
func (s *Service) RecentArticles(ctx context.Context, limit, offset int) (ArticleFeedResult, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	fetch := limit + 1

	rows, err := s.q.ListRecentPublishedArticles(ctx, db.ListRecentPublishedArticlesParams{
		Limit:  int32(fetch),
		Offset: int32(offset),
	})
	if err != nil {
		return ArticleFeedResult{}, err
	}

	hasMore := len(rows) > limit
	if hasMore {
		rows = rows[:limit]
	}

	items := make([]FeedArticle, 0, len(rows))
	for i := range rows {
		r := &rows[i]
		items = append(items, buildFeedArticle(&publishedArticleRow{
			ID:                 r.ID,
			Title:              r.Title,
			Slug:               r.Slug,
			Content:            r.Content,
			Image:              r.ArticleImage,
			IsPremium:          r.IsPremium,
			Visibility:         r.Visibility,
			ReadingTime:        r.ReadingTime,
			CreatedAt:          r.CreatedAt,
			PublisherID:        r.PublisherId,
			AuthorID:           r.AuthorID,
			AuthorName:         r.AuthorName,
			AuthorUsername:     r.AuthorUsername,
			AuthorLogo:         r.AuthorLogo,
			AuthorCertified:    r.AuthorCertified,
			PublisherName:      r.PublisherName,
			PublisherSlug:      r.PublisherSlug,
			PublisherSubdomain: r.PublisherSubdomain,
			PublisherLogo:      r.PublisherLogo,
			PublisherType:      r.PublisherType,
			CategoryID:         r.CategoryID,
			CategoryName:       r.CategoryName,
			CategorySlug:       r.CategorySlug,
		}))
	}

	result := ArticleFeedResult{
		Items:   items,
		HasMore: hasMore,
	}
	if hasMore {
		result.NextCursor = strconv.Itoa(offset + len(rows))
	}
	return result, nil
}

// FollowingArticles retourne les articles publiés récents des publications et
// auteurs suivis par le viewer connecté, paginés (offset). Les filtres de
// sûreté (blocage symétrique, sourdine, mots masqués, suspension/shadowban) et
// la troncature paywall zéro-fuite s'appliquent comme sur la home lecteur.
func (s *Service) FollowingArticles(ctx context.Context, viewerID string, limit, offset int) (ArticleFeedResult, error) {
	empty := ArticleFeedResult{Items: []FeedArticle{}, NextCursor: "", HasMore: false}
	if viewerID == "" {
		return empty, nil
	}
	uid := toUUID(viewerID)
	if !uid.Valid {
		return empty, nil
	}
	if s.pool == nil {
		return ArticleFeedResult{}, fmt.Errorf("feed: base indisponible")
	}
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}
	fetch := limit + 1

	query := `
		SELECT a.id,
		       a.title,
		       a.slug,
		       a.content,
		       a."imageUrl"     AS article_image,
		       a."isPremium",
		       a.visibility::text,
		       a."readingTime",
		       a."createdAt",
		       a."publisherId",
		       u.id::text       AS author_id,
		       u.name           AS author_name,
		       u.username       AS author_username,
		       u."logoUrl"      AS author_logo,
		       u."isCertified"  AS author_certified,
		       p.name           AS publisher_name,
		       p.slug           AS publisher_slug,
		       p.subdomain      AS publisher_subdomain,
		       p."logoUrl"      AS publisher_logo,
		       p.type::text     AS publisher_type,
		       c.id             AS category_id,
		       c.name           AS category_name,
		       c.slug           AS category_slug
		FROM "Article" a
		JOIN "User" u ON u.id = a."authorId"
		JOIN "Publisher" p ON p.id = a."publisherId"
		LEFT JOIN "Category" c ON c.id = a."categoryId"
		WHERE a.published = true
		  AND u."isShadowbanned" = false
		  AND u."isSuspended" = false
		  AND (a."scheduledAt" IS NULL OR a."scheduledAt" <= now())
		  AND EXISTS (
		    SELECT 1 FROM "Follows" f
		    WHERE f."readerId" = $1
		      AND (
		        f."publisherId" = a."publisherId"
		        OR (f."publisherId" = u."publisherId" AND a."showOnPersonalProfile" = true)
		      )
		  )
		` + abuse.FollowingExclusionArticle("u", "a") + articleEligibility("$1", false, false) + `
		ORDER BY a."createdAt" DESC, a.id DESC
		LIMIT $2 OFFSET $3`

	rows, err := s.pool.Query(ctx, query, uid, fetch, offset)
	if err != nil {
		return ArticleFeedResult{}, err
	}
	defer rows.Close()

	collected := make([]publishedArticleRow, 0, fetch)
	for rows.Next() {
		var r publishedArticleRow
		var vis, pubType string
		if err := rows.Scan(
			&r.ID,
			&r.Title,
			&r.Slug,
			&r.Content,
			&r.Image,
			&r.IsPremium,
			&vis,
			&r.ReadingTime,
			&r.CreatedAt,
			&r.PublisherID,
			&r.AuthorID,
			&r.AuthorName,
			&r.AuthorUsername,
			&r.AuthorLogo,
			&r.AuthorCertified,
			&r.PublisherName,
			&r.PublisherSlug,
			&r.PublisherSubdomain,
			&r.PublisherLogo,
			&pubType,
			&r.CategoryID,
			&r.CategoryName,
			&r.CategorySlug,
		); err != nil {
			return ArticleFeedResult{}, err
		}
		r.Visibility = db.ContentVisibility(vis)
		r.PublisherType = db.PublisherType(pubType)
		collected = append(collected, r)
	}
	if err := rows.Err(); err != nil {
		return ArticleFeedResult{}, err
	}

	hasMore := len(collected) > limit
	if hasMore {
		collected = collected[:limit]
	}

	items := make([]FeedArticle, 0, len(collected))
	for i := range collected {
		items = append(items, buildFeedArticle(&collected[i]))
	}

	result := ArticleFeedResult{
		Items:   items,
		HasMore: hasMore,
	}
	if hasMore {
		result.NextCursor = strconv.Itoa(offset + len(collected))
	}
	return result, nil
}

// PublicationArticles retourne les articles publiés d'une publication (profil),
// résolue par slug OU subdomain (insensible à la casse), paginés.
func (s *Service) PublisherArticles(ctx context.Context, username, viewerID string, limit, offset int) (ArticleFeedResult, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	fetch := limit + 1

	rows, err := s.q.ListPublishedArticlesByPublisher(ctx, db.ListPublishedArticlesByPublisherParams{
		Lower:  username,
		Limit:  int32(fetch),
		Offset: int32(offset),
	})
	if err != nil {
		return ArticleFeedResult{}, err
	}

	// Même règle de visibilité que les pensées : le contenu d'un compte
	// privé n'est pas servi aux non-abonnés, même par l'endpoint de profil.
	// Si le premier article est cross-posté depuis un Média, on résout d'abord
	// la publication du profil ciblé afin de ne pas évaluer la visibilité du Média.
	if len(rows) > 0 {
		targetPubID := rows[0].PublisherId
		var targetOwnerID string
		if pub, errPub := s.q.GetPublisherBySlugOrSubdomain(ctx, username); errPub == nil && pub.ID != "" {
			targetPubID = pub.ID
		} else if s.pool != nil {
			_ = s.pool.QueryRow(ctx, `
				SELECT u.id::text, COALESCE(u."publisherId", '')
				FROM "User" u
				LEFT JOIN "Publisher" p ON p.id = u."publisherId"
				WHERE LOWER(COALESCE(u.username, '')) = LOWER($1)
				   OR LOWER(u.id::text) = LOWER($1)
				   OR LOWER(COALESCE(p.id, '')) = LOWER($1)
				LIMIT 1
			`, username).Scan(&targetOwnerID, &targetPubID)
		}
		allowed, err := s.canViewProfileContent(ctx, targetPubID, targetOwnerID, viewerID)
		if err != nil {
			return ArticleFeedResult{}, err
		}
		if !allowed {
			return ArticleFeedResult{Items: []FeedArticle{}, NextCursor: "", HasMore: false}, nil
		}
	}

	hasMore := len(rows) > limit
	if hasMore {
		rows = rows[:limit]
	}

	items := make([]FeedArticle, 0, len(rows))
	for i := range rows {
		r := &rows[i]
		items = append(items, buildFeedArticle(&publishedArticleRow{
			ID:                 r.ID,
			Title:              r.Title,
			Slug:               r.Slug,
			Content:            r.Content,
			Image:              r.ArticleImage,
			IsPremium:          r.IsPremium,
			Visibility:         r.Visibility,
			ReadingTime:        r.ReadingTime,
			CreatedAt:          r.CreatedAt,
			PublisherID:        r.PublisherId,
			AuthorID:           r.AuthorID,
			AuthorName:         r.AuthorName,
			AuthorUsername:     r.AuthorUsername,
			AuthorLogo:         r.AuthorLogo,
			AuthorCertified:    r.AuthorCertified,
			PublisherName:      r.PublisherName,
			PublisherSlug:      r.PublisherSlug,
			PublisherSubdomain: r.PublisherSubdomain,
			PublisherLogo:      r.PublisherLogo,
			PublisherType:      r.PublisherType,
			CategoryID:         r.CategoryID,
			CategoryName:       r.CategoryName,
			CategorySlug:       r.CategorySlug,
		}))
	}

	result := ArticleFeedResult{
		Items:   items,
		HasMore: hasMore,
	}
	if hasMore {
		result.NextCursor = strconv.Itoa(offset + len(rows))
	}
	return result, nil
}

// ErrNotFound est renvoyé quand un post n'existe pas.
var ErrNotFound = errors.New("not found")

func pgtypeTextPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	v := t.String
	return &v
}

func toUUID(id string) pgtype.UUID {
	u := pgtype.UUID{}
	_ = u.Scan(id)
	return u
}

func toUUIDSlice(ids []string) []pgtype.UUID {
	out := make([]pgtype.UUID, 0, len(ids))
	for _, id := range ids {
		out = append(out, toUUID(id))
	}
	return out
}

// threadReplyFor rend une réponse du fil dans la même forme que /replies : un
// tombstone de la page garde sa place (contenu et auteur vides, raison
// explicite), une réponse vivante est hydratée. Extrait pour être testable sans
// base : Thread() et ListThreadPage ne doivent jamais diverger de forme.
func threadReplyFor(item posts.ReplyItem, hydrate func(string) (*posts.FeedPost, bool)) (posts.FeedPost, bool) {
	if item.Tombstone {
		return posts.FeedPost{
			ID:              item.ID,
			CreatedAt:       item.CreatedAt,
			ParentID:        item.ParentID,
			RootID:          item.RootID,
			Tombstone:       true,
			TombstoneReason: item.TombstoneReason,
			Why:             item.Why,
		}, true
	}
	if fp, ok := hydrate(item.ID); ok && fp != nil {
		return *fp, true
	}
	return posts.FeedPost{}, false
}
