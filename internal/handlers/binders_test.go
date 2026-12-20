package handlers_test

import (
	"database/sql"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"
)

type binderResp struct {
	ID          int64   `json:"id"`
	Name        string  `json:"name"`
	SavedQuery  *string `json:"savedQuery"`
	SortField   string  `json:"sortField"`
	SortDir     string  `json:"sortDir"`
	PinPosition *int    `json:"pinPosition"`
	PieceCount  int     `json:"pieceCount"`
	Added       []int64 `json:"added"`
	Hidden      []int64 `json:"hidden"`
	Covers      []struct {
		ID int64 `json:"id"`
	} `json:"covers"`
}

func createBinder(t *testing.T, h http.Handler, body map[string]any) binderResp {
	t.Helper()
	rec := doJSON(t, h, http.MethodPost, "/api/binders", body)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create binder: status %d, body %s", rec.Code, rec.Body.String())
	}
	var b binderResp
	decodeData(t, rec, &b)
	return b
}

func binderPieceIDs(t *testing.T, h http.Handler, binderID int64, extra string) []int64 {
	t.Helper()
	rec := doJSON(t, h, http.MethodGet, fmt.Sprintf("/api/pieces?binderId=%d%s", binderID, extra), nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("list binder pieces: status %d, body %s", rec.Code, rec.Body.String())
	}
	var ps []pieceResponse
	decodeData(t, rec, &ps)
	ids := make([]int64, 0, len(ps))
	for _, p := range ps {
		ids = append(ids, p.ID)
	}
	slices.Sort(ids)
	return ids
}

func sortedIDs(ids ...int64) []int64 {
	out := append([]int64{}, ids...)
	slices.Sort(out)
	return out
}

func setBinderPiece(t *testing.T, h http.Handler, binderID, pieceID int64, state string) binderResp {
	t.Helper()
	rec := doJSON(t, h, http.MethodPut, fmt.Sprintf("/api/binders/%d/pieces/%d", binderID, pieceID), map[string]any{"state": state})
	if rec.Code != http.StatusOK {
		t.Fatalf("set binder piece: status %d, body %s", rec.Code, rec.Body.String())
	}
	var b binderResp
	decodeData(t, rec, &b)
	return b
}

// A smart binder holds what its saved search finds, exactly as the Library's
// own search would, plus pieces added individually, less hidden ones; the
// piece list, its count and the binder's own count agree.
func TestBinder_SmartSearchAddedAndHidden(t *testing.T) {
	h := newTestServer(t)
	a := createTestPiece(t, h, map[string]any{"title": "Fake Book Blues"})
	b := createTestPiece(t, h, map[string]any{"title": "Nocturne"})
	c := createTestPiece(t, h, map[string]any{"title": "Fake Book Stomp"})

	q := "query=fake+book"
	binder := createBinder(t, h, map[string]any{"name": "Fake Book Tunes", "savedQuery": q})
	if binder.PieceCount != 2 {
		t.Fatalf("pieceCount = %d, want 2", binder.PieceCount)
	}
	if got, want := binderPieceIDs(t, h, binder.ID, ""), sortedIDs(a.ID, c.ID); !slices.Equal(got, want) {
		t.Fatalf("binder pieces = %v, want %v", got, want)
	}

	setBinderPiece(t, h, binder.ID, b.ID, "added")
	after := setBinderPiece(t, h, binder.ID, a.ID, "hidden")
	if after.PieceCount != 2 || !slices.Equal(after.Added, []int64{b.ID}) || !slices.Equal(after.Hidden, []int64{a.ID}) {
		t.Fatalf("after add/hide: %+v", after)
	}
	if got, want := binderPieceIDs(t, h, binder.ID, ""), sortedIDs(b.ID, c.ID); !slices.Equal(got, want) {
		t.Fatalf("binder pieces = %v, want %v", got, want)
	}

	rec := doJSON(t, h, http.MethodGet, fmt.Sprintf("/api/pieces/count?binderId=%d", binder.ID), nil)
	var count struct {
		Total int `json:"total"`
	}
	decodeData(t, rec, &count)
	if count.Total != 2 {
		t.Errorf("count = %d, want 2", count.Total)
	}

	// Narrowing on the binder's page stays within it.
	if got := binderPieceIDs(t, h, binder.ID, "&query=stomp"); !slices.Equal(got, []int64{c.ID}) {
		t.Errorf("narrowed = %v, want [%d]", got, c.ID)
	}

	// Add to Binder's standings.
	want := map[int64]struct {
		standing string
		matches  bool
	}{a.ID: {"hidden", true}, b.ID: {"added", false}, c.ID: {"matched", true}}
	for pid, w := range want {
		rec := doJSON(t, h, http.MethodGet, fmt.Sprintf("/api/binders/standings?pieceId=%d", pid), nil)
		var st []struct {
			BinderID int64  `json:"binderId"`
			Standing string `json:"standing"`
			Matches  bool   `json:"matches"`
		}
		decodeData(t, rec, &st)
		if len(st) != 1 || st[0].Standing != w.standing || st[0].Matches != w.matches {
			t.Errorf("piece %d standings = %+v, want %+v", pid, st, w)
		}
	}
}

