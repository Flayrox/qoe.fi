package emailguard

import "testing"

func TestIsDisposable(t *testing.T) {
	cases := []struct {
		email string
		want  bool
	}{
		{"alice@yopmail.com", true},
		{"Alice@YOPMAIL.FR", true},
		{"boite@sub.yopmail.com", true},
		{"alice@10minutemail.net", true},
		{"alice@guerrillamail.org", true},
		{"alice@gmail.com", false},
		{"alice@qoe.fi", false},
		{"alice@notyopmail.com", false},
		{"pasunemail", false},
		{"", false},
	}
	for _, tc := range cases {
		if got := IsDisposable(tc.email); got != tc.want {
			t.Errorf("IsDisposable(%q) = %v, attendu %v", tc.email, got, tc.want)
		}
	}
}

func TestDomainEtListe(t *testing.T) {
	if got := Domain(" Jean@Example.COM. "); got != "example.com" {
		t.Fatalf("Domain = %q", got)
	}
	if Domains() < 100 {
		t.Fatalf("liste jetable trop courte: %d", Domains())
	}
}
