package language

import "fmt"

// Predicate filtre les contenus dont la langue explicite n'appartient pas aux
// langues de lecture du lecteur (`User."readingLanguages"`).
//
// Même sémantique que Excluded : comparaison sur la sous-étiquette BCP-47
// (`fr-FR` = `fr`) et fail-open dès que la langue du contenu est inconnue ou
// que le lecteur n'a déclaré aucune langue. Les langues inférées ne filtrent
// jamais : elles servent au classement, pas à retirer du contenu.
//
// Le prédicat lit la préférence dans la ligne du viewer plutôt que de la
// passer en paramètre : il s'ajoute aux requêtes existantes sans décaler leurs
// placeholders, et un viewer NULL (visiteur) reste sans filtre. À n'activer que
// sur les surfaces de découverte (`Aliases.LanguageFilter`), jamais sur les
// Suivis, profils, fils ou réponses.
func Predicate(entity, viewer string) string {
	return fmt.Sprintf(`
  AND NOT EXISTS (
    SELECT 1 FROM "User" v
    WHERE v.id = %[1]s
      AND EXISTS (
        SELECT 1 FROM unnest(v."readingLanguages") l WHERE btrim(l) <> ''
      )
      AND COALESCE(%[2]s."language", '') <> ''
      AND NOT EXISTS (
        SELECT 1 FROM unnest(v."readingLanguages") l
        WHERE btrim(l) <> ''
          AND language_base(l) = language_base(%[2]s."language")
      )
  )`, viewer, entity)
}