// A manual binder holds only its added pieces; a smart binder with nothing
// in its search yet holds nothing, not the whole library.
func TestBinder_ManualAndEmptySearch(t *testing.T) {
	h := newTestServer(t)
	a := createTestPiece(t, h, map[string]any{"title": "Alpha"})
	createTestPiece(t, h, map[string]any{"title": "Beta"})

	manual := createBinder(t, h, map[string]any{"name": "Manual", "added": []int64{a.ID}})
	if manual.SavedQuery != nil || manual.PieceCount != 1 {
		t.Fatalf("manual = %+v", manual)
	}
	empty := createBinder(t, h, map[string]any{"name": "Empty smart", "savedQuery": ""})
	if empty.SavedQuery == nil || empty.PieceCount != 0 {
		t.Fatalf("empty smart = %+v, want a saved search holding nothing", empty)
	}
	if got := binderPieceIDs(t, h, empty.ID, ""); len(got) != 0 {
		t.Errorf("empty smart binder lists %v", got)
	}
}

// A saved search keeps only the Library's own search and filter params,
// and one the Library would refuse is refused.
func TestBinder_SavedQueryNormalizedAndValidated(t *testing.T) {
	h := newTestServer(t)
	b := createBinder(t, h, map[string]any{"name": "X", "savedQuery": "query=a&sort=title&limit=5&favorite=true"})
	v, _ := url.ParseQuery(*b.SavedQuery)
	if v.Get("sort") != "" || v.Get("limit") != "" || v.Get("query") != "a" || v.Get("favorite") != "true" {
		t.Errorf("savedQuery = %q", *b.SavedQuery)
	}
	rec := doJSON(t, h, http.MethodPost, "/api/binders", map[string]any{"name": "Bad", "savedQuery": "keyId=abc"})
	if rec.Code != http.StatusBadRequest {
		t.Errorf("bad saved search: status %d, want 400", rec.Code)
	}
	rec = doJSON(t, h, http.MethodPost, "/api/binders", map[string]any{"name": "  "})
	if rec.Code != http.StatusBadRequest {
		t.Errorf("blank name: status %d, want 400", rec.Code)
	}
}

// Pins: at most five, in the order given; the rest unpinned.
func TestBinder_Pins(t *testing.T) {
	h := newTestServer(t)
	var ids []int64
	for i := 0; i < 6; i++ {
		ids = append(ids, createBinder(t, h, map[string]any{"name": fmt.Sprintf("B%d", i)}).ID)
	}
	rec := doJSON(t, h, http.MethodPut, "/api/binders/pins", map[string]any{"binderIds": ids})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("six pins: status %d, want 400", rec.Code)
	}
	rec = doJSON(t, h, http.MethodPut, "/api/binders/pins", map[string]any{"binderIds": []int64{ids[2], ids[0]}})
	if rec.Code != http.StatusOK {
		t.Fatalf("pins: status %d, body %s", rec.Code, rec.Body.String())
	}
	rec = doJSON(t, h, http.MethodGet, "/api/binders", nil)
	var all []binderResp
	decodeData(t, rec, &all)
	for _, b := range all {
		var want *int
		switch b.ID {
		case ids[2]:
			want = new(int)
		case ids[0]:
			one := 1
			want = &one
		}
		if (want == nil) != (b.PinPosition == nil) || (want != nil && *want != *b.PinPosition) {
			t.Errorf("binder %d pinPosition = %v, want %v", b.ID, b.PinPosition, want)
		}
	}
}

