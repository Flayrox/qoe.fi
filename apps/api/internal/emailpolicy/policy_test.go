package emailpolicy

import "testing"

func TestForbiddenNameMatch(t *testing.T) {
	list := []string{"Le Monde", "qoefi", "tf1", "qoe"}
	cases := []struct {
		name string
		hit  bool
	}{
		{"Le Monde", true},
		{"lemonde.fr", true},
		{"Le Monde Libre", true},
		{"Le Médiocre", false},
		{"Mon journal", false},
		{"QOEFI", true},
		{"TF1", true},

		{"télé 1", false},
		{"qoe", true},
		{"qoe et compagnie", false}, // mot court : identique seulement
	}
	for _, tc := range cases {
		_, hit := ForbiddenNameMatch(tc.name, list)
		if hit != tc.hit {
			t.Errorf("ForbiddenNameMatch(%q) = %v, attendu %v", tc.name, hit, tc.hit)
		}
	}
}

func TestForbiddenNamesIncludesInsults(t *testing.T) {
	for _, name := range []string{"Connard", "Le Roi de la Merde", "Putain de journal", "FDP"} {
		if _, hit := ForbiddenNameMatch(name, DefaultForbiddenNames); !hit {
			t.Errorf("ForbiddenNameMatch(%q) = false, attendu refusé (insulte)", name)
		}
	}
	for _, name := range []string{"Habitat", "La Technique", "Le Républicain", "Mon journal"} {
		if hitBy, hit := ForbiddenNameMatch(name, DefaultForbiddenNames); hit {
			t.Errorf("ForbiddenNameMatch(%q) = %q, attendu autorisé", name, hitBy)
		}
	}
}

func TestEffectiveCaps(t *testing.T) {
	p := DefaultCaps
	daily, camp := EffectiveCaps(p, 1, 0, 0, nil, nil)
	if daily != 100 || camp != 300 {
		t.Fatalf("nouveau compte : %d/%d, attendu 100/300", daily, camp)
	}
	daily, camp = EffectiveCaps(p, 8, 100, 0, nil, nil)
	if daily != 500 || camp != 2000 {
		t.Fatalf("établi : %d/%d, attendu 500/2000", daily, camp)
	}
	daily, camp = EffectiveCaps(p, 30, 1000, 0, nil, nil)
	if daily != 2000 || camp != 10000 {
		t.Fatalf("confirmé : %d/%d, attendu 2000/10000", daily, camp)
	}
	daily, camp = EffectiveCaps(p, 90, 5000, 0.004, nil, nil)
	if daily != 10000 || camp != 50000 {
		t.Fatalf("premium : %d/%d, attendu 10000/50000", daily, camp)
	}
	// Taux de plainte/rebond mauvais : pas de montée, on reste au palier de base.
	daily, _ = EffectiveCaps(p, 200, 5000, 0.05, nil, nil)
	if daily != 100 {
		t.Fatalf("mauvais taux : %d, attendu palier de base 100", daily)
	}
	// Palier premium : taux entre 0,5 % et 2 % → plafonné au palier confirmé.
	daily, _ = EffectiveCaps(p, 200, 5000, 0.01, nil, nil)
	if daily != 2000 {
		t.Fatalf("taux 1 %% : %d, attendu palier confirmé 2000", daily)
	}
	over := 77
	daily, camp = EffectiveCaps(p, 1, 0, 0, &over, nil)
	if daily != 77 || camp != 300 {
		t.Fatalf("override : %d/%d", daily, camp)
	}
}

func TestRetentionDefaultsAndNormalize(t *testing.T) {
	if r := Retention(t.Context(), nil); r.EmailTracesMonths != 24 || r.NotificationDays != 90 {
		t.Fatalf("défauts de rétention = %+v", r)
	}
	if got := NormalizeName("L'Équipe !"); got != "lequipe" {
		t.Fatalf("NormalizeName = %q", got)
	}
}
