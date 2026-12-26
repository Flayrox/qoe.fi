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

func TestEffectiveCaps(t *testing.T) {
	p := DefaultCaps
	daily, camp := EffectiveCaps(p, 1, 0, 0, nil, nil)
	if daily != 100 || camp != 200 {
		t.Fatalf("nouveau compte : %d/%d, attendu 100/200", daily, camp)
	}
	daily, camp = EffectiveCaps(p, 20, 200, 0, nil, nil)
	if daily != 500 || camp != 1000 {
		t.Fatalf("20 jours / 200 envois : %d/%d, attendu 500/1000", daily, camp)
	}
	// Taux de plainte/rebond mauvais : pas de montée, on reste au palier de base.
	daily, _ = EffectiveCaps(p, 200, 5000, 0.05, nil, nil)
	if daily != 100 {
		t.Fatalf("mauvais taux : %d, attendu palier de base 100", daily)
	}
	over := 77
	daily, camp = EffectiveCaps(p, 1, 0, 0, &over, nil)
	if daily != 77 || camp != 200 {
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
