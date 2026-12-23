package handlers_test

import (
	"fmt"
	"net/http"
	"reflect"
	"testing"
)

type practiceHistory struct {
	Days []struct {
		Day      string  `json:"day"`
		PieceIDs []int64 `json:"pieceIds"`
	} `json:"days"`
	Pieces []struct {
		ID            int64  `json:"id"`
		Title         string `json:"title"`
		ThumbnailPage int    `json:"thumbnailPage"`
		FileHash      string `json:"fileHash"`
	} `json:"pieces"`
	Gigs []struct {
		Name     string  `json:"name"`
		Date     string  `json:"date"`
		PieceIDs []int64 `json:"pieceIds"`
	} `json:"gigs"`
	Targets []struct {
		Day    string `json:"day"`
		Target int    `json:"target"`
	} `json:"targets"`
}

func getHistory(t *testing.T, h http.Handler, day string) practiceHistory {
	t.Helper()
	rec := doJSON(t, h, http.MethodGet, "/api/practice/history?day="+day, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("history: %d %s", rec.Code, rec.Body.String())
	}
	var got practiceHistory
	decodeData(t, rec, &got)
	return got
}

// historyDays writes the days as "day:[ids]" for comparing.
func historyDays(p practiceHistory) []string {
	out := []string{}
	for _, d := range p.Days {
		out = append(out, fmt.Sprint(d.Day, ":", d.PieceIDs))
	}
	return out
}

func wantDays(t *testing.T, what string, got practiceHistory, want ...string) {
	t.Helper()
	if want == nil {
		want = []string{}
	}
	if days := historyDays(got); !reflect.DeepEqual(days, want) {
		t.Errorf("%s: days = %v, want %v", what, days, want)
	}
}

func markPracticed(t *testing.T, h http.Handler, id int64, day string, practiced bool) {
	t.Helper()
	rec := doJSON(t, h, http.MethodPut, apiPiecesURL(id)+"/practiced/"+day, map[string]any{"practiced": practiced})
	if rec.Code != http.StatusOK {
		t.Fatalf("mark practiced: %d %s", rec.Code, rec.Body.String())
	}
}

func deletePiece(t *testing.T, h http.Handler, id int64) {
	t.Helper()
	if rec := doJSON(t, h, http.MethodDelete, apiPiecesURL(id), nil); rec.Code >= 300 {
		t.Fatalf("delete piece: %d %s", rec.Code, rec.Body.String())
	}
}

// The log lists every day through ?day= with its pieces; unmarking a day's
// last piece takes the day away, and turning Track practice off doesn't.
func TestPracticeHistory_DaysAndPieces(t *testing.T) {
	h := newTestServer(t)
	a := uploadTestPiece(t, h)
	b := uploadDistinctTestPiece(t, h, 3)

	if got := getHistory(t, h, "2026-12-23"); len(got.Days) != 0 || len(got.Pieces) != 0 || len(got.Targets) != 1 {
		t.Errorf("empty history = %+v, want no days or pieces, one target", got)
	}

	markPracticed(t, h, a, "2025-06-01", true)
	markPracticed(t, h, b, "2026-12-20", true)
	markPracticed(t, h, a, "2026-12-20", true)
	markPracticed(t, h, a, "2026-12-21", true)
	markPracticed(t, h, a, "2026-12-24", true) // after ?day=

	got := getHistory(t, h, "2026-12-23")
	wantDays(t, "marked", got,
		fmt.Sprintf("2025-06-01:[%d]", a), fmt.Sprintf("2026-12-20:[%d %d]", a, b), fmt.Sprintf("2026-12-21:[%d]", a))
	if len(got.Pieces) != 2 || got.Pieces[0].FileHash == "" || got.Pieces[0].ThumbnailPage == 0 {
		t.Errorf("pieces = %+v, want both once, with their thumbnail page and file hash", got.Pieces)
	}

	markPracticed(t, h, a, "2026-12-21", false)
	markPracticed(t, h, a, "2026-12-20", false)
	if rec := doJSON(t, h, http.MethodPatch, "/api/user-settings", map[string]any{"trackPractice": false}); rec.Code != http.StatusOK {
		t.Fatalf("track practice off: %d", rec.Code)
	}
	wantDays(t, "unmarked", getHistory(t, h, "2026-12-23"),
		fmt.Sprintf("2025-06-01:[%d]", a), fmt.Sprintf("2026-12-20:[%d]", b))

	if rec := doJSON(t, h, http.MethodGet, "/api/practice/history", nil); rec.Code != http.StatusBadRequest {
		t.Errorf("no day: status %d, want 400", rec.Code)
	}
}

