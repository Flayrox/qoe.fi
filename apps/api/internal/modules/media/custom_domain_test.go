package media

import (
	"context"
	"testing"
)

func TestCustomDomainRefusesPlatformAndInternalHosts(t *testing.T) {
	s := &Service{}
	ctx := context.Background()
	for _, host := range []string{
		"qoe.fi",
		"api.qoe.fi",
		"evil.qoe.fi",
		"qoe.test",
		"localhost",
		"127.0.0.1",
		"printer.local",
		"metadata.internal",
	} {
		if _, err := s.validateSettingsField(ctx, "pub-1", "customDomain", host); err == nil {
			t.Fatalf("domaine réservé accepté: %q", host)
		}
	}
	// Un domaine réel reste accepté, y compris avec un point final (FQDN).
	for _, host := range []string{"blog.example.com", "blog.example.com."} {
		got, err := s.validateSettingsField(ctx, "pub-1", "customDomain", host)
		if err != nil {
			t.Fatalf("domaine légitime %q refusé: %v", host, err)
		}
		if got != "blog.example.com" {
			t.Fatalf("normalisation de %q = %q", host, got)
		}
	}
}
