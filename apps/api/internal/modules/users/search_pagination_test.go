package users

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/qoefi/api/internal/testutil"
)

type searchUserResult struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Username    string `json:"username"`
	IsCertified bool   `json:"isCertified"`
}

func TestHTTP_SearchPaginationAndVerified(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	if _, err := testutil.SeedPosts(ctx, poolTest); err != nil {
		t.Fatalf("seed: %v", err)
	}
	// Cinq comptes « PagUser » : B et D certifiés.
	for i := 1; i <= 5; i++ {
		id := fmt.Sprintf("00000000-0000-0000-0000-0000000005%02d", i)
		certified := i == 2 || i == 4
		if _, err := poolTest.Exec(ctx, `
			INSERT INTO "User" (id, email, username, name, role, "isCertified", "createdAt", "updatedAt")
			VALUES ($1, $2, $3, $4, 'user', $5, now(), now())`,
			id, fmt.Sprintf("paguser%d@test.dev", i), fmt.Sprintf("paguser_%c", 'a'+i-1),
			fmt.Sprintf("PagUser %c", 'A'+i-1), certified); err != nil {
			t.Fatalf("insert user %d: %v", i, err)
		}
	}
	r := newRouter()

	search := func(query string) []searchUserResult {
		t.Helper()
		w := do(r, http.MethodGet, "/v1/users/search?"+query, "", "")
		if w.Code != http.StatusOK {
			t.Fatalf("%s = %d (%s)", query, w.Code, w.Body.String())
		}
		var out []searchUserResult
		if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
			t.Fatalf("json %s: %v", query, err)
		}
		return out
	}

	page1 := search("q=PagUser&limit=2&offset=0")
	page2 := search("q=PagUser&limit=2&offset=2")
	page3 := search("q=PagUser&limit=2&offset=4")
	if len(page1) != 2 || page1[0].Name != "PagUser A" || page1[1].Name != "PagUser B" {
		t.Fatalf("page1 = %+v", page1)
	}
	if len(page2) != 2 || page2[0].Name != "PagUser C" || page2[1].Name != "PagUser D" {
		t.Fatalf("page2 = %+v", page2)
	}
	if len(page3) != 1 || page3[0].Name != "PagUser E" {
		t.Fatalf("page3 = %+v", page3)
	}

	verified := search("q=PagUser&limit=10&verified=true")
	if len(verified) != 2 || verified[0].Name != "PagUser B" || verified[1].Name != "PagUser D" {
		t.Fatalf("certifiés = %+v", verified)
	}
	for _, u := range verified {
		if !u.IsCertified {
			t.Fatalf("compte non certifié renvoyé par verified=true: %+v", u)
		}
	}
	verifiedPage2 := search("q=PagUser&limit=1&offset=1&verified=true")
	if len(verifiedPage2) != 1 || verifiedPage2[0].Name != "PagUser D" {
		t.Fatalf("certifiés page2 = %+v", verifiedPage2)
	}

	// Défaut historique : 8 résultats max sans limit.
	if got := search("q=PagUser"); len(got) != 5 {
		t.Fatalf("défaut = %d résultats, attendu 5", len(got))
	}

	for _, bad := range []string{
		"q=PagUser&limit=0",
		"q=PagUser&limit=abc",
		"q=PagUser&limit=999999", // plafonné, pas refusé
		"q=PagUser&offset=-1",
		"q=PagUser&verified=peut-être",
	} {
		w := do(r, http.MethodGet, "/v1/users/search?"+bad, "", "")
		if bad == "q=PagUser&limit=999999" {
			if w.Code != http.StatusOK {
				t.Fatalf("%s = %d, attendu 200 (limite plafonnée)", bad, w.Code)
			}
			continue
		}
		if w.Code != http.StatusBadRequest {
			t.Fatalf("%s = %d (%s), attendu 400", bad, w.Code, w.Body.String())
		}
	}
}
