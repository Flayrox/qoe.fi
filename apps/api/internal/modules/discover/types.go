// Package discover implémente l'endpoint public GET /v1/discover :
// assemblage modulaire d'étagères de découverte (hors bulle, similarité
// vectorielle, carrousels thématiques, créateurs suggérés) avec dégradation
// gracieuse et déduplication inter-étagères.
package discover

// ShelfKind identifie le type d'une étagère de découverte.
type ShelfKind string

const (
	ShelfOutOfBubble       ShelfKind = "out_of_bubble"
	ShelfBecauseYouLiked   ShelfKind = "because_you_liked"
	ShelfTopicCarousel     ShelfKind = "topic_carousel"
	ShelfSuggestedCreators ShelfKind = "suggested_creators"
)

// ShelfAnchor décrit l'ancrage d'une étagère (article aimé/lu pour
// because_you_liked, ou sujet pour topic_carousel).
type ShelfAnchor struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Slug  string `json:"slug,omitempty"`
}

// ArticleAuthor est l'auteur dénormalisé d'un ArticleHit.
type ArticleAuthor struct {
	ID          string  `json:"id"`
	Name        *string `json:"name"`
	Username    *string `json:"username"`
	LogoURL     *string `json:"logoUrl"`
	IsCertified bool    `json:"isCertified"`
}

// ArticlePublisher est la publication dénormalisée d'un ArticleHit.
type ArticlePublisher struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	Slug         string  `json:"slug"`
	Subdomain    *string `json:"subdomain"`
	CustomDomain *string `json:"customDomain"`
	LogoURL      *string `json:"logoUrl"`
	Type         string  `json:"type"`
}

// ArticleCategory est la catégorie d'un ArticleHit.
type ArticleCategory struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Slug string `json:"slug"`
}

// ArticleHit représente un article dans le format attendu par ArticleCard / FeedArticleDTO.
type ArticleHit struct {
	ID            string            `json:"id"`
	Slug          string            `json:"slug"`
	Title         string            `json:"title"`
	Excerpt       string            `json:"excerpt"`
	CoverImage    *string           `json:"coverImage"`
	ReadingTime   int               `json:"readingTime"`
	PublishedAt   string            `json:"publishedAt"`
	AuthorID      string            `json:"authorId"`
	Author        ArticleAuthor     `json:"author"`
	Publisher     *ArticlePublisher `json:"publisher"`
	Category      *ArticleCategory  `json:"category"`
	LikesCount    int               `json:"likesCount"`
	RepostsCount  int               `json:"repostsCount"`
	CommentsCount int               `json:"commentsCount"`
	IsLiked       bool              `json:"isLiked"`
	IsBookmarked  bool              `json:"isBookmarked"`
	IsReposted    bool              `json:"isReposted"`
}

// SuggestedCreator est un créateur recommandé (miroir de home.SuggestedCreator).
type SuggestedCreator struct {
	ID                 string  `json:"id"`
	Name               string  `json:"name"`
	Username           string  `json:"username"`
	Subdomain          *string `json:"subdomain"`
	CustomDomain       *string `json:"customDomain"`
	LogoURL            *string `json:"logoUrl"`
	HeroText           *string `json:"heroText"`
	IsCertified        bool    `json:"isCertified"`
	AffinityScore      int     `json:"affinityScore"`
	RecentArticleTitle *string `json:"recentArticleTitle"`
	SubscribersCount   int     `json:"subscribersCount"`
}

// Shelf est une étagère de la page Découvrir.
type Shelf struct {
	Kind     ShelfKind          `json:"kind"`
	ID       string             `json:"id"`
	Title    string             `json:"title"`
	Anchor   *ShelfAnchor       `json:"anchor,omitempty"`
	Articles []ArticleHit       `json:"articles,omitempty"`
	Creators []SuggestedCreator `json:"creators,omitempty"`
}

// DiscoverResponse est la réponse de GET /v1/discover.
type DiscoverResponse struct {
	Shelves []Shelf `json:"shelves"`
}
