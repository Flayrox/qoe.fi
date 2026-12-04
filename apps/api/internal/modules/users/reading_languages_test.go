package users

import (
	"errors"
	"reflect"
	"testing"
)

func TestNormalizeReadingLanguagesUsesDomainRules(t *testing.T) {
	got, err := normalizeReadingLanguages([]string{" FR ", "fr-CA", "", "en_us"})
	if err != nil {
		t.Fatalf("normalizeReadingLanguages: %v", err)
	}
	if want := []string{"fr", "fr-ca", "en-us"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}

	_, err = normalizeReadingLanguages([]string{"pas une langue"})
	var validation ValidationError
	if !errors.As(err, &validation) {
		t.Fatalf("code invalide : attendu ValidationError, obtenu %T (%v)", err, err)
	}

	tooMany := make([]string, 0, 11)
	for _, code := range []string{"fr", "en", "es", "de", "it", "pt", "nl", "ja", "ko", "zh", "ru"} {
		tooMany = append(tooMany, code)
	}
	_, err = normalizeReadingLanguages(tooMany)
	if !errors.As(err, &validation) {
		t.Fatalf("trop de langues : attendu ValidationError, obtenu %T (%v)", err, err)
	}
}