// Deleting a piece leaves its days practiced, here and on the dashboard,
// even once the day's other pieces are unmarked; a day it was unmarked on
// isn't brought back.
func TestPracticeHistory_DaysOutliveDeletedPieces(t *testing.T) {
	h := newTestServer(t)
	a := uploadTestPiece(t, h)
	b := uploadDistinctTestPiece(t, h, 3)

	markPracticed(t, h, a, "2026-12-18", true) // a alone
	markPracticed(t, h, a, "2026-12-19", true) // both
	markPracticed(t, h, b, "2026-12-19", true)
	markPracticed(t, h, a, "2026-12-20", true) // a, then unmarked
	markPracticed(t, h, a, "2026-12-20", false)
	markPracticed(t, h, b, "2026-12-21", true) // b alone
	deletePiece(t, h, a)

	wantDays(t, "a deleted", getHistory(t, h, "2026-12-23"),
		"2026-12-18:[]", fmt.Sprintf("2026-12-19:[%d]", b), fmt.Sprintf("2026-12-21:[%d]", b))

	markPracticed(t, h, b, "2026-12-19", false)
	markPracticed(t, h, b, "2026-12-21", false)
	wantDays(t, "b unmarked", getHistory(t, h, "2026-12-23"), "2026-12-18:[]", "2026-12-19:[]")

	var dash dashboard
	decodeData(t, doJSON(t, h, http.MethodGet, "/api/practice/dashboard?day=2026-12-23", nil), &dash)
	if want := []string{"2026-12-18", "2026-12-19"}; !reflect.DeepEqual(dash.PracticeDays, want) {
		t.Errorf("dashboard practice days = %v, want %v", dash.PracticeDays, want)
	}
}

// The weekly target is kept as it was set: the first change also stores the
// one before it, a second change the same day replaces the first, and saving
// other settings records nothing.
func TestPracticeHistory_TargetChanges(t *testing.T) {
	h := newTestServer(t)
	patch := func(day string, body map[string]any) int {
		t.Helper()
		return doJSON(t, h, http.MethodPatch, "/api/user-settings?day="+day, body).Code
	}
	targets := func() []string {
		t.Helper()
		out := []string{}
		for _, c := range getHistory(t, h, "2026-12-23").Targets {
			out = append(out, fmt.Sprint(c.Day, "=", c.Target))
		}
		return out
	}
	check := func(what string, want ...string) {
		t.Helper()
		if got := targets(); !reflect.DeepEqual(got, want) {
			t.Errorf("%s: targets = %v, want %v", what, got, want)
		}
	}

	check("never changed", "0001-01-01=4")
	patch("2026-12-01", map[string]any{"practiceTargetDays": 4, "practiceHistoryMode": "target"})
	check("saved unchanged", "0001-01-01=4")
	patch("2026-12-02", map[string]any{"practiceTargetDays": 3})
	check("first change", "0001-01-01=4", "2026-12-02=3")
	patch("2026-12-20", map[string]any{"practiceTargetDays": 5})
	patch("2026-12-20", map[string]any{"practiceTargetDays": 6})
	check("twice in a day", "0001-01-01=4", "2026-12-02=3", "2026-12-20=6")
	if code := patch("soon", map[string]any{"practiceTargetDays": 2}); code != http.StatusBadRequest {
		t.Errorf("bad day: status %d, want 400", code)
	}
}

// Gigs are the setlists whose date has come, archived ones too, each piece
// once; upcoming and undated ones are left out.
func TestPracticeHistory_PastGigs(t *testing.T) {
	h := newTestServer(t)
	a := uploadTestPiece(t, h)
	create := func(body map[string]any) int64 {
		t.Helper()
		rec := doJSON(t, h, http.MethodPost, "/api/setlists", body)
		if rec.Code != http.StatusCreated {
			t.Fatalf("create setlist: %d %s", rec.Code, rec.Body.String())
		}
		var s struct {
			ID int64 `json:"id"`
		}
		decodeData(t, rec, &s)
		return s.ID
	}
	evensong := create(map[string]any{"name": "Evensong", "gigDate": "2026-10-31"})
	create(map[string]any{"name": "Upcoming", "gigDate": "2026-12-31"})
	create(map[string]any{"name": "Undated"})
	create(map[string]any{"name": "Empty", "gigDate": "2026-12-23"})
	for _, body := range []map[string]any{{"pieceId": a}, {"customName": "Welcome"}, {"pieceId": a}} {
		if rec := doJSON(t, h, http.MethodPost, fmt.Sprintf("/api/setlists/%d/entries", evensong), body); rec.Code >= 300 {
			t.Fatalf("add entry: %d %s", rec.Code, rec.Body.String())
		}
	}

	got := []string{}
	for _, g := range getHistory(t, h, "2026-12-23").Gigs {
		got = append(got, fmt.Sprint(g.Name, " ", g.Date, " ", g.PieceIDs))
	}
	want := []string{fmt.Sprintf("Evensong 2026-10-31 [%d]", a), "Empty 2026-12-23 []"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("gigs = %v, want %v", got, want)
	}
}
