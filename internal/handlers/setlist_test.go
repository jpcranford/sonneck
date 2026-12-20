package handlers_test

import (
	"bytes"
	"context"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/jpcranford/sonneck/internal/pdf"
)

// uploadTestPiece uploads a minimal real piece via the actual HTTP upload
// endpoint (not a direct repo call) and returns its id, for setlist-entry
// tests that need a real piece to reference.
func uploadTestPiece(t *testing.T, h http.Handler) int64 {
	t.Helper()
	dir := t.TempDir()
	path := dir + "/piece.pdf"
	writeFixturePDF(t, path, 2)
	rec := recordRequest(h, multipartUpload(t, "/api/pieces", "piece.pdf", readAll(t, path)))
	if rec.Code != http.StatusCreated {
		t.Fatalf("uploading test piece: status %d, body %s", rec.Code, rec.Body.String())
	}
	var piece struct {
		ID int64 `json:"id"`
	}
	decodeData(t, rec, &piece)
	return piece.ID
}

// TestListSetlists_EmptyReturnsEmptyArrayNotNull is the same regression
// class TestListUserTags_EmptyTableReturnsEmptyArrayNotNull already covers
// for tags/instruments — a brand new account has no setlists yet.
func TestListSetlists_EmptyReturnsEmptyArrayNotNull(t *testing.T) {
	h := newTestServer(t)
	rec := doJSON(t, h, http.MethodGet, "/api/setlists", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d, body %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), `"data":null`) {
		t.Errorf("body = %s, want an empty array, not null", rec.Body.String())
	}
}

// TestCreateSetlist_RejectsBlankName covers ValidateSetlistName's own
// "an empty name is a confusing empty state" rule end to end via HTTP.
func TestCreateSetlist_RejectsBlankName(t *testing.T) {
	h := newTestServer(t)
	rec := doJSON(t, h, http.MethodPost, "/api/setlists", map[string]any{"name": "   "})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status %d, body %s, want 400", rec.Code, rec.Body.String())
	}
}