// The binder keeps the sort last used on its page; an unknown one is refused.
func TestBinder_Sort(t *testing.T) {
	h := newTestServer(t)
	b := createBinder(t, h, map[string]any{"name": "S", "sortField": "title", "sortDir": "asc"})
	if b.SortField != "title" || b.SortDir != "asc" {
		t.Fatalf("created sort = %s %s", b.SortField, b.SortDir)
	}
	rec := doJSON(t, h, http.MethodPut, fmt.Sprintf("/api/binders/%d/sort", b.ID), map[string]any{"sortField": "composer", "sortDir": "desc"})
	if rec.Code != http.StatusOK {
		t.Fatalf("set sort: status %d", rec.Code)
	}
	rec = doJSON(t, h, http.MethodPut, fmt.Sprintf("/api/binders/%d/sort", b.ID), map[string]any{"sortField": "nope", "sortDir": "desc"})
	if rec.Code != http.StatusBadRequest {
		t.Errorf("bad sort: status %d, want 400", rec.Code)
	}
}

// A saved search names a practice status by name (as the Library's filter
// does), so renaming the status carries over and the binder keeps its pieces.
func TestBinder_PracticeStatusRenameFollows(t *testing.T) {
	h := newTestServer(t)
	p := createTestPiece(t, h, map[string]any{"title": "Etude", "practiceStatus": "Learning"})
	b := createBinder(t, h, map[string]any{"name": "Learning", "savedQuery": "practiceStatus=Learning"})
	if b.PieceCount != 1 {
		t.Fatalf("pieceCount = %d, want 1", b.PieceCount)
	}
	rec := doJSON(t, h, http.MethodGet, "/api/practice-statuses", nil)
	var statuses []struct {
		ID   int64  `json:"id"`
		Name string `json:"name"`
	}
	decodeData(t, rec, &statuses)
	var learningID int64
	for _, s := range statuses {
		if s.Name == "Learning" {
			learningID = s.ID
		}
	}
	rec = doJSON(t, h, http.MethodPatch, fmt.Sprintf("/api/practice-statuses/%d", learningID), map[string]any{"name": "Working on"})
	if rec.Code != http.StatusOK {
		t.Fatalf("rename status: %d %s", rec.Code, rec.Body.String())
	}
	rec = doJSON(t, h, http.MethodGet, fmt.Sprintf("/api/binders/%d", b.ID), nil)
	var after binderResp
	decodeData(t, rec, &after)
	if after.SavedQuery == nil || !strings.Contains(*after.SavedQuery, "Working+on") || after.PieceCount != 1 {
		t.Errorf("after rename: savedQuery %v, pieceCount %d (piece %d)", after.SavedQuery, after.PieceCount, p.ID)
	}
}

// The Filter Drawer's counts on a binder's page count only its pieces.
func TestBinder_FacetsNarrowToBinder(t *testing.T) {
	h := newTestServer(t)
	in := createTestPiece(t, h, map[string]any{"title": "Inside", "favorite": true})
	createTestPiece(t, h, map[string]any{"title": "Outside", "favorite": true})
	b := createBinder(t, h, map[string]any{"name": "One", "added": []int64{in.ID}})
	rec := doJSON(t, h, http.MethodGet, fmt.Sprintf("/api/pieces/facets?binderId=%d", b.ID), nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("facets: %d %s", rec.Code, rec.Body.String())
	}
	var f struct {
		Favorite int `json:"favorite"`
	}
	decodeData(t, rec, &f)
	if f.Favorite != 1 {
		t.Errorf("favorite count = %d, want 1 (only the binder's piece)", f.Favorite)
	}
	// A binder that isn't yours (or doesn't exist) is a 404.
	rec = doJSON(t, h, http.MethodGet, "/api/pieces?binderId=99999", nil)
	if rec.Code != http.StatusNotFound {
		t.Errorf("unknown binder: status %d, want 404", rec.Code)
	}
}

