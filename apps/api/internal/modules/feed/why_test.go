package feed

import (
	"testing"

	"github.com/qoefi/api/internal/modules/posts"
)

func TestApplyHomeTabWhy(t *testing.T) {
	cases := []struct {
		tab     string
		wantWhy string
	}{
		{"following", "Vous suivez l’auteur."},
		{"discover", "Découverte hors de votre bulle."},
		{"recommended", "Recommandé selon vos lectures."},
	}

	for _, tc := range cases {
		t.Run(tc.tab, func(t *testing.T) {
			group := HomeFeedGroup{
				Articles: []HydrateArticle{{ID: "art-1"}, {ID: "art-2", Why: "Raison existante."}},
				Thoughts: []posts.FeedSlice{
					{TargetPost: posts.FeedPost{ID: "post-1"}},
					{TargetPost: posts.FeedPost{ID: "post-2", Why: "Déjà renseigné."}},
				},
			}
			applyHomeTabWhy(&group, tc.tab)

			if group.Articles[0].Why != tc.wantWhy {
				t.Fatalf("article Why = %q, attendu %q", group.Articles[0].Why, tc.wantWhy)
			}
			if group.Articles[1].Why != "Raison existante." {
				t.Fatalf("article Why existant écrasé : %q", group.Articles[1].Why)
			}
			if group.Thoughts[0].TargetPost.Why != tc.wantWhy {
				t.Fatalf("thought Why = %q, attendu %q", group.Thoughts[0].TargetPost.Why, tc.wantWhy)
			}
			if group.Thoughts[1].TargetPost.Why != "Déjà renseigné." {
				t.Fatalf("thought Why existant écrasé : %q", group.Thoughts[1].TargetPost.Why)
			}
		})
	}
}

func TestWhyForPersonalized(t *testing.T) {
	cases := []struct {
		name       string
		hasUserVec bool
		cf         float64
		sim        float64
		vel        float64
		want       string
	}{
		{"co-lecture réseau", true, 0.25, 0.8, 0.7, "Populaire dans votre réseau."},
		{"similarité vecteur", true, 0.0, 0.65, 0.2, "Recommandé selon vos lectures."},
		{"vélocité", false, 0.0, 0.8, 0.6, "Populaire en ce moment."},
		{"repli générique", false, 0.0, 0.2, 0.1, "Sélectionné pour vous."},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := whyForPersonalized(tc.hasUserVec, tc.cf, tc.sim, tc.vel)
			if got != tc.want {
				t.Fatalf("whyForPersonalized = %q, attendu %q", got, tc.want)
			}
		})
	}
}