// TestSetlistFullLifecycle_CreateAddEntriesReorderUpdateDelete is one
// broad round trip through every real endpoint, mirroring how the mockup
// itself actually drives a setlist end to end: create it, add a piece and
// a custom entry, reorder them, edit the custom entry, remove one, then
// archive and delete the setlist.
func TestSetlistFullLifecycle_CreateAddEntriesReorderUpdateDelete(t *testing.T) {
	h := newTestServer(t)
	pieceID := uploadTestPiece(t, h)

	// Create.
	rec := doJSON(t, h, http.MethodPost, "/api/setlists", map[string]any{
		"name": "Sunday Morning Service", "gigDate": "2026-12-25",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create: status %d, body %s", rec.Code, rec.Body.String())
	}
	var setlist struct {
		ID      int64 `json:"id"`
		Entries []struct {
			ID int64 `json:"id"`
		} `json:"entries"`
	}
	decodeData(t, rec, &setlist)
	setlistID := setlist.ID

	// Add a piece entry.
	rec = doJSON(t, h, http.MethodPost, setlistURL(setlistID, "/entries"), map[string]any{"pieceId": pieceID})
	if rec.Code != http.StatusCreated {
		t.Fatalf("add piece entry: status %d, body %s", rec.Code, rec.Body.String())
	}
	decodeData(t, rec, &setlist)
	if len(setlist.Entries) != 1 {
		t.Fatalf("entries after adding a piece = %d, want 1", len(setlist.Entries))
	}
	pieceEntryID := setlist.Entries[0].ID

	// Add a custom entry.
	rec = doJSON(t, h, http.MethodPost, setlistURL(setlistID, "/entries"), map[string]any{
		"customName": "Welcome & Announcements",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("add custom entry: status %d, body %s", rec.Code, rec.Body.String())
	}
	decodeData(t, rec, &setlist)
	if len(setlist.Entries) != 2 {
		t.Fatalf("entries after adding a custom entry = %d, want 2", len(setlist.Entries))
	}
	customEntryID := setlist.Entries[1].ID

	// Reorder: swap the two entries.
	rec = doJSON(t, h, http.MethodPut, setlistURL(setlistID, "/entries/order"), map[string]any{
		"entryIds": []int64{customEntryID, pieceEntryID},
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("reorder: status %d, body %s", rec.Code, rec.Body.String())
	}
	decodeData(t, rec, &setlist)
	if setlist.Entries[0].ID != customEntryID || setlist.Entries[1].ID != pieceEntryID {
		t.Fatalf("order after reorder = %+v, want [custom, piece]", setlist.Entries)
	}

	// A reorder that omits an entry must be rejected, not silently applied.
	rec = doJSON(t, h, http.MethodPut, setlistURL(setlistID, "/entries/order"), map[string]any{
		"entryIds": []int64{customEntryID},
	})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("incomplete reorder: status %d, want 400", rec.Code)
	}

	// Edit the custom entry.
	rec = doJSON(t, h, http.MethodPatch, setlistURL(setlistID, "/entries/"+strconv.FormatInt(customEntryID, 10)), map[string]any{
		"customName":          "Welcome",
		"customCountsAsMusic": true,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("edit custom entry: status %d, body %s", rec.Code, rec.Body.String())
	}

	// Remove the piece entry.
	rec = doJSON(t, h, http.MethodDelete, setlistURL(setlistID, "/entries/"+strconv.FormatInt(pieceEntryID, 10)), nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("remove entry: status %d, body %s", rec.Code, rec.Body.String())
	}

	// Confirm the state via GET.
	rec = doJSON(t, h, http.MethodGet, setlistURL(setlistID, ""), nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("get: status %d, body %s", rec.Code, rec.Body.String())
	}
	var detail struct {
		Entries []struct {
			ID         int64   `json:"id"`
			CustomName *string `json:"customName"`
		} `json:"entries"`
	}
	decodeData(t, rec, &detail)
	if len(detail.Entries) != 1 || detail.Entries[0].CustomName == nil || *detail.Entries[0].CustomName != "Welcome" {
		t.Fatalf("final entries = %+v, want just the renamed custom entry", detail.Entries)
	}

	// Archive.
	rec = doJSON(t, h, http.MethodPatch, setlistURL(setlistID, ""), map[string]any{
		"name": "Sunday Morning Service", "gigDate": "2026-12-25", "archived": true,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("archive: status %d, body %s", rec.Code, rec.Body.String())
	}
	var afterArchive struct {
		Archived bool `json:"archived"`
	}
	decodeData(t, rec, &afterArchive)
	if !afterArchive.Archived {
		t.Error("archived = false after archiving, want true")
	}

	// Delete.
	rec = doJSON(t, h, http.MethodDelete, setlistURL(setlistID, ""), nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("delete: status %d, body %s", rec.Code, rec.Body.String())
	}
	rec = doJSON(t, h, http.MethodGet, setlistURL(setlistID, ""), nil)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("get after delete: status %d, want 404", rec.Code)
	}
}

// TestGetSetlist_NonexistentID404s covers a plain not-found path.
func TestGetSetlist_NonexistentID404s(t *testing.T) {
	h := newTestServer(t)
	rec := doJSON(t, h, http.MethodGet, "/api/setlists/999999", nil)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("status %d, want 404", rec.Code)
	}
}

// TestAddSetlistEntry_RejectsNeitherPieceNorCustomName covers
// ValidateSetlistEntryInput's own XOR rule via HTTP.
func TestAddSetlistEntry_RejectsNeitherPieceNorCustomName(t *testing.T) {
	h := newTestServer(t)
	rec := doJSON(t, h, http.MethodPost, "/api/setlists", map[string]any{"name": "Program"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create: status %d, body %s", rec.Code, rec.Body.String())
	}
	var setlist struct {
		ID int64 `json:"id"`
	}
	decodeData(t, rec, &setlist)

	rec = doJSON(t, h, http.MethodPost, setlistURL(setlist.ID, "/entries"), map[string]any{})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status %d, body %s, want 400", rec.Code, rec.Body.String())
	}
}

// TestListPieceSetlistMemberships_ReflectsAddAndRemove covers the bulk
// membership endpoint the Library grid/list indicator and the Add to
// Setlist picker's own checked-state/remove flow both depend on — a
// piece's membership row must appear after adding it to a setlist and
// disappear after removing it, carrying the real entryId needed to
// address that removal in the first place.
func TestListPieceSetlistMemberships_ReflectsAddAndRemove(t *testing.T) {
	h := newTestServer(t)
	pieceID := uploadTestPiece(t, h)

	rec := doJSON(t, h, http.MethodGet, "/api/setlists/memberships", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d, body %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), `"data":null`) {
		t.Errorf("body = %s, want an empty array, not null", rec.Body.String())
	}
	var memberships []struct {
		PieceID   int64 `json:"pieceId"`
		SetlistID int64 `json:"setlistId"`
		EntryID   int64 `json:"entryId"`
	}
	decodeData(t, rec, &memberships)
	if len(memberships) != 0 {
		t.Fatalf("memberships before adding anything = %+v, want empty", memberships)
	}

	rec = doJSON(t, h, http.MethodPost, "/api/setlists", map[string]any{"name": "Program"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create setlist: status %d, body %s", rec.Code, rec.Body.String())
	}
	var setlist struct {
		ID int64 `json:"id"`
	}
	decodeData(t, rec, &setlist)

	rec = doJSON(t, h, http.MethodPost, setlistURL(setlist.ID, "/entries"), map[string]any{"pieceId": pieceID})
	if rec.Code != http.StatusCreated {
		t.Fatalf("add entry: status %d, body %s", rec.Code, rec.Body.String())
	}
	var added struct {
		Entries []struct {
			ID int64 `json:"id"`
		} `json:"entries"`
	}
	decodeData(t, rec, &added)
	entryID := added.Entries[0].ID

	rec = doJSON(t, h, http.MethodGet, "/api/setlists/memberships", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d, body %s", rec.Code, rec.Body.String())
	}
	decodeData(t, rec, &memberships)
	if len(memberships) != 1 || memberships[0].PieceID != pieceID || memberships[0].SetlistID != setlist.ID || memberships[0].EntryID != entryID {
		t.Fatalf("memberships after adding = %+v, want one row for piece %d / setlist %d / entry %d", memberships, pieceID, setlist.ID, entryID)
	}

	rec = doJSON(t, h, http.MethodDelete, setlistURL(setlist.ID, "/entries/"+strconv.FormatInt(entryID, 10)), nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("remove entry: status %d, body %s", rec.Code, rec.Body.String())
	}
	rec = doJSON(t, h, http.MethodGet, "/api/setlists/memberships", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d, body %s", rec.Code, rec.Body.String())
	}
	decodeData(t, rec, &memberships)
	if len(memberships) != 0 {
		t.Fatalf("memberships after removing = %+v, want empty", memberships)
	}
}

func setlistURL(id int64, suffix string) string {
	return "/api/setlists/" + strconv.FormatInt(id, 10) + suffix
}

// Adding a piece to a setlist needs `create`, not just `read` — the app
// hides every setlist-building control without it, and the server agrees.
func TestAddSetlistEntry_RequiresCreatePermission(t *testing.T) {
	h, conn := newTestServerWithDB(t)
	pieceID := uploadTestPiece(t, h)
	rec := doJSON(t, h, http.MethodPost, "/api/setlists", map[string]any{"name": "Evensong"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create setlist: status %d, body %s", rec.Code, rec.Body.String())
	}
	var created struct {
		ID int64 `json:"id"`
	}
	decodeData(t, rec, &created)

	// Straight to the table: `admin` implies every permission, and the
	// admin API won't demote the last admin.
	if _, err := conn.Exec(`DELETE FROM user_permissions WHERE user_id = 1 AND permission IN ('admin', 'create')`); err != nil {
		t.Fatal(err)
	}

	rec = doJSON(t, h, http.MethodPost, setlistURL(created.ID, "/entries"), map[string]any{"pieceId": pieceID})
	if rec.Code != http.StatusForbidden {
		t.Errorf("add entry without create: status %d, want 403 (body %s)", rec.Code, rec.Body.String())
	}
}

// The program copy end to end: numbered piece rows, the custom entry
// between them, the gig date written out, and a Sources line that is the
// piece's own citation, exactly as GET /api/pieces/{id}/citation gives it.
func TestGetSetlistProgram_ListsEntriesAndSources(t *testing.T) {
	h := newTestServer(t)
	pieceID := uploadTestPiece(t, h)

	rec := doJSON(t, h, http.MethodPost, "/api/setlists", map[string]any{"name": "Evensong", "gigDate": "2026-10-31"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create setlist: status %d, body %s", rec.Code, rec.Body.String())
	}
	var setlist struct {
		ID int64 `json:"id"`
	}
	decodeData(t, rec, &setlist)
	for _, body := range []map[string]any{{"customName": "Welcome"}, {"pieceId": pieceID}} {
		if rec = doJSON(t, h, http.MethodPost, setlistURL(setlist.ID, "/entries"), body); rec.Code != http.StatusCreated {
			t.Fatalf("add entry %v: status %d, body %s", body, rec.Code, rec.Body.String())
		}
	}

	rec = doJSON(t, h, http.MethodGet, "/api/pieces/"+strconv.FormatInt(pieceID, 10)+"/citation", nil)
	var cit struct {
		Citation string `json:"citation"`
	}
	decodeData(t, rec, &cit)

	rec = doJSON(t, h, http.MethodGet, setlistURL(setlist.ID, "/program"), nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("program: status %d, body %s", rec.Code, rec.Body.String())
	}
	var program struct {
		Markdown string `json:"markdown"`
		Text     string `json:"text"`
	}
	decodeData(t, rec, &program)
	for _, want := range []string{"# Evensong\n\nSaturday, October 31, 2026\n", "*Welcome*", "\n1. **", "## Sources\n\n1. "} {
		if !strings.Contains(program.Markdown, want) {
			t.Errorf("markdown missing %q:\n%s", want, program.Markdown)
		}
	}
	for _, want := range []string{"EVENSONG\nSaturday, October 31, 2026\n", "   Welcome\n", "SOURCES\n1. " + cit.Citation + "\n"} {
		if !strings.Contains(program.Text, want) {
			t.Errorf("text missing %q:\n%s", want, program.Text)
		}
	}

	if rec = doJSON(t, h, http.MethodGet, setlistURL(999999, "/program"), nil); rec.Code != http.StatusNotFound {
		t.Errorf("program of a missing setlist: status %d, want 404", rec.Code)
	}
}

// A membership carries its setlist's effective archived state, so the
// "in an upcoming set" indicator can skip archived sets: a past gig date
// archives it, an undated set never is.
func TestListPieceSetlistMemberships_CarriesArchived(t *testing.T) {
	h := newTestServer(t)
	pieceID := uploadTestPiece(t, h)
	for _, body := range []map[string]any{
		{"name": "Long ago", "gigDate": "2001-01-01"},
		{"name": "Someday"},
	} {
		rec := doJSON(t, h, http.MethodPost, "/api/setlists", body)
		var s struct {
			ID int64 `json:"id"`
		}
		decodeData(t, rec, &s)
		if rec := doJSON(t, h, http.MethodPost, setlistURL(s.ID, "/entries"), map[string]any{"pieceId": pieceID}); rec.Code != http.StatusCreated {
			t.Fatalf("add entry: status %d", rec.Code)
		}
	}
	var got []struct {
		SetlistName     string `json:"setlistName"`
		SetlistArchived bool   `json:"setlistArchived"`
	}
	decodeData(t, doJSON(t, h, http.MethodGet, "/api/setlists/memberships", nil), &got)
	archived := map[string]bool{}
	for _, m := range got {
		archived[m.SetlistName] = m.SetlistArchived
	}
	if !archived["Long ago"] || archived["Someday"] {
		t.Errorf("archived by set = %v, want Long ago archived, Someday not", archived)
	}
}

// A piece entry carries your practice status for it (for the program row's
// right-click strip); a custom entry has none.
func TestGetSetlist_PieceEntryCarriesPracticeStatus(t *testing.T) {
	h := newTestServer(t)
	pieceID := uploadTestPiece(t, h)
	rec := doJSON(t, h, http.MethodPost, "/api/setlists", map[string]any{"name": "Vespers"})
	var s struct {
		ID int64 `json:"id"`
	}
	decodeData(t, rec, &s)
	doJSON(t, h, http.MethodPost, setlistURL(s.ID, "/entries"), map[string]any{"pieceId": pieceID})
	doJSON(t, h, http.MethodPost, setlistURL(s.ID, "/entries"), map[string]any{"customName": "Welcome"})
	if rec := doJSON(t, h, http.MethodPatch, apiPiecesURL(pieceID)+"/practice-status", map[string]any{"practiceStatus": "Learning"}); rec.Code != http.StatusOK {
		t.Fatalf("set status: %d %s", rec.Code, rec.Body.String())
	}
	var got struct {
		Entries []struct {
			Kind           string  `json:"kind"`
			PracticeStatus *string `json:"practiceStatus"`
		} `json:"entries"`
	}
	decodeData(t, doJSON(t, h, http.MethodGet, setlistURL(s.ID, ""), nil), &got)
	if len(got.Entries) != 2 || got.Entries[0].PracticeStatus == nil || *got.Entries[0].PracticeStatus != "Learning" {
		t.Errorf("piece entry status = %v, want Learning", got.Entries)
	}
	if got.Entries[1].PracticeStatus != nil {
		t.Errorf("custom entry has a status: %v", *got.Entries[1].PracticeStatus)
	}
}

// TestSetlistTotalPages_MatchesItsPDF checks that a setlist's page count is
// its Set PDF's: cover, table of contents (two pages here), the piece's
// pages, a page per custom entry, and the colophon — on the detail and in
// the list alike.
func TestSetlistTotalPages_MatchesItsPDF(t *testing.T) {
	h := newTestServer(t)
	pieceID := uploadTestPiece(t, h)
	rec := doJSON(t, h, http.MethodPost, "/api/setlists", map[string]any{"name": "Lessons and Carols"})
	var setlist struct {
		ID         int64 `json:"id"`
		TotalPages int   `json:"totalPages"`
	}
	decodeData(t, rec, &setlist)
	add := func(body map[string]any) {
		rec := doJSON(t, h, http.MethodPost, setlistURL(setlist.ID, "/entries"), body)
		if rec.Code != http.StatusCreated {
			t.Fatalf("add entry: status %d, body %s", rec.Code, rec.Body.String())
		}
	}
	add(map[string]any{"pieceId": pieceID})
	for i := range 30 {
		add(map[string]any{"customName": "Reading " + strconv.Itoa(i+1)})
	}

	rec = doJSON(t, h, http.MethodGet, setlistURL(setlist.ID, ""), nil)
	decodeData(t, rec, &setlist)

	rec = recordRequest(h, httptest.NewRequest(http.MethodGet, setlistURL(setlist.ID, "/pdf"), nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("pdf: status %d, body %s", rec.Code, rec.Body.String())
	}
	path := filepath.Join(t.TempDir(), "set.pdf")
	if err := os.WriteFile(path, rec.Body.Bytes(), 0o600); err != nil {
		t.Fatal(err)
	}
	pages, err := pdf.PageCount(context.Background(), "", path)
	if err != nil {
		t.Fatal(err)
	}
	// Cover, 2 TOC pages, 2 piece pages, 30 custom pages, colophon.
	if pages != 36 || setlist.TotalPages != pages {
		t.Errorf("totalPages = %d, PDF pages = %d, want both 36", setlist.TotalPages, pages)
	}

	rec = doJSON(t, h, http.MethodGet, "/api/setlists", nil)
	var list []struct {
		TotalPages int `json:"totalPages"`
	}
	decodeData(t, rec, &list)
	if len(list) != 1 || list[0].TotalPages != pages {
		t.Errorf("list totalPages = %+v, want %d", list, pages)
	}
}

// TestGetSetlistProgramImage checks the program image is a PNG 1080 pixels
// wide, with only read permission needed.
func TestGetSetlistProgramImage(t *testing.T) {
	h := newTestServer(t)
	pieceID := uploadTestPiece(t, h)
	rec := doJSON(t, h, http.MethodPost, "/api/setlists", map[string]any{"name": "Recital", "gigDate": "2026-12-06"})
	var setlist struct {
		ID int64 `json:"id"`
	}
	decodeData(t, rec, &setlist)
	doJSON(t, h, http.MethodPost, setlistURL(setlist.ID, "/entries"), map[string]any{"pieceId": pieceID, "role": "Prelude"})
	doJSON(t, h, http.MethodPost, setlistURL(setlist.ID, "/entries"), map[string]any{"customName": "Welcome"})

	rec = recordRequest(h, httptest.NewRequest(http.MethodGet, setlistURL(setlist.ID, "/program.png"), nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d, body %s", rec.Code, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); ct != "image/png" {
		t.Errorf("Content-Type = %q, want image/png", ct)
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(rec.Body.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Width != 1080 || cfg.Height < 300 {
		t.Errorf("image %dx%d, want 1080 wide and as tall as the program", cfg.Width, cfg.Height)
	}
}

// TestSetlistEntryDescription_PieceAndCustom covers an entry's description
// on a piece entry (added with one, then edited with its role) and a role
// on a custom entry counted as music, read back through GET.
func TestSetlistEntryDescription_PieceAndCustom(t *testing.T) {
	h := newTestServer(t)
	pieceID := uploadTestPiece(t, h)
	rec := doJSON(t, h, http.MethodPost, "/api/setlists", map[string]any{"name": "Program"})
	var setlist struct {
		ID int64 `json:"id"`
	}
	decodeData(t, rec, &setlist)

	type entry struct {
		ID          int64   `json:"id"`
		Role        *string `json:"role"`
		Description *string `json:"description"`
	}
	var detail struct {
		Entries []entry `json:"entries"`
	}
	rec = doJSON(t, h, http.MethodPost, setlistURL(setlist.ID, "/entries"), map[string]any{
		"pieceId": pieceID, "description": "Organ only",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("add piece entry: status %d, body %s", rec.Code, rec.Body.String())
	}
	rec = doJSON(t, h, http.MethodPost, setlistURL(setlist.ID, "/entries"), map[string]any{
		"customName": "Improvisation", "customCountsAsMusic": true, "role": "Postlude",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("add custom entry: status %d, body %s", rec.Code, rec.Body.String())
	}
	decodeData(t, rec, &detail)
	if d := detail.Entries[0].Description; d == nil || *d != "Organ only" {
		t.Fatalf("piece entry description after add = %v, want Organ only", d)
	}
	if r := detail.Entries[1].Role; r == nil || *r != "Postlude" {
		t.Fatalf("custom entry role = %v, want Postlude", r)
	}

	rec = doJSON(t, h, http.MethodPatch, setlistURL(setlist.ID, "/entries/"+strconv.FormatInt(detail.Entries[0].ID, 10)), map[string]any{
		"role": "Prelude", "description": "Second verse a cappella",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("edit piece entry: status %d, body %s", rec.Code, rec.Body.String())
	}
	rec = doJSON(t, h, http.MethodGet, setlistURL(setlist.ID, ""), nil)
	decodeData(t, rec, &detail)
	got := detail.Entries[0]
	if got.Role == nil || *got.Role != "Prelude" || got.Description == nil || *got.Description != "Second verse a cappella" {
		t.Fatalf("piece entry after edit = role %v, description %v; want Prelude, Second verse a cappella", got.Role, got.Description)
	}
}

// TestListSetlists_CardPagesInProgramOrder: each setlist in the list
// carries its Setlists library card's running order — the first seven
// entries in program order, a piece by its thumbnail page and file hash, a
// custom entry by its name — and an empty setlist an empty list, not null.
func TestListSetlists_CardPagesInProgramOrder(t *testing.T) {
	h := newTestServer(t)
	pieceID := uploadTestPiece(t, h)

	rec := doJSON(t, h, http.MethodPost, "/api/setlists", map[string]any{"name": "Program"})
	var setlist struct {
		ID int64 `json:"id"`
	}
	decodeData(t, rec, &setlist)
	doJSON(t, h, http.MethodPost, "/api/setlists", map[string]any{"name": "Empty"})

	add := func(body map[string]any) {
		t.Helper()
		if rec := doJSON(t, h, http.MethodPost, setlistURL(setlist.ID, "/entries"), body); rec.Code != http.StatusCreated {
			t.Fatalf("add entry: status %d, body %s", rec.Code, rec.Body.String())
		}
	}
	add(map[string]any{"customName": "Welcome"})
	for range 8 {
		add(map[string]any{"pieceId": pieceID})
	}

	rec = doJSON(t, h, http.MethodGet, "/api/setlists", nil)
	if strings.Contains(rec.Body.String(), `"pages":null`) {
		t.Errorf("body = %s, want an empty setlist's pages as [], not null", rec.Body.String())
	}
	var list []struct {
		Name       string `json:"name"`
		EntryCount int    `json:"entryCount"`
		Pages      []struct {
			Kind          string `json:"kind"`
			PieceID       int64  `json:"pieceId"`
			ThumbnailPage int    `json:"thumbnailPage"`
			FileHash      string `json:"fileHash"`
			Name          string `json:"name"`
		} `json:"pages"`
	}
	decodeData(t, rec, &list)
	for _, s := range list {
		switch s.Name {
		case "Empty":
			if len(s.Pages) != 0 {
				t.Errorf("Empty's pages = %+v, want none", s.Pages)
			}
		case "Program":
			if s.EntryCount != 9 || len(s.Pages) != 7 {
				t.Fatalf("Program: entryCount %d, %d pages; want 9 and 7", s.EntryCount, len(s.Pages))
			}
			if p := s.Pages[0]; p.Kind != "custom" || p.Name != "Welcome" || p.PieceID != 0 {
				t.Errorf("first page = %+v, want the custom entry Welcome", p)
			}
			for _, p := range s.Pages[1:] {
				if p.Kind != "piece" || p.PieceID != pieceID || p.ThumbnailPage != 1 || p.FileHash == "" {
					t.Errorf("piece page = %+v, want piece %d, thumbnail page 1, a file hash", p, pieceID)
				}
			}
		}
	}
}
