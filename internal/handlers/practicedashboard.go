package handlers

import (
	"context"
	"errors"
	"math/rand/v2"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jpcranford/sonneck/internal/api"
	"github.com/jpcranford/sonneck/internal/repo"
)

// The Practice Dashboard (the sidebar's Practice): every shelf and the
// practice days in one request, each shelf sorted and capped here, so the
// page needs no per-shelf queries. Gated `read` then `practice`, like the
// Practice List it sits beside: it's the caller's own practice data.
//
// ?day= is the caller's local calendar day ('YYYY-MM-DD'), as everywhere
// in the practice log: the server can't know which day it is for them.

const (
	// dashboardShelfCap is how many pieces a shelf with a page of its own
	// sends: what an expanded shelf shows, the rest behind See all.
	dashboardShelfCap = 16
	// The two shelves with no page of their own are short lists.
	dashboardRecentlyAddedCap  = 10
	dashboardRecentlyPlayedCap = 15
	// practiceDaysBack is how far back the practice days go: six weeks,
	// more than either week view needs.
	practiceDaysBack = 41
)

type recentlyPlayedPiece struct {
	Piece *api.PieceResponse `json:"piece"`
	// LastPracticed is the last day the piece was marked practiced.
	LastPracticed string `json:"lastPracticed"`
}

type practiceDashboardResponse struct {
	// Learning or Stalled (the sidebar's Currently Practicing), the most
	// recently changed status first.
	Practicing []*api.PieceResponse `json:"practicing"`
	// Practiced pieces not in Currently Practicing, the most recent day
	// first.
	RecentlyPlayed []recentlyPlayedPiece `json:"recentlyPlayed"`
	// The newest uploads first.
	RecentlyAdded []*api.PieceResponse `json:"recentlyAdded"`
	// The other sidebar views, by title.
	Favorites   []*api.PieceResponse `json:"favorites"`
	WantToLearn []*api.PieceResponse `json:"wantToLearn"`
	Learned     []*api.PieceResponse `json:"learned"`
	// The binder shelf: the binder ?binder= names (the page's pick, kept on
	// the device), in its own sort, capped like a view's shelf; null when
	// none is asked for or it isn't one of the caller's binders.
	Binder *binderShelf `json:"binder"`
	// Every day with a piece marked practiced, from six weeks before ?day=
	// through it, oldest first.
	PracticeDays []string `json:"practiceDays"`
	// How many pieces each shelf with a page of its own has in all, so the
	// page shows See all only when the shelf doesn't already hold them all.
	Totals shelfTotals `json:"totals"`
}

type binderShelf struct {
	BinderID int64                `json:"binderId"`
	Pieces   []*api.PieceResponse `json:"pieces"`
	// Total is how many pieces the binder holds in all (See all).
	Total int `json:"total"`
}

type shelfTotals struct {
	Practicing  int `json:"practicing"`
	Favorites   int `json:"favorites"`
	WantToLearn int `json:"wantToLearn"`
	Learned     int `json:"learned"`
}

