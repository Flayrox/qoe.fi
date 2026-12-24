package moderation

import "time"

// Délais de traitement affichés à l'utilisateur et mesurés par les files staff.
// Un signalement est traité sous 24 h ; un recours sous 72 h (plus strict que
// les 15 jours ouvrés prévus par les textes légaux).
const (
	ReportResponseSLA = 24 * time.Hour
	AppealDecisionSLA = 72 * time.Hour
)

// SLAState dérive l'état d'un dossier : fermé, dépassé, bientôt dû ou à l'heure.
func SLAState(due time.Time, open bool, now time.Time) string {
	if !open {
		return "closed"
	}
	if due.Before(now) {
		return "breached"
	}
	if due.Before(now.Add(24 * time.Hour)) {
		return "due_soon"
	}
	return "on_track"
}
