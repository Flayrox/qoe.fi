package tracking

import (
	"context"
	"testing"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
)

func TestTrackShowLess_CallsDiscoverCacheInvalidator(t *testing.T) {
	var invalidatedUsers []string
	svc := NewService(nil).SetDiscoverCacheInvalidator(func(_ context.Context, uid string) {
		invalidatedUsers = append(invalidatedUsers, uid)
	})
	svc.showLessPersist = func(_ context.Context, userID, articleID, _ string) (string, bool, error) {
		return "fb-" + userID + "-" + articleID, true, nil
	}

	feedbackID, vectorAdjusted, err := svc.TrackShowLess(context.Background(), "user-42", "art-9", "")
	if err != nil {
		t.Fatalf("TrackShowLess: %v", err)
	}
	if feedbackID != "fb-user-42-art-9" || !vectorAdjusted {
		t.Fatalf("résultat inattendu: feedbackID=%q vectorAdjusted=%v", feedbackID, vectorAdjusted)
	}
	if len(invalidatedUsers) != 1 || invalidatedUsers[0] != "user-42" {
		t.Fatalf("invalidateur appelé avec %v, attendu [user-42]", invalidatedUsers)
	}
}

func TestTrackShowLess_RedisDeletesOnlyTargetUserDiscoverKey(t *testing.T) {
	mr := miniredis.RunT(t)
	rc := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rc.Close() })

	const targetUser = "user-target-123"
	const otherUser = "user-other-456"
	if err := mr.Set(discoverCacheKey(targetUser), `{"shelves":[]}`); err != nil {
		t.Fatalf("seed target key: %v", err)
	}
	if err := mr.Set(discoverCacheKey(otherUser), `{"shelves":[]}`); err != nil {
		t.Fatalf("seed other key: %v", err)
	}

	svc := NewService(nil).SetRedisCache(rc)
	svc.showLessPersist = func(_ context.Context, _, _, _ string) (string, bool, error) {
		return "fb-1", false, nil
	}

	if _, _, err := svc.TrackShowLess(context.Background(), targetUser, "art-1", ""); err != nil {
		t.Fatalf("TrackShowLess: %v", err)
	}

	if mr.Exists(discoverCacheKey(targetUser)) {
		t.Fatalf("la clé %q aurait dû être supprimée", discoverCacheKey(targetUser))
	}
	if !mr.Exists(discoverCacheKey(otherUser)) {
		t.Fatalf("la clé %q d'un autre utilisateur ne doit pas être supprimée", discoverCacheKey(otherUser))
	}
}

func TestTrackShowLess_GracefulWhenRedisNilOrUnreachable(t *testing.T) {
	stubPersist := func(_ context.Context, _, _, _ string) (string, bool, error) {
		return "fb-1", false, nil
	}

	// Sans Redis configuré : aucun panic.
	svcNil := NewService(nil).SetRedisCache(nil)
	svcNil.showLessPersist = stubPersist
	if _, _, err := svcNil.TrackShowLess(context.Background(), "user-1", "art-1", ""); err != nil {
		t.Fatalf("TrackShowLess sans Redis: %v", err)
	}

	// Redis injoignable : échoue silencieusement dans la fenêtre courte (200 ms).
	rcDown := redis.NewClient(&redis.Options{Addr: "127.0.0.1:1"})
	t.Cleanup(func() { _ = rcDown.Close() })
	svcDown := NewService(nil).SetRedisCache(rcDown)
	svcDown.showLessPersist = stubPersist
	if _, _, err := svcDown.TrackShowLess(context.Background(), "user-1", "art-1", ""); err != nil {
		t.Fatalf("TrackShowLess Redis injoignable: %v", err)
	}
}

func TestTrackShowLess_DoesNotInvalidateOnInvalidInputOrDBError(t *testing.T) {
	called := 0
	svc := NewService(unreachablePool(t)).SetDiscoverCacheInvalidator(func(_ context.Context, _ string) {
		called++
	})

	if _, _, err := svc.TrackShowLess(context.Background(), "", "art-1", ""); err != nil {
		t.Fatalf("TrackShowLess sans userID: %v", err)
	}
	if _, _, err := svc.TrackShowLess(context.Background(), "user-1", "", ""); err != nil {
		t.Fatalf("TrackShowLess sans cible: %v", err)
	}
	if _, _, err := svc.TrackShowLess(context.Background(), "user-1", "art-1", ""); err == nil {
		t.Fatal("base injoignable → erreur attendue")
	}
	if called != 0 {
		t.Fatalf("invalidateur appelé %d fois alors qu'aucun SHOW_LESS n'a abouti", called)
	}
}
