package moderation

import (
	"testing"
	"time"
)

func TestSLAState(t *testing.T) {
	now := time.Date(2026, 12, 24, 12, 0, 0, 0, time.UTC)
	if got := SLAState(now.Add(-time.Minute), true, now); got != "breached" {
		t.Fatalf("dépassé = %s", got)
	}
	if got := SLAState(now.Add(2*time.Hour), true, now); got != "due_soon" {
		t.Fatalf("bientôt dû = %s", got)
	}
	if got := SLAState(now.Add(48*time.Hour), true, now); got != "on_track" {
		t.Fatalf("à l'heure = %s", got)
	}
	if got := SLAState(now.Add(-time.Hour), false, now); got != "closed" {
		t.Fatalf("fermé = %s", got)
	}
}

func TestIsCSAMFinding(t *testing.T) {
	if !isCSAMFinding([]string{"sexual/minors"}, "omni-moderation-latest") {
		t.Fatal("sexual/minors doit être reconnu CSAM")
	}
	if !isCSAMFinding([]string{"MODERATION_CSAM"}, "fast-path") {
		t.Fatal("MODERATION_CSAM doit être reconnu CSAM")
	}
	if isCSAMFinding([]string{"violence/graphic"}, "omni-moderation-latest") {
		t.Fatal("violence graphique ne doit pas être classée CSAM")
	}
}