// Binders follow setlists' permissions: making one or adding a piece to one
// needs create; taking pieces out, hiding, renaming and deleting don't, so
// binders made before create was taken away stay usable.
func TestBinder_CreatePermission(t *testing.T) {
	h, conn := newTestServerWithDB(t)
	a := createTestPiece(t, h, map[string]any{"title": "Alpha"})
	b := createTestPiece(t, h, map[string]any{"title": "Beta"})
	binder := createBinder(t, h, map[string]any{"name": "Kept", "added": []int64{a.ID}})

	// Straight to the table: `admin` implies every permission.
	if _, err := conn.Exec(`DELETE FROM user_permissions WHERE user_id = 1 AND permission IN ('admin', 'create')`); err != nil {
		t.Fatal(err)
	}

	if rec := doJSON(t, h, http.MethodPost, "/api/binders", map[string]any{"name": "New"}); rec.Code != http.StatusForbidden {
		t.Errorf("create without create: status %d, want 403", rec.Code)
	}
	url := fmt.Sprintf("/api/binders/%d/pieces/%d", binder.ID, b.ID)
	if rec := doJSON(t, h, http.MethodPut, url, map[string]any{"state": "added"}); rec.Code != http.StatusForbidden {
		t.Errorf("add piece without create: status %d, want 403", rec.Code)
	}
	patch := fmt.Sprintf("/api/binders/%d", binder.ID)
	if rec := doJSON(t, h, http.MethodPatch, patch, map[string]any{"name": "Kept", "added": []int64{a.ID, b.ID}}); rec.Code != http.StatusForbidden {
		t.Errorf("save adding a piece without create: status %d, want 403", rec.Code)
	}
	// Still allowed: renaming and taking the piece out, and deleting.
	if rec := doJSON(t, h, http.MethodPatch, patch, map[string]any{"name": "Renamed", "added": []int64{}}); rec.Code != http.StatusOK {
		t.Errorf("rename and remove without create: status %d, body %s", rec.Code, rec.Body.String())
	}
	if rec := doJSON(t, h, http.MethodDelete, patch, nil); rec.Code != http.StatusOK {
		t.Errorf("delete without create: status %d", rec.Code)
	}
}

// The preview counts what a binder would hold before it's saved.
func TestBinder_Preview(t *testing.T) {
	h := newTestServer(t)
	a := createTestPiece(t, h, map[string]any{"title": "Fake Book One"})
	b := createTestPiece(t, h, map[string]any{"title": "Other"})
	createTestPiece(t, h, map[string]any{"title": "Fake Book Two"})
	rec := doJSON(t, h, http.MethodPost, "/api/binders/preview", map[string]any{
		"savedQuery": "query=fake+book", "added": []int64{b.ID}, "hidden": []int64{a.ID},
	})
	var p struct {
		PieceCount int     `json:"pieceCount"`
		Matched    []int64 `json:"matched"`
	}
	decodeData(t, rec, &p)
	if p.PieceCount != 2 || len(p.Matched) != 2 {
		t.Errorf("preview = %+v, want 2 held (one match, one added, one hidden) and 2 matched", p)
	}
}

