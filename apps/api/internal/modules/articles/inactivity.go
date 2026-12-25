package articles

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"net/url"
	"strings"

	"github.com/qoefi/api/internal/publicurl"
)

// SignKeep génère la signature HMAC du lien « Rester abonné » envoyé dans le
// rappel d'inactivité newsletter. Le contexte est distinct de la
// désinscription ("keep:" au lieu de "pub:email") pour qu'une signature de
// désabonnement ne puisse jamais être rejouée comme un maintien d'abonnement,
// et inversement. Fail-closed : sans NEWSLETTER_UNSUB_SECRET, aucune signature.
func SignKeep(pubID, email string) string {
	secret := unsubscribeSecret()
	pubID = strings.TrimSpace(pubID)
	email = strings.ToLower(strings.TrimSpace(email))
	if secret == "" || pubID == "" || email == "" {
		return ""
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte("keep:" + pubID + ":" + email))
	return hex.EncodeToString(mac.Sum(nil))
}

// VerifyKeep valide en temps constant la signature d'un lien « Rester
// abonné ». Refuse tout secret absent, identifiant vide ou signature vide.
func VerifyKeep(pubID, email, sig string) bool {
	if strings.TrimSpace(pubID) == "" || strings.TrimSpace(email) == "" || sig == "" {
		return false
	}
	expected := SignKeep(pubID, email)
	if expected == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(expected), []byte(sig)) == 1
}

// BuildKeepURL construit le lien de maintien d'abonnement (cliquable depuis
// l'e-mail de rappel). Vide si le secret de signature n'est pas configuré.
func BuildKeepURL(pubID, email string) string {
	sig := SignKeep(pubID, email)
	if sig == "" {
		return ""
	}
	return fmt.Sprintf("%s/v1/newsletters/keep?pub=%s&email=%s&sig=%s",
		publicurl.Base(), url.QueryEscape(strings.TrimSpace(pubID)),
		url.QueryEscape(strings.ToLower(strings.TrimSpace(email))), sig)
}
