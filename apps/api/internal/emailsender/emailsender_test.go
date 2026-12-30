package emailsender

import (
	"context"
	"errors"
	"strings"
	"testing"
)

func TestValidateLocal_Format(t *testing.T) {
	valid := []string{"p-1a2b3c4d", "legazette", "le-media.2026", "a", "LeMedia"}
	for _, in := range valid {
		if err := ValidateLocal(in); err != nil {
			t.Errorf("ValidateLocal(%q) = %v, attendu nil", in, err)
		}
	}
	invalid := []string{"", "le media", "-debut", "fin-", ".point", "point.", "double..point", "a_b", "a@b", strings.Repeat("a", 65)}
	for _, in := range invalid {
		if err := ValidateLocal(in); !errors.Is(err, ErrInvalidLocal) {
			t.Errorf("ValidateLocal(%q) = %v, attendu ErrInvalidLocal", in, err)
		}
	}
}

func TestValidateLocal_Reserved(t *testing.T) {
	for _, in := range []string{"news", "bounce", "admin", "POSTMASTER", "unsubscribe", "support", "mailer-daemon", "no-reply"} {
		if err := ValidateLocal(in); !errors.Is(err, ErrReservedLocal) {
			t.Errorf("ValidateLocal(%q) = %v, attendu ErrReservedLocal", in, err)
		}
	}
}

func TestAddressAndFromHeader(t *testing.T) {
	t.Setenv("EMAIL_BULK_DOMAIN", "")
	if got := Address("p-1a2b3c4d"); got != "p-1a2b3c4d@send.qoe.fi" {
		t.Fatalf("Address = %q", got)
	}
	// Le nom affiché suit la publication ; l'adresse ne change pas.
	if got := FromHeader("Le Média Clair", "p-1a2b3c4d"); got != "Le Média Clair <p-1a2b3c4d@send.qoe.fi>" {
		t.Fatalf("FromHeader = %q", got)
	}
	if got := FromHeader("Le Média Renommé", "p-1a2b3c4d"); !strings.HasSuffix(got, "<p-1a2b3c4d@send.qoe.fi>") {
		t.Fatalf("renommage : adresse modifiée (%q)", got)
	}
	if got := Address(""); got != "" {
		t.Fatalf("Address vide = %q", got)
	}
}

func TestGenerateLocal(t *testing.T) {
	seen := map[string]bool{}
	for i := 0; i < 50; i++ {
		local, err := GenerateLocal()
		if err != nil {
			t.Fatalf("GenerateLocal: %v", err)
		}
		if err := ValidateLocal(local); err != nil {
			t.Fatalf("généré invalide %q: %v", local, err)
		}
		if !strings.HasPrefix(local, "p-") {
			t.Fatalf("préfixe inattendu : %q", local)
		}
		if seen[local] {
			t.Fatalf("collision de génération : %q", local)
		}
		seen[local] = true
	}
}

func TestEnsureIdentity_CreeUneFoisPuisRetourneLaMeme(t *testing.T) {
	ctx := context.Background()
	store := map[string]string{} // publisherID -> local
	taken := map[string]bool{}
	get := func(_ context.Context, pub string) (string, error) {
		return store[pub], nil
	}
	create := func(_ context.Context, pub, local string) (int64, error) {
		if taken[local] {
			return 0, nil
		}
		taken[local] = true
		store[pub] = local
		return 1, nil
	}
	gen := func() (string, error) { return "p-aaaaaaaa", nil }

	first, err := EnsureIdentity(ctx, get, create, gen, "pub_1")
	if err != nil || first != "p-aaaaaaaa" {
		t.Fatalf("première = %q / %v", first, err)
	}
	// Appel suivant, même avec un autre générateur : l'identité reste la même.
	second, err := EnsureIdentity(ctx, get, create, func() (string, error) { return "p-bbbbbbbb", nil }, "pub_1")
	if err != nil || second != "p-aaaaaaaa" {
		t.Fatalf("deuxième = %q / %v", second, err)
	}
	// Une AUTRE publication ne peut pas prendre le même pseudo : collision,
	// puis tirage suivant accepté.
	calls := 0
	other, err := EnsureIdentity(ctx, get, create, func() (string, error) {
		calls++
		if calls == 1 {
			return "p-aaaaaaaa", nil
		}
		return "p-cccccccc", nil
	}, "pub_2")
	if err != nil || other != "p-cccccccc" {
		t.Fatalf("autre publication = %q / %v", other, err)
	}
}

func TestEnsureIdentity_NeReutilisePasUnPseudoRetire(t *testing.T) {
	ctx := context.Background()
	// Pseudo d'une publication supprimée : pris (retired), publisherId NULL.
	taken := map[string]bool{"p-deadbeef": true}
	store := map[string]string{}
	get := func(_ context.Context, pub string) (string, error) { return store[pub], nil }
	create := func(_ context.Context, pub, local string) (int64, error) {
		if taken[local] {
			return 0, nil
		}
		taken[local] = true
		store[pub] = local
		return 1, nil
	}
	calls := 0
	local, err := EnsureIdentity(ctx, get, create, func() (string, error) {
		calls++
		if calls == 1 {
			return "p-deadbeef", nil
		}
		return "p-11112222", nil
	}, "pub_new")
	if err != nil || local != "p-11112222" {
		t.Fatalf("pseudo = %q / %v (le pseudo retiré doit rester bloqué)", local, err)
	}
}
