package language

// RankingWeights porte les coefficients du boost de classement par langue.
// Les valeurs viennent de SystemConfig (`feed.rank_language_boost` et
// `feed.rank_language_penalty`) ; les bornes sont appliquées par le module
// feed avant de construire ces poids.
type RankingWeights struct {
	// Boost : contenu dans une langue lue (défaut ×1,08).
	Boost float64
	// Penalty : contenu dans une langue connue mais non lue (défaut ×0,92).
	Penalty float64
}

// DefaultRankingWeights renvoie les coefficients historiques du moteur.
func DefaultRankingWeights() RankingWeights {
	return RankingWeights{Boost: 1.08, Penalty: 0.92}
}

// Affinity module le score d'un candidat selon les langues effectives.
// Les langues inférées ne retirent jamais de contenu : elles favorisent
// doucement ce que le lecteur lit déjà. Une langue inconnue ou une absence de
// préférence laisse le score intact.
func Affinity(content string, preferred []string, weights RankingWeights) float64 {
	// Une liste qui ne contient que des valeurs vides ne doit pas déclencher
	// la pénalité : c'est le même fail-open que Excluded.
	preferred = BaseList(preferred)
	if len(preferred) == 0 {
		return 1
	}
	known, matched := Match(content, preferred)
	switch {
	case !known:
		return 1
	case matched:
		return weights.Boost
	default:
		return weights.Penalty
	}
}