func (s *Server) handlePracticeDashboard(w http.ResponseWriter, r *http.Request) {
	user, ok := s.practiceUser(w, r)
	if !ok {
		return
	}
	day := r.URL.Query().Get("day")
	if !validDay(day) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "day must be YYYY-MM-DD")
		return
	}
	seeds, ok := shelfShuffleSeeds(r.URL.Query().Get("shuffle"))
	if !ok {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError,
			"shuffle must be shelf:seed pairs, comma-separated (seeds positive integers)")
		return
	}
	var binderID int64
	if raw := r.URL.Query().Get("binder"); raw != "" {
		n, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || n <= 0 {
			api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "binder must be a binder id")
			return
		}
		binderID = n
	}
	ctx := r.Context()
	byTitle := titleSortColumn("p.title")("ASC")
	// A shuffled shelf drawn from a whole view takes every piece in it,
	// then a random cap's worth (shuffleCap); unshuffled, just the cap.
	limitFor := func(shelf string, limit int) int {
		if seeds[shelf] != 0 {
			return -1 // SQLite: no limit
		}
		return limit
	}
	shuffleCap := func(shelf string, ids []int64, limit int) []int64 {
		if seed := seeds[shelf]; seed != 0 {
			ids = shuffledIDs(ids, seed)
		}
		if len(ids) > limit {
			ids = ids[:limit]
		}
		return ids
	}

	resp := practiceDashboardResponse{}
	// With Track practice off nothing new is recorded, so the practiced
	// days don't order anything: Currently Practicing goes by status change
	// alone, and Other Recently Played is left empty.
	settings, err := repo.GetUserSettings(ctx, s.DB, user.ID)
	if err != nil {
		s.writeError(w, err)
		return
	}
	tracking := settings.TrackPractice

	// The sidebar views' own rule: by sidebar_slot, so a renamed status
	// still lands on its shelf. lp.last_day is the piece's latest day
	// practiced (NULL if never), for Currently Practicing's order.
	slotIDs := func(slot, order string, limit int) ([]int64, error) {
		return s.pieceIDs(ctx, `
			SELECT p.id FROM pieces p
			JOIN piece_practice_status pps ON pps.piece_id = p.id AND pps.user_id = ?
			JOIN practice_statuses ps ON ps.id = pps.status_id
			LEFT JOIN (
				SELECT piece_id, MAX(day) AS last_day FROM piece_practice_days
				WHERE user_id = ? AND practiced = 1 GROUP BY piece_id
			) lp ON lp.piece_id = p.id
			WHERE ps.sidebar_slot = ?
			ORDER BY `+order+`, p.id DESC LIMIT ?`, user.ID, user.ID, slot, limit)
	}

	// Favorites list the most recently edited piece first (pieces.updated_at:
	// favoriting isn't dated, so the piece's own edits stand in).
	// Want to Learn and Learned list the latest status change first
	// (updated_at, migration 00041; a status set before it, with none, goes
	// last), then by title. Currently Practicing lists the latest practiced
	// first (never practiced last), then the same — or, with Track practice
	// off, the same alone.
	recentFirst := "pps.updated_at IS NULL, pps.updated_at DESC, " + byTitle
	practicingOrder := recentFirst
	if tracking {
		practicingOrder = "lp.last_day IS NULL, lp.last_day DESC, " + recentFirst
	}
	practicingIDs, err := slotIDs("practicing", practicingOrder, limitFor("practicing", dashboardShelfCap))
	if err == nil {
		resp.Practicing, err = s.pieceResponses(ctx, shuffleCap("practicing", practicingIDs, dashboardShelfCap), user.ID)
	}
	// The two recent shelves are defined by recency, so a shuffle reorders
	// the same latest pieces rather than reaching further back.
	resp.RecentlyPlayed = []recentlyPlayedPiece{}
	if err == nil && tracking {
		resp.RecentlyPlayed, err = s.recentlyPlayed(ctx, user.ID)
		if seed := seeds["played"]; err == nil && seed != 0 {
			shuffleInPlace(resp.RecentlyPlayed, seed)
		}
	}
	if err == nil {
		var ids []int64
		ids, err = s.pieceIDs(ctx, `SELECT p.id FROM pieces p ORDER BY p.id DESC LIMIT ?`, dashboardRecentlyAddedCap)
		if err == nil {
			resp.RecentlyAdded, err = s.pieceResponses(ctx, shuffleCap("added", ids, dashboardRecentlyAddedCap), user.ID)
		}
	}
	if err == nil {
		var ids []int64
		ids, err = s.pieceIDs(ctx, `
			SELECT p.id FROM pieces p
			JOIN piece_favorites f ON f.piece_id = p.id AND f.user_id = ?
			ORDER BY p.updated_at DESC, `+byTitle+`, p.id DESC LIMIT ?`, user.ID, limitFor("favorites", dashboardShelfCap))
		if err == nil {
			resp.Favorites, err = s.pieceResponses(ctx, shuffleCap("favorites", ids, dashboardShelfCap), user.ID)
		}
	}
	if err == nil {
		var ids []int64
		ids, err = slotIDs("want_to_learn", recentFirst, limitFor("want", dashboardShelfCap))
		if err == nil {
			resp.WantToLearn, err = s.pieceResponses(ctx, shuffleCap("want", ids, dashboardShelfCap), user.ID)
		}
	}
	if err == nil {
		var ids []int64
		ids, err = slotIDs("learned", recentFirst, limitFor("learned", dashboardShelfCap))
		if err == nil {
			resp.Learned, err = s.pieceResponses(ctx, shuffleCap("learned", ids, dashboardShelfCap), user.ID)
		}
	}
	if err == nil && binderID != 0 {
		// Someone else's binder, or one since deleted, is no shelf at all.
		b, berr := repo.GetBinder(ctx, s.DB, user.ID, binderID)
		if berr == nil {
			var ids []int64
			ids, err = s.binderPieceIDs(ctx, b, user.ID)
			if err == nil {
				shelf := &binderShelf{BinderID: b.ID, Total: len(ids)}
				shelf.Pieces, err = s.pieceResponses(ctx, shuffleCap("binder", ids, dashboardShelfCap), user.ID)
				resp.Binder = shelf
			}
		} else if !errors.Is(berr, repo.ErrNotFound) {
			err = berr
		}
	}
	if err == nil {
		resp.PracticeDays, err = s.practiceDays(ctx, user.ID, day)
	}
	slotCount := func(slot string, n *int) error {
		return s.DB.QueryRowContext(ctx, `
			SELECT COUNT(*) FROM piece_practice_status pps
			JOIN practice_statuses ps ON ps.id = pps.status_id
			WHERE pps.user_id = ? AND ps.sidebar_slot = ?`, user.ID, slot).Scan(n)
	}
	if err == nil {
		err = slotCount("practicing", &resp.Totals.Practicing)
	}
	if err == nil {
		err = s.DB.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM piece_favorites WHERE user_id = ?`, user.ID).Scan(&resp.Totals.Favorites)
	}
	if err == nil {
		err = slotCount("want_to_learn", &resp.Totals.WantToLearn)
	}
	if err == nil {
		err = slotCount("learned", &resp.Totals.Learned)
	}
	if err != nil {
		s.writeError(w, err)
		return
	}
	api.WriteData(w, http.StatusOK, resp)
}

// recentlyPlayed is each piece's last practiced day, newest first, leaving
// out what Currently Practicing already shows (Learning and Stalled), so
// no piece is on both shelves.
func (s *Server) recentlyPlayed(ctx context.Context, userID int64) ([]recentlyPlayedPiece, error) {
	rows, err := s.DB.QueryContext(ctx, `
		SELECT d.piece_id, MAX(d.day) AS last_day
		FROM piece_practice_days d
		WHERE d.user_id = ? AND d.practiced = 1
		  AND d.piece_id NOT IN (
			SELECT pps.piece_id FROM piece_practice_status pps
			JOIN practice_statuses ps ON ps.id = pps.status_id
			WHERE pps.user_id = ? AND ps.sidebar_slot = 'practicing')
		GROUP BY d.piece_id
		ORDER BY last_day DESC, d.piece_id DESC
		LIMIT ?`, userID, userID, dashboardRecentlyPlayedCap)
	if err != nil {
		return nil, err
	}
	type row struct {
		id  int64
		day string
	}
	var found []row
	for rows.Next() {
		var x row
		if err := rows.Scan(&x.id, &x.day); err != nil {
			rows.Close()
			return nil, err
		}
		found = append(found, x)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := make([]recentlyPlayedPiece, 0, len(found))
	for _, x := range found {
		pieces, err := s.pieceResponses(ctx, []int64{x.id}, userID)
		if err != nil {
			return nil, err
		}
		out = append(out, recentlyPlayedPiece{Piece: pieces[0], LastPracticed: x.day})
	}
	return out, nil
}

// practiceDays lists the days userID practiced anything, from
// practiceDaysBack days before day through day.
func (s *Server) practiceDays(ctx context.Context, userID int64, day string) ([]string, error) {
	end, _ := time.Parse("2006-01-02", day)
	start := end.AddDate(0, 0, -practiceDaysBack).Format("2006-01-02")
	rows, err := s.DB.QueryContext(ctx, `
		SELECT DISTINCT day FROM piece_practice_days
		WHERE user_id = ? AND practiced = 1 AND day >= ? AND day <= ?
		ORDER BY day`, userID, start, day)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	days := []string{}
	for rows.Next() {
		var d string
		if err := rows.Scan(&d); err != nil {
			return nil, err
		}
		days = append(days, d)
	}
	return days, rows.Err()
}

// pieceIDs runs a query returning one piece id per row.
func (s *Server) pieceIDs(ctx context.Context, query string, args ...any) ([]int64, error) {
	rows, err := s.DB.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// pieceResponses builds each piece the way the library search does (the
// caller's favorite and practice status included), in the order given.
func (s *Server) pieceResponses(ctx context.Context, ids []int64, userID int64) ([]*api.PieceResponse, error) {
	out := make([]*api.PieceResponse, 0, len(ids))
	for _, id := range ids {
		p, err := repo.GetPieceByID(ctx, s.DB, id)
		if err != nil {
			return nil, err
		}
		resp, err := api.BuildPieceResponse(ctx, s.DB, p, s.Cfg.CopyrightRegion(), userID)
		if err != nil {
			return nil, err
		}
		out = append(out, resp)
	}
	return out, nil
}

// dashboardShelves are the shelves a shuffle can name (the page's own keys).
var dashboardShelves = map[string]bool{
	"practicing": true, "played": true, "added": true, "favorites": true, "want": true, "learned": true,
	"binder": true,
}

// shelfShuffleSeeds reads ?shuffle=practicing:123,favorites:456 — the
// shelves in random order (lib/shelfShuffle.ts), each with the seed that
// fixes its order. An unknown shelf is ignored; a malformed pair isn't ok.
func shelfShuffleSeeds(param string) (map[string]uint64, bool) {
	seeds := map[string]uint64{}
	if param == "" {
		return seeds, true
	}
	for _, pair := range strings.Split(param, ",") {
		shelf, raw, found := strings.Cut(pair, ":")
		seed, err := strconv.ParseUint(raw, 10, 64)
		if !found || err != nil || seed == 0 {
			return nil, false
		}
		if dashboardShelves[shelf] {
			seeds[shelf] = seed
		}
	}
	return seeds, true
}

// shuffledIDs is ids in a random order fixed by seed: the same seed gives
// the same order, so a shelf keeps its order until it's reshuffled.
func shuffledIDs(ids []int64, seed uint64) []int64 {
	out := append([]int64(nil), ids...)
	shuffleInPlace(out, seed)
	return out
}

func shuffleInPlace[T any](items []T, seed uint64) {
	rnd := rand.New(rand.NewPCG(seed, seed^0x9e3779b97f4a7c15))
	rnd.Shuffle(len(items), func(i, j int) { items[i], items[j] = items[j], items[i] })
}