func TestBinder_RandomCovers(t *testing.T) {
	h := newTestServer(t)
	var ids []int64
	for i := 0; i < 12; i++ {
		ids = append(ids, createTestPiece(t, h, map[string]any{"title": "Piece " + strconv.Itoa(i)}).ID)
	}
	doJSON(t, h, http.MethodPost, "/api/binders", map[string]any{
		"name": "All", "savedQuery": nil, "added": ids, "hidden": []int64{},
	})
	covers := func(path string) []int64 {
		var list []struct {
			Covers []struct {
				ID int64 `json:"id"`
			} `json:"covers"`
		}
		decodeData(t, doJSON(t, h, http.MethodGet, path, nil), &list)
		var out []int64
		for _, c := range list[0].Covers {
			out = append(out, c.ID)
		}
		return out
	}
	first := covers("/api/binders?coverSeed=7")
	if len(first) != 3 || !slices.Equal(first, covers("/api/binders?coverSeed=7")) {
		t.Fatalf("seed 7 covers = %v, want the same three each time", first)
	}
	seen := map[int64]bool{}
	for seed := 1; seed <= 20; seed++ {
		for _, id := range covers("/api/binders?coverSeed=" + strconv.Itoa(seed)) {
			seen[id] = true
		}
	}
	if len(seen) <= 3 {
		t.Errorf("20 seeds drew covers from only %d pieces, want them spread across the binder", len(seen))
	}
	if rec := doJSON(t, h, http.MethodGet, "/api/binders?coverSeed=x", nil); rec.Code != http.StatusBadRequest {
		t.Errorf("coverSeed=x: status %d, want 400", rec.Code)
	}
}

