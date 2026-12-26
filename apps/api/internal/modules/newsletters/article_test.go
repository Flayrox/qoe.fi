package newsletters

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
	db "github.com/qoefi/api/internal/database"
)

// Tests de la newsletter rattachée à un article : chemin par défaut, ouvert
// à tous les comptes ; le message libre sans article reste réservé au Pro.

func articleRow(pubID string) db.GetArticleForNewsletterRow {
	return db.GetArticleForNewsletterRow{
		ID:           "art_1",
		Title:        "Mon article",
		Slug:         "mon-article",
		Content:      "<p>Voici un résumé <strong>court</strong> de l'article.</p>",
		ReadingTime:  4,
		PublisherId:  pubID,
		Published:    true,
		Status:       "PUBLISHED",
		Subdomain:    pgtype.Text{String: "redaction", Valid: true},
		CategorySlug: "tech",
	}
}

func TestCreateDraft_ArticleRemplitSujetEtCorps(t *testing.T) {
	row := articleRow("pub_1")
	q := &fakeQuerier{owns: true, articles: map[string]db.GetArticleForNewsletterRow{"art_1": row}}
	svc := NewService(q, nil)

	id := "art_1"
	issue, err := svc.CreateDraft(context.Background(), "user_1", CreateInput{
		PublisherID: "pub_1",
		ArticleID:   &id,
	})
	if err != nil {
		t.Fatalf("CreateDraft: %v", err)
	}
	if issue.Subject != "Mon article" {
		t.Fatalf("sujet par défaut = %q", issue.Subject)
	}
	if issue.ArticleID == nil || *issue.ArticleID != "art_1" {
		t.Fatalf("articleId = %v, attendu art_1", issue.ArticleID)
	}
	if !q.created.ArticleId.Valid || q.created.ArticleId.String != "art_1" {
		t.Fatalf("articleId stocké = %+v", q.created.ArticleId)
	}
	body := issue.Html
	if !strings.Contains(body, "https://redaction.qoe.fi/tech/mon-article") {
		t.Fatalf("lien de l'article absent du corps : %s", body)
	}
	if !strings.Contains(body, "Mon article") || !strings.Contains(body, "Voici un résumé") {
		t.Fatalf("titre ou extrait absent du corps : %s", body)
	}
}

func TestCreateDraft_ArticleGardeSujetEtCorpsFournis(t *testing.T) {
	row := articleRow("pub_1")
	q := &fakeQuerier{owns: true, articles: map[string]db.GetArticleForNewsletterRow{"art_1": row}}
	svc := NewService(q, nil)

	id := "art_1"
	issue, err := svc.CreateDraft(context.Background(), "user_1", CreateInput{
		PublisherID: "pub_1",
		Subject:     "Mon sujet",
		Html:        "<p>Mon texte</p>",
		ArticleID:   &id,
	})
	if err != nil {
		t.Fatalf("CreateDraft: %v", err)
	}
	if issue.Subject != "Mon sujet" || issue.Html != "<p>Mon texte</p>" {
		t.Fatalf("contenu fourni écrasé : %q / %q", issue.Subject, issue.Html)
	}
}

func TestCreateDraft_ArticleRefuse(t *testing.T) {
	ctx := context.Background()
	pubID := "pub_1"

	// Article d'une autre publication.
	other := articleRow("pub_autre")
	q := &fakeQuerier{owns: true, articles: map[string]db.GetArticleForNewsletterRow{"art_1": other}}
	svc := NewService(q, nil)
	id := "art_1"
	if _, err := svc.CreateDraft(ctx, "user_1", CreateInput{PublisherID: pubID, ArticleID: &id}); !errors.Is(err, errArticleForbidden) {
		t.Fatalf("article d'une autre publication = %v, attendu errArticleForbidden", err)
	}

	// Article masqué par la modération.
	hidden := articleRow(pubID)
	hidden.IsHiddenByModerator = true
	q = &fakeQuerier{owns: true, articles: map[string]db.GetArticleForNewsletterRow{"art_1": hidden}}
	svc = NewService(q, nil)
	if _, err := svc.CreateDraft(ctx, "user_1", CreateInput{PublisherID: pubID, ArticleID: &id}); !errors.Is(err, errArticleHidden) {
		t.Fatalf("article masqué = %v, attendu errArticleHidden", err)
	}

	// Article inexistant.
	q = &fakeQuerier{owns: true}
	svc = NewService(q, nil)
	if _, err := svc.CreateDraft(ctx, "user_1", CreateInput{PublisherID: pubID, ArticleID: &id}); !errors.Is(err, errArticleNotFound) {
		t.Fatalf("article inexistant = %v, attendu errArticleNotFound", err)
	}
}

