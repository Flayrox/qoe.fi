package feed

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
)

func TestHomeFeed_AnonCacheHit(t *testing.T) {
	mr := miniredis.RunT(t)
	rc := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	defer rc.Close()

	// Aucun pool Postgres : un cache hit doit retourner le résultat sans toucher à la DB.
	svc := &Service{rc: rc}

	expected := HomeFeedResult{
		FollowedCreators: []HydratePublisher{},
		FollowedUserIDs:  []string{},
		Following:        HomeFeedGroup{Articles: []HydrateArticle{}, Thoughts: nil},
		Discover:         HomeFeedGroup{Articles: []HydrateArticle{{ID: "art_cached", Title: "Cached"}}, Thoughts: nil},
		Recommended:      HomeFeedGroup{Articles: []HydrateArticle{}, Thoughts: nil},
		Bookmarks:        []HydrateArticle{},
		ActivityData:     []int{0, 0, 0, 0, 0, 0, 0},
		MutedWords:       []string{},
		FollowingHidden:  []HiddenAuthor{},
	}
	raw, err := json.Marshal(expected)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if err := rc.Set(context.Background(), homeFeedAnonCacheKey, raw, 20*time.Second).Err(); err != nil {
		t.Fatalf("redis set: %v", err)
	}

	got, err := svc.HomeFeed(context.Background(), "")
	if err != nil {
		t.Fatalf("HomeFeed: %v", err)
	}
	if len(got.Discover.Articles) != 1 || got.Discover.Articles[0].ID != "art_cached" {
		t.Fatalf("expected cached discover article, got %+v", got.Discover.Articles)
	}
}