// makeBookWithPieces is a file-less book with n pieces pointed at it.
func makeBookWithPieces(t *testing.T, h http.Handler, conn *sql.DB, title string, n int) (int64, []int64) {
	t.Helper()
	var book struct {
		ID int64 `json:"id"`
	}
	decodeData(t, doJSON(t, h, http.MethodPost, "/api/books/manual", map[string]any{
		"bookTitle": title, "composers": []string{"Someone"},
	}), &book)
	var ids []int64
	for i := 0; i < n; i++ {
		id := createTestPiece(t, h, map[string]any{"title": fmt.Sprintf("%s %d", title, i+1)}).ID
		if _, err := conn.Exec(`UPDATE pieces SET source_book_id = ? WHERE id = ?`, book.ID, id); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	return book.ID, ids
}

type pieceStanding struct {
	BinderID int64  `json:"binderId"`
	Standing string `json:"standing"`
	Matches  bool   `json:"matches"`
	ViaBook  bool   `json:"viaBook"`
}

type bookStanding struct {
	BinderID int64 `json:"binderId"`
	Added    bool  `json:"added"`
	PiecesIn int   `json:"piecesIn"`
}

type binderWithBooks struct {
	ID         int64   `json:"id"`
	PieceCount int     `json:"pieceCount"`
	Added      []int64 `json:"added"`
	Hidden     []int64 `json:"hidden"`
	Books      []int64 `json:"books"`
	BookList   []struct {
		ID         int64  `json:"id"`
		Title      string `json:"title"`
		PieceCount int    `json:"pieceCount"`
	} `json:"bookList"`
}

// A book added whole: every piece in it now and later, on top of a smart
// binder's matches; its pieces stand "viaBook"; removing one hides it; taking
// the book out clears that hidden row, but a piece also added stays.
func TestBinder_Books(t *testing.T) {
	h, conn := newTestServerWithDB(t)
	bookID, bookPieces := makeBookWithPieces(t, h, conn, "Fake Book", 3)
	match := createTestPiece(t, h, map[string]any{"title": "Lead Sheet Tune"}).ID
	createTestPiece(t, h, map[string]any{"title": "Unrelated"})

	var b binderWithBooks
	decodeData(t, doJSON(t, h, http.MethodPost, "/api/binders", map[string]any{
		"name": "Smart", "savedQuery": "query=lead+sheet", "added": []int64{bookPieces[0]}, "hidden": []int64{},
		"books": []int64{bookID},
	}), &b)
	if b.PieceCount != 4 || len(b.Books) != 1 || len(b.BookList) != 1 || b.BookList[0].PieceCount != 3 {
		t.Fatalf("created = %+v, want 4 pieces (1 match + the book's 3) and the book listed", b)
	}
	// A piece put into the book later joins.
	_, later := makeBookWithPieces(t, h, conn, "Other", 1)
	if _, err := conn.Exec(`UPDATE pieces SET source_book_id = ? WHERE id = ?`, bookID, later[0]); err != nil {
		t.Fatal(err)
	}
	get := func() binderWithBooks {
		var got binderWithBooks
		decodeData(t, doJSON(t, h, http.MethodGet, fmt.Sprintf("/api/binders/%d", b.ID), nil), &got)
		return got
	}
	if got := get(); got.PieceCount != 5 {
		t.Errorf("after a piece joins the book: %d pieces, want 5", got.PieceCount)
	}
	// binderId narrows the Library to it, book pieces included.
	var list []pieceResponse
	decodeData(t, doJSON(t, h, http.MethodGet, fmt.Sprintf("/api/pieces?binderId=%d", b.ID), nil), &list)
	if len(list) != 5 {
		t.Errorf("binderId list = %d pieces, want 5", len(list))
	}

	standing := func(pieceID int64) pieceStanding {
		var st []pieceStanding
		decodeData(t, doJSON(t, h, http.MethodGet, fmt.Sprintf("/api/binders/standings?pieceId=%d", pieceID), nil), &st)
		return st[0]
	}
	if st := standing(bookPieces[1]); st.Standing != "viaBook" || !st.ViaBook {
		t.Errorf("a book's piece stands %+v, want viaBook", st)
	}
	if st := standing(bookPieces[0]); st.Standing != "added" || !st.ViaBook {
		t.Errorf("an added piece also in the book stands %+v, want added (viaBook true)", st)
	}

	// Removing a book's piece hides it.
	setPiece := func(id int64, state string) {
		if rec := doJSON(t, h, http.MethodPut, fmt.Sprintf("/api/binders/%d/pieces/%d", b.ID, id), map[string]any{"state": state}); rec.Code != http.StatusOK {
			t.Fatalf("set %d %s: %d %s", id, state, rec.Code, rec.Body.String())
		}
	}
	setPiece(bookPieces[1], "hidden")
	if st := standing(bookPieces[1]); st.Standing != "hidden" {
		t.Errorf("hidden book piece stands %q, want hidden", st.Standing)
	}
	if got := get(); got.PieceCount != 4 {
		t.Errorf("after hiding one: %d pieces, want 4", got.PieceCount)
	}

	// The book's standings: added here; a manual binder holding one of its
	// pieces counts it.
	var manual binderWithBooks
	decodeData(t, doJSON(t, h, http.MethodPost, "/api/binders", map[string]any{
		"name": "Manual", "savedQuery": nil, "added": []int64{bookPieces[2]}, "hidden": []int64{},
	}), &manual)
	var bs []bookStanding
	decodeData(t, doJSON(t, h, http.MethodGet, fmt.Sprintf("/api/binders/book-standings?bookId=%d", bookID), nil), &bs)
	for _, x := range bs {
		if x.BinderID == b.ID && !x.Added {
			t.Errorf("smart binder: %+v, want added", x)
		}
		if x.BinderID == manual.ID && (x.Added || x.PiecesIn != 1) {
			t.Errorf("manual binder: %+v, want not added, 1 piece in", x)
		}
	}

	// Taking the book out: its pieces leave, the added one stays, the hidden
	// row is cleared.
	if rec := doJSON(t, h, http.MethodPut, fmt.Sprintf("/api/binders/%d/books/%d", b.ID, bookID), map[string]any{"added": false}); rec.Code != http.StatusOK {
		t.Fatalf("take book out: %d %s", rec.Code, rec.Body.String())
	}
	got := get()
	if got.PieceCount != 2 || len(got.Hidden) != 0 || len(got.Books) != 0 {
		t.Errorf("after taking the book out: %+v, want 2 pieces (the match and the added one), nothing hidden", got)
	}
	if !slices.Contains(got.Added, bookPieces[0]) || slices.Contains(got.Added, match) {
		t.Errorf("added = %v, want the added piece kept", got.Added)
	}
	// And back, through the same endpoint.
	if rec := doJSON(t, h, http.MethodPut, fmt.Sprintf("/api/binders/%d/books/%d", b.ID, bookID), map[string]any{"added": true}); rec.Code != http.StatusOK {
		t.Fatalf("add book: %d %s", rec.Code, rec.Body.String())
	}
	if got := get(); got.PieceCount != 5 {
		t.Errorf("book added back: %d pieces, want 5", got.PieceCount)
	}

	// A save that leaves books out keeps them; an unknown book is refused.
	rec := doJSON(t, h, http.MethodPatch, fmt.Sprintf("/api/binders/%d", b.ID), map[string]any{
		"name": "Smart", "savedQuery": "query=lead+sheet", "added": []int64{bookPieces[0]}, "hidden": []int64{},
	})
	var kept binderWithBooks
	decodeData(t, rec, &kept)
	if len(kept.Books) != 1 {
		t.Errorf("save without books: books %v, want kept", kept.Books)
	}
	if rec := doJSON(t, h, http.MethodPatch, fmt.Sprintf("/api/binders/%d", b.ID), map[string]any{
		"name": "Smart", "savedQuery": nil, "added": []int64{}, "hidden": []int64{}, "books": []int64{9999},
	}); rec.Code != http.StatusBadRequest {
		t.Errorf("unknown book: status %d, want 400", rec.Code)
	}

	// The preview counts books too.
	var p struct {
		PieceCount int     `json:"pieceCount"`
		ViaBook    []int64 `json:"viaBook"`
	}
	decodeData(t, doJSON(t, h, http.MethodPost, "/api/binders/preview", map[string]any{
		"savedQuery": nil, "added": []int64{}, "hidden": []int64{bookPieces[1]}, "books": []int64{bookID},
	}), &p)
	if p.PieceCount != 3 || len(p.ViaBook) != 4 {
		t.Errorf("preview = %+v, want 3 held (4 in the book, 1 hidden)", p)
	}

	// Deleting the book takes it out of the binder.
	if rec := doJSON(t, h, http.MethodDelete, fmt.Sprintf("/api/books/%d", bookID), nil); rec.Code != http.StatusOK {
		t.Fatalf("delete book: %d %s", rec.Code, rec.Body.String())
	}
	if got := get(); len(got.Books) != 0 {
		t.Errorf("deleted book still listed: %v", got.Books)
	}
}

// Adding a book needs create, as adding a piece does; taking one out doesn't.
func TestBinder_BookNeedsCreate(t *testing.T) {
	h, conn := newTestServerWithDB(t)
	bookID, _ := makeBookWithPieces(t, h, conn, "Book", 1)
	var b binderWithBooks
	decodeData(t, doJSON(t, h, http.MethodPost, "/api/binders", map[string]any{
		"name": "B", "savedQuery": nil, "added": []int64{}, "hidden": []int64{}, "books": []int64{bookID},
	}), &b)
	if _, err := conn.Exec(`DELETE FROM user_permissions WHERE user_id = 1 AND permission IN ('admin', 'create')`); err != nil {
		t.Fatal(err)
	}
	url := fmt.Sprintf("/api/binders/%d/books/%d", b.ID, bookID)
	if rec := doJSON(t, h, http.MethodPut, url, map[string]any{"added": false}); rec.Code != http.StatusOK {
		t.Errorf("take out without create: %d, want 200", rec.Code)
	}
	if rec := doJSON(t, h, http.MethodPut, url, map[string]any{"added": true}); rec.Code != http.StatusForbidden {
		t.Errorf("add without create: %d, want 403", rec.Code)
	}
	if rec := doJSON(t, h, http.MethodPatch, fmt.Sprintf("/api/binders/%d", b.ID), map[string]any{
		"name": "B", "savedQuery": nil, "added": []int64{}, "hidden": []int64{}, "books": []int64{bookID},
	}); rec.Code != http.StatusForbidden {
		t.Errorf("save adding a book without create: %d, want 403", rec.Code)
	}
}
