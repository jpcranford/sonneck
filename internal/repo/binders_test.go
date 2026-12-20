package repo_test

import (
	"context"
	"net/url"
	"strconv"
	"testing"

	"github.com/jpcranford/sonneck/internal/repo"
)

// Merging your tag into another rewrites every saved search naming it;
// deleting it drops it (and an empty param with it). Another user's binders
// are left alone.
func TestDeleteUserTag_RewritesBinderSavedSearches(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	res, err := db.ExecContext(ctx, `INSERT INTO users (display_name) VALUES ('Second User')`)
	if err != nil {
		t.Fatal(err)
	}
	other, _ := res.LastInsertId()

	a, err := repo.FindOrCreateUserTag(ctx, db, 1, "Recital")
	if err != nil {
		t.Fatal(err)
	}
	b, err := repo.FindOrCreateUserTag(ctx, db, 1, "Concert")
	if err != nil {
		t.Fatal(err)
	}
	c, err := repo.FindOrCreateUserTag(ctx, db, 1, "Wedding")
	if err != nil {
		t.Fatal(err)
	}
	str := func(s string) *string { return &s }
	merged, _ := repo.CreateBinder(ctx, db, 1, "Merged", str(url.Values{"userTagId": {itoa(a) + "," + itoa(c)}, "query": {"x"}}.Encode()), "dateAdded", "desc")
	dropped, _ := repo.CreateBinder(ctx, db, 1, "Dropped", str(url.Values{"excludeUserTagId": {itoa(c)}}.Encode()), "dateAdded", "desc")
	foreign, _ := repo.CreateBinder(ctx, db, other, "Theirs", str(url.Values{"userTagId": {itoa(a)}}.Encode()), "dateAdded", "desc")

	if err := repo.DeleteUserTag(ctx, db, a, &b); err != nil {
		t.Fatal(err)
	}
	if err := repo.DeleteUserTag(ctx, db, c, nil); err != nil {
		t.Fatal(err)
	}

	get := func(owner, id int64) url.Values {
		bd, err := repo.GetBinder(ctx, db, owner, id)
		if err != nil {
			t.Fatal(err)
		}
		v, _ := url.ParseQuery(*bd.SavedQuery)
		return v
	}
	if v := get(1, merged); v.Get("userTagId") != itoa(b) || v.Get("query") != "x" {
		t.Errorf("merged = %v, want userTagId=%d and the query kept", v, b)
	}
	if v := get(1, dropped); v.Has("excludeUserTagId") {
		t.Errorf("dropped = %v, want excludeUserTagId gone", v)
	}
	if v := get(other, foreign); v.Get("userTagId") != itoa(a) {
		t.Errorf("another user's binder changed: %v", v)
	}
}

func itoa(n int64) string { return strconv.FormatInt(n, 10) }
