package emailverify

import (
	"net/http"

	"github.com/qoefi/api/internal/response"
)

// MessageEmailNonVerifie est le message unique renvoyé (403) quand un compte
// tente de publier sans avoir confirmé son adresse.
const MessageEmailNonVerifie = "Confirmez votre adresse e-mail avant votre première publication. Ouvrez le lien de confirmation reçu par e-mail, puis réessayez."

// Require répond 403 (code EMAIL_NOT_VERIFIED) ou 503 (vérification
// indisponible) et retourne false quand la publication doit être refusée.
// Un vérificateur nil (tests unitaires sans fournisseur) laisse passer.
func Require(w http.ResponseWriter, r *http.Request, v Verifier, userID string) bool {
	if v == nil {
		return true
	}
	ok, err := v.IsVerified(r.Context(), userID)
	if err != nil {
		response.ErrorCode(w, http.StatusServiceUnavailable, "email_verification_unavailable",
			"Vérification de l'adresse e-mail momentanément indisponible. Réessayez dans quelques instants.")
		return false
	}
	if !ok {
		response.ErrorCode(w, http.StatusForbidden, "EMAIL_NOT_VERIFIED", MessageEmailNonVerifie)
		return false
	}
	return true
}
