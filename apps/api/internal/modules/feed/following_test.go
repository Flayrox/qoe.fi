package feed

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
)

func TestFollowingFeed_ReturnsFollowedPosts(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	readerID, err := seedEngine(ctx, poolTest)
	if err != nil {
		t.Fatalf("seed engine: %v", err)
	}
	aliceID := "00000000-0000-0000-0000-000000000011"

	// Alice possède la publication ; le lecteur la suit.
	if _, err := poolTest.Exec(ctx,
		`UPDATE "User" SET "publisherId" = 'pub_engine' WHERE id = $1::uuid`, aliceID); err != nil {
		t.Fatalf("link alice pub: %v", err)
	}
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "Follows" (id, "readerId", "publisherId")
		 VALUES (gen_random_uuid()::text, $1::uuid, 'pub_engine')`, readerID); err != nil {
		t.Fatalf("follow: %v", err)
	}

	svc := newTestService()
	res, err := svc.FollowingFeed(ctx, readerID, 10, 0)
	if err != nil {
		t.Fatalf("FollowingFeed: %v", err)
	}
	if len(res.Items) == 0 {
		t.Fatal("following feed : aucune pensée alors que le lecteur suit Alice")
	}
	// hasMore avec un take+1 : limit=1 mais 1 seule pensée → false.
	res2, err := svc.FollowingFeed(ctx, readerID, 1, 0)
	if err != nil {
		t.Fatalf("FollowingFeed(1): %v", err)
	}
	if len(res2.Items) == 0 {
		t.Fatal("following feed limit=1 vide")
	}
}

func TestFollowingFeed_NoFollowsEmpty(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	if _, err := seedEngine(ctx, poolTest); err != nil {
		t.Fatalf("seed engine: %v", err)
	}
	svc := newTestService()
	res, err := svc.FollowingFeed(ctx, "00000000-0000-0000-0000-000000000010", 10, 0)
	if err != nil {
		t.Fatalf("FollowingFeed: %v", err)
	}
	if len(res.Items) != 0 {
		t.Fatalf("sans follow, items = %d, attendu 0", len(res.Items))
	}
}

func TestTrending_ReturnsRecentPosts(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	if _, err := seedEngine(ctx, poolTest); err != nil {
		t.Fatalf("seed engine: %v", err)
	}
	svc := newTestService()
	res, err := svc.Trending(ctx, "00000000-0000-0000-0000-000000000010", 10, 0)
	if err != nil {
		t.Fatalf("Trending: %v", err)
	}
	if len(res.Items) == 0 {
		t.Fatal("trending vide alors que des pensées existent")
	}
}

func TestFollowingArticles_FilterAndPagination(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	readerID, err := seedEngine(ctx, poolTest)
	if err != nil {
		t.Fatalf("seed engine: %v", err)
	}
	aliceID := "00000000-0000-0000-0000-000000000011"
	bobID := "00000000-0000-0000-0000-000000000012"

	// Nettoyer les articles de seedEngine pour maîtriser le jeu de données.
	if _, err := poolTest.Exec(ctx, `DELETE FROM "Article"`); err != nil {
		t.Fatalf("clear articles: %v", err)
	}
	// Publications : pub_engine (Alice PERSONAL), pub_bob (Bob PERSONAL), pub_media (MEDIA).
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Publisher" (id, type, name, slug, "createdAt", "updatedAt")
		VALUES ('pub_bob', 'PERSONAL', 'Bob Pub', 'bob-pub', now(), now()),
		       ('pub_media', 'MEDIA', 'Le Média', 'le-media', now(), now())
	`); err != nil {
		t.Fatalf("insert publishers: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `UPDATE "User" SET "publisherId" = 'pub_engine' WHERE id = $1::uuid`, aliceID); err != nil {
		t.Fatalf("link alice: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `UPDATE "User" SET "publisherId" = 'pub_bob' WHERE id = $1::uuid`, bobID); err != nil {
		t.Fatalf("link bob: %v", err)
	}

	// Articles :
	// - art_alice_1 : publication d'Alice (suivie) — le plus récent
	// - art_alice_cross : publié dans pub_media avec showOnPersonalProfile=true (suivi via Alice)
	// - art_alice_media_only : publié dans pub_media avec showOnPersonalProfile=false (hors suivi)
	// - art_alice_future : programmé dans le futur (exclu)
	// - art_bob_1 : publication de Bob (non suivie)
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Article" (id, title, slug, content, published, visibility, "readingTime",
		                       status, "publisherId", "authorId", "showOnPersonalProfile",
		                       "scheduledAt", "createdAt", "updatedAt")
		VALUES
		  ('art_alice_1', 'Article Alice', 'article-alice', '<p>Alice</p>', true, 'PUBLIC', 4,
		   'PUBLISHED', 'pub_engine', $1::uuid, true, NULL, now() - interval '1 minute', now()),
		  ('art_alice_cross', 'Article Cross', 'article-cross', '<p>Cross</p>', true, 'PUBLIC', 5,
		   'PUBLISHED', 'pub_media', $1::uuid, true, NULL, now() - interval '2 minutes', now()),
		  ('art_alice_media_only', 'Article Media Seul', 'article-media-only', '<p>Media</p>', true, 'PUBLIC', 5,
		   'PUBLISHED', 'pub_media', $1::uuid, false, NULL, now() - interval '3 minutes', now()),
		  ('art_alice_future', 'Article Futur', 'article-futur', '<p>Futur</p>', true, 'PUBLIC', 3,
		   'PUBLISHED', 'pub_engine', $1::uuid, true, now() + interval '1 day', now(), now()),
		  ('art_bob_1', 'Article Bob', 'article-bob', '<p>Bob</p>', true, 'PUBLIC', 6,
		   'PUBLISHED', 'pub_bob', $2::uuid, true, NULL, now() - interval '30 seconds', now())
	`, aliceID, bobID); err != nil {
		t.Fatalf("insert articles: %v", err)
	}

	// Lecteur suit uniquement Alice (`pub_engine`).
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Follows" (id, "readerId", "publisherId")
		VALUES (gen_random_uuid()::text, $1::uuid, 'pub_engine')
	`, readerID); err != nil {
		t.Fatalf("follow alice: %v", err)
	}

	decode := func(t *testing.T, body []byte) ArticleFeedResult {
		t.Helper()
		var out ArticleFeedResult
		if err := json.Unmarshal(body, &out); err != nil {
			t.Fatalf("decode response: %v (raw=%s)", err, string(body))
		}
		return out
	}

	// 1. Anonyme avec ?following=1 → 200 vide, ne fuit pas le flux global.
	rAnon := newRouter(t, "")
	rrAnon := keyGet(t, rAnon, "/v1/feed/articles?following=1")
	if rrAnon.Code != http.StatusOK {
		t.Fatalf("anon following code = %d", rrAnon.Code)
	}
	anonRes := decode(t, rrAnon.Body.Bytes())
	if len(anonRes.Items) != 0 || anonRes.HasMore {
		t.Fatalf("anonyme ?following=1 doit être vide, reçu %d items", len(anonRes.Items))
	}

	// 2. Authentifié avec ?following=1 → art_alice_1 + art_alice_cross uniquement.
	rAuth := newRouter(t, readerID)
	rr1 := keyGet(t, rAuth, "/v1/feed/articles?following=1")
	if rr1.Code != http.StatusOK {
		t.Fatalf("auth ?following=1 code = %d, body=%s", rr1.Code, rr1.Body.String())
	}
	res1 := decode(t, rr1.Body.Bytes())
	if len(res1.Items) != 2 {
		t.Fatalf("attendu 2 articles suivis, reçu %d (%+v)", len(res1.Items), res1.Items)
	}
	if res1.Items[0].ID != "art_alice_1" || res1.Items[1].ID != "art_alice_cross" {
		t.Fatalf("ordre/ids inattendus : %s, %s", res1.Items[0].ID, res1.Items[1].ID)
	}
	if res1.HasMore {
		t.Fatal("hasMore attendu false")
	}

	// 3. ?following=true est un alias strict de ?following=1.
	rrTrue := keyGet(t, rAuth, "/v1/feed/articles?following=true")
	if rrTrue.Code != http.StatusOK {
		t.Fatalf("auth ?following=true code = %d", rrTrue.Code)
	}
	resTrue := decode(t, rrTrue.Body.Bytes())
	if len(resTrue.Items) != 2 || resTrue.Items[0].ID != "art_alice_1" {
		t.Fatalf("?following=true divergent : %d items", len(resTrue.Items))
	}

	// 4. Pagination limit=1 + cursor=1.
	rrPage1 := keyGet(t, rAuth, "/v1/feed/articles?following=1&limit=1")
	page1 := decode(t, rrPage1.Body.Bytes())
	if len(page1.Items) != 1 || page1.Items[0].ID != "art_alice_1" || !page1.HasMore || page1.NextCursor != "1" {
		t.Fatalf("page 1 invalide : %+v", page1)
	}
	rrPage2 := keyGet(t, rAuth, "/v1/feed/articles?following=1&limit=1&cursor=1")
	page2 := decode(t, rrPage2.Body.Bytes())
	if len(page2.Items) != 1 || page2.Items[0].ID != "art_alice_cross" || page2.HasMore {
		t.Fatalf("page 2 invalide : %+v", page2)
	}

	// 5. Sans ?following, le flux global inclut Bob et pub_media.
	rrGlobal := keyGet(t, rAuth, "/v1/feed/articles")
	globalRes := decode(t, rrGlobal.Body.Bytes())
	if len(globalRes.Items) != 4 {
		t.Fatalf("flux global attendu 4 articles publiés (hors futur), reçu %d", len(globalRes.Items))
	}

	// 6. Blocage d'Alice → exclut ses articles même si suivie.
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "BlockedUser" (id, "creatorId", "readerId")
		VALUES (gen_random_uuid()::text, $1::uuid, $2::uuid)
	`, aliceID, readerID); err != nil {
		t.Fatalf("block alice: %v", err)
	}
	rrBlocked := keyGet(t, rAuth, "/v1/feed/articles?following=1")
	blockedRes := decode(t, rrBlocked.Body.Bytes())
	if len(blockedRes.Items) != 0 {
		t.Fatalf("auteur bloqué ne doit pas apparaître, reçu %d items", len(blockedRes.Items))
	}
}