func TestListLinkableArticles_CalculeLURLPublique(t *testing.T) {
	q := &fakeQuerier{
		owns: true,
		linkable: []db.ListArticlesForNewsletterRow{{
			ID:           "art_1",
			Title:        "Mon article",
			Slug:         "mon-article",
			Content:      "<p>Un extrait.</p>",
			Subdomain:    pgtype.Text{String: "redaction", Valid: true},
			CategorySlug: "tech",
		}},
	}
	svc := NewService(q, nil)
	items, err := svc.ListLinkableArticles(context.Background(), "user_1", "pub_1")
	if err != nil {
		t.Fatalf("ListLinkableArticles: %v", err)
	}
	if len(items) != 1 || items[0].URL != "https://redaction.qoe.fi/tech/mon-article" {
		t.Fatalf("items = %+v", items)
	}
	if items[0].Excerpt != "Un extrait." || items[0].Title != "Mon article" {
		t.Fatalf("extrait/titre = %+v", items[0])
	}
}

// Intégration : une newsletter rattachée à un article part sans forfait Pro,
// alors qu'un message libre sans article reste refusé (errProRequired).
func TestNewsletterArticle_SansProEnvoiAutorise(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)

	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Article" (id, title, slug, content, published, status, "publisherId", "authorId", "updatedAt")
		VALUES ('art_nl_1', 'Article newsletter', 'article-newsletter', '<p>Extrait de test assez long.</p>', true, 'PUBLISHED', $1, $2, now())
	`, pubID, ownerID); err != nil {
		t.Fatalf("article: %v", err)
	}

	svc := newTestService()
	svc.SetPool(poolTest)

	// Message libre sans article, sans Pro → toujours refusé.
	libre, err := svc.CreateDraft(ctx, ownerID, CreateInput{
		PublisherID: pubID, Subject: "Libre", Html: "<p>Texte</p>",
	})
	if err != nil {
		t.Fatalf("draft libre: %v", err)
	}
	if err := svc.Send(ctx, ownerID, libre.ID); !errors.Is(err, errProRequired) {
		t.Fatalf("envoi libre sans Pro = %v, attendu errProRequired", err)
	}

	// Brouillon lié à l'article : sujet et lien repris par défaut.
	artID := "art_nl_1"
	linked, err := svc.CreateDraft(ctx, ownerID, CreateInput{PublisherID: pubID, ArticleID: &artID})
	if err != nil {
		t.Fatalf("draft lié: %v", err)
	}
	if linked.Subject != "Article newsletter" || !strings.Contains(linked.Html, "/article-newsletter") {
		t.Fatalf("brouillon lié = %+v", linked)
	}
	if _, err := poolTest.Exec(ctx, `UPDATE "NewsletterIssue" SET "reviewStatus" = 'approved' WHERE id = $1`, linked.ID); err != nil {
		t.Fatalf("approve: %v", err)
	}
	if err := svc.Send(ctx, ownerID, linked.ID); err != nil {
		t.Fatalf("envoi lié sans Pro: %v, attendu succès", err)
	}

	// Digest multi-articles, sans Pro : ouvert à tous les forfaits.
	digest, err := svc.CreateDigestDraft(ctx, ownerID, DigestInput{PublisherID: pubID})
	if err != nil {
		t.Fatalf("digest sans Pro: %v", err)
	}
	if !digest.IsDigest {
		t.Fatalf("digest non marqué isDigest: %+v", digest)
	}
	if _, err := poolTest.Exec(ctx, `UPDATE "NewsletterIssue" SET "reviewStatus" = 'approved' WHERE id = $1`, digest.ID); err != nil {
		t.Fatalf("approve digest: %v", err)
	}
	if err := svc.Send(ctx, ownerID, digest.ID); err != nil {
		t.Fatalf("envoi du digest sans Pro: %v, attendu succès", err)
	}

	// Liste des articles rattachables : l'article publié est proposé avec son URL.
	items, err := svc.ListLinkableArticles(ctx, ownerID, pubID)
	if err != nil {
		t.Fatalf("ListLinkableArticles: %v", err)
	}
	if len(items) != 1 || items[0].ID != "art_nl_1" || !strings.HasSuffix(items[0].URL, "/article-newsletter") {
		t.Fatalf("articles = %+v", items)
	}
}
