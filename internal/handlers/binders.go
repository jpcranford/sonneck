package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"

	"github.com/jpcranford/sonneck/internal/api"
	"github.com/jpcranford/sonneck/internal/models"
	"github.com/jpcranford/sonneck/internal/repo"
	"github.com/jpcranford/sonneck/internal/searchfold"
)

// Binders (migration 00048): a user's own collections of pieces, with
// setlists' permission structure: making a binder or adding a piece to one
// needs `create` (on top of read), everything else plain read, since past
// that a binder is the caller's own data (someone else's 404s) — so binders
// made before `create` was taken away can still be viewed, edited, trimmed
// and deleted. A smart binder's
// saved search is the Library's own GET /api/pieces query, so its pieces
// come from the same filters and text tiers the Library uses
// (pieceIDsMatching), plus the pieces added individually, less the hidden.

// savedQueryParams are what a saved search may hold: the search text and
// every Filter Drawer param of buildPieceFilterClauses. Sort, paging and the
// page's own filters (personId, sourceBookId, binderId) are dropped.
var savedQueryParams = []string{
	"query",
	"keyId", "excludeKeyId",
	"sheetTypeId", "excludeSheetTypeId",
	"instrumentId", "excludeInstrumentId",
	"userTagId", "excludeUserTagId",
	"practiceStatus", "excludePracticeStatus",
	"favorite", "bookless", "hasImslpNumber", "hasAnnotations",
	"minPages", "maxPages",
}

// statusRecorder stands in for the response when a stored saved search is
// run through buildPieceFilterClauses, which writes its own 400 for a bad
// param: it only notes that one was written.
type statusRecorder struct {
	header http.Header
	code   int
}

func (r *statusRecorder) Header() http.Header {
	if r.header == nil {
		r.header = http.Header{}
	}
	return r.header
}
func (r *statusRecorder) Write(b []byte) (int, error) { return len(b), nil }
func (r *statusRecorder) WriteHeader(code int)        { r.code = code }

// normalizeSavedQuery keeps only savedQueryParams, drops empty ones and
// re-encodes, returning ok false when the Library's own filter parsing
// would refuse it.
func normalizeSavedQuery(raw string, userID int64) (string, bool) {
	in, err := url.ParseQuery(raw)
	if err != nil {
		return "", false
	}
	out := url.Values{}
	for _, p := range savedQueryParams {
		if v := strings.TrimSpace(in.Get(p)); v != "" {
			out.Set(p, v)
		}
	}
	if _, ok := buildPieceFilterClauses(&statusRecorder{}, out, userID); !ok {
		return "", false
	}
	return out.Encode(), true
}

// pieceIDsMatching runs a saved search as GET /api/pieces would — the same
// filter clauses, then the same three text tiers (prefix, trigram, typo),
// each tried only when the one before found nothing — and returns every
// match, unpaged. An empty search (a new smart binder with nothing set)
// matches nothing, not the whole library; one that no longer parses too.
func (s *Server) pieceIDsMatching(ctx context.Context, raw string, userID int64) ([]int64, error) {
	q, err := url.ParseQuery(raw)
	if err != nil || len(q) == 0 {
		return nil, nil
	}
	clauses, ok := buildPieceFilterClauses(&statusRecorder{}, q, userID)
	if !ok {
		return nil, nil
	}
	var where []string
	var args []any
	for _, c := range clauses {
		where = append(where, c.where)
		args = append(args, c.args...)
	}
	query := strings.TrimSpace(q.Get("query"))
	run := func(join, match string, matchArg any) ([]int64, error) {
		sqlStr := `SELECT p.id FROM pieces p` + join
		w := append([]string{}, where...)
		a := append([]any{}, args...)
		if match != "" {
			w = append([]string{match}, w...)
			a = append([]any{matchArg}, a...)
		}
		if len(w) > 0 {
			sqlStr += " WHERE " + strings.Join(w, " AND ")
		}
		return queryIDs(ctx, s, sqlStr, a...)
	}
	if query == "" {
		return run("", "", nil)
	}
	ids, err := run(` JOIN pieces_fts ON pieces_fts.piece_id = p.id`, `pieces_fts MATCH ?`, sanitizeFTSQuery(query))
	if err != nil || len(ids) > 0 {
		return ids, err
	}
	ids, err = run(` JOIN pieces_fts_trigram ON pieces_fts_trigram.piece_id = p.id`, `pieces_fts_trigram MATCH ?`, sanitizeTrigramFTSQuery(query))
	if err != nil || len(ids) > 0 {
		return ids, err
	}
	return run(` JOIN pieces_fts ON pieces_fts.piece_id = p.id`, pieceFuzzyMatchSQL, searchfold.Fold(query))
}

func queryIDs(ctx context.Context, s *Server, sqlStr string, args ...any) ([]int64, error) {
	rows, err := s.DB.QueryContext(ctx, sqlStr, args...)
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

// binderContents is what a binder holds and why: its search's matches,
// the pieces added individually and the hidden ones, and the result —
// (matches or added) less hidden.
type binderContents struct {
	matched, added, hidden, members []int64
}

func (s *Server) binderContents(ctx context.Context, b *repo.Binder, userID int64) (*binderContents, error) {
	added, hidden, err := repo.BinderPieceRows(ctx, s.DB, b.ID)
	if err != nil {
		return nil, err
	}
	c := &binderContents{added: added, hidden: hidden}
	if b.SavedQuery != nil {
		if c.matched, err = s.pieceIDsMatching(ctx, *b.SavedQuery, userID); err != nil {
			return nil, err
		}
	}
	gone := map[int64]bool{}
	for _, id := range hidden {
		gone[id] = true
	}
	seen := map[int64]bool{}
	for _, id := range append(append([]int64{}, c.matched...), added...) {
		if !gone[id] && !seen[id] {
			seen[id] = true
			c.members = append(c.members, id)
		}
	}
	return c, nil
}

// binderClause narrows a piece list (and its count and filter counts) to
// one of the caller's binders: GET /api/pieces?binderId=. A namedClause of
// its own name, so a facet never drops it.
func (s *Server) binderClause(w http.ResponseWriter, r *http.Request, q url.Values, userID int64) (namedClause, bool, bool) {
	id, present, ok := parseIDFilter(w, q, "binderId")
	if !ok || !present {
		return namedClause{}, false, ok
	}
	b, err := repo.GetBinder(r.Context(), s.DB, userID, id)
	if err != nil {
		s.writeError(w, err)
		return namedClause{}, false, false
	}
	c, err := s.binderContents(r.Context(), b, userID)
	if err != nil {
		s.writeError(w, err)
		return namedClause{}, false, false
	}
	return idSetClause("binderId", c.members), true, true
}

// idSetClause matches pieces whose id is in ids, passed as one JSON
// argument (json_each), so a large binder never runs into SQLite's limit on
// bound parameters.
func idSetClause(name string, ids []int64) namedClause {
	if ids == nil {
		ids = []int64{}
	}
	raw, _ := json.Marshal(ids)
	return namedClause{name: name, where: "p.id IN (SELECT value FROM json_each(?))", args: []any{string(raw)}}
}

// binderCover is one of a binder's first three pieces in its own sort — the
// Binders library card's fanned pages: its thumbnail page, and its file hash
// for the thumbnail's cache version.
type binderCover struct {
	ID            int64  `json:"id"`
	ThumbnailPage int    `json:"thumbnailPage"`
	FileHash      string `json:"fileHash"`
}

func (s *Server) binderCovers(ctx context.Context, b *repo.Binder, members []int64, seed *uint64) ([]binderCover, error) {
	out := []binderCover{}
	if len(members) == 0 {
		return out, nil
	}
	if seed != nil {
		return s.randomBinderCovers(ctx, b, members, *seed)
	}
	orderBy, join := binderOrder(b)
	c := idSetClause("binderId", members)
	rows, err := s.DB.QueryContext(ctx, `SELECT p.id, p.thumbnail_page, p.file_hash FROM pieces p`+join+` WHERE `+c.where+` ORDER BY `+orderBy+`, p.id DESC LIMIT 3`, c.args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var cv binderCover
		if err := rows.Scan(&cv.ID, &cv.ThumbnailPage, &cv.FileHash); err != nil {
			return nil, err
		}
		out = append(out, cv)
	}
	return out, rows.Err()
}

// binderOrder is the ORDER BY for a binder's own sort (the one its page
// last used), with the join that sort needs.
func binderOrder(b *repo.Binder) (orderBy, join string) {
	orderBy, ok := parseSort(&statusRecorder{}, url.Values{"sort": {b.SortField}, "dir": {b.SortDir}}, pieceSortColumns, "dateAdded")
	if !ok {
		orderBy = "p.id DESC"
	}
	if b.SortField == "composer" || b.SortField == "yearWritten" {
		join = ` LEFT JOIN books b ON b.id = p.source_book_id`
	}
	return orderBy, join
}

// binderPieceIDs is everything a binder holds, in its own sort.
func (s *Server) binderPieceIDs(ctx context.Context, b *repo.Binder, userID int64) ([]int64, error) {
	c, err := s.binderContents(ctx, b, userID)
	if err != nil || len(c.members) == 0 {
		return nil, err
	}
	orderBy, join := binderOrder(b)
	set := idSetClause("binderId", c.members)
	return s.pieceIDs(ctx, `SELECT p.id FROM pieces p`+join+` WHERE `+set.where+` ORDER BY `+orderBy+`, p.id DESC`, set.args...)
}

// randomBinderCovers picks three of the binder's pieces at random, fixed by
// the seed (the Binders library sends one per visit, so its fans hold still
// through refetches and change on the next load). Mixed with the binder's id,
// so binders holding the same pieces don't show the same three.
func (s *Server) randomBinderCovers(ctx context.Context, b *repo.Binder, members []int64, seed uint64) ([]binderCover, error) {
	ids := append([]int64(nil), members...)
	slices.Sort(ids)
	shuffleInPlace(ids, seed^(uint64(b.ID)*0x9e3779b97f4a7c15))
	if len(ids) > 3 {
		ids = ids[:3]
	}
	c := idSetClause("covers", ids)
	rows, err := s.DB.QueryContext(ctx, `SELECT p.id, p.thumbnail_page, p.file_hash FROM pieces p WHERE `+c.where, c.args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	byID := map[int64]binderCover{}
	for rows.Next() {
		var cv binderCover
		if err := rows.Scan(&cv.ID, &cv.ThumbnailPage, &cv.FileHash); err != nil {
			return nil, err
		}
		byID[cv.ID] = cv
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := []binderCover{}
	for _, id := range ids {
		if cv, ok := byID[id]; ok {
			out = append(out, cv)
		}
	}
	return out, nil
}

// binderResponse is a binder with what it holds: its piece count, its
// added and hidden pieces (Edit Binder's lists), and the cover pieces. A
// single binder (GET /api/binders/{id} and every write) also names the
// added and hidden pieces, for Edit Binder's rows; the list leaves them out.
type binderResponse struct {
	repo.Binder
	PieceCount int                  `json:"pieceCount"`
	Added      []int64              `json:"added"`
	Hidden     []int64              `json:"hidden"`
	Covers     []binderCover        `json:"covers"`
	Pieces     []binderPieceSummary `json:"pieces,omitempty"`
}

// binderPieceSummary names one added or hidden piece: its title and its
// first composer (its own, else its book's, as the Library's composer sort
// reads it).
type binderPieceSummary struct {
	ID       int64  `json:"id"`
	Title    string `json:"title"`
	Composer string `json:"composer"`
}

func (s *Server) binderPieceSummaries(ctx context.Context, ids []int64) ([]binderPieceSummary, error) {
	out := []binderPieceSummary{}
	if len(ids) == 0 {
		return out, nil
	}
	c := idSetClause("ids", ids)
	rows, err := s.DB.QueryContext(ctx, `SELECT p.id, p.title, COALESCE(
			(SELECT ppl.name FROM piece_composers pc JOIN people ppl ON ppl.id = pc.person_id WHERE pc.piece_id = p.id ORDER BY pc.position LIMIT 1),
			(SELECT ppl.name FROM book_composers bc JOIN people ppl ON ppl.id = bc.person_id WHERE bc.book_id = p.source_book_id ORDER BY bc.position LIMIT 1),
			'')
		FROM pieces p WHERE `+c.where, c.args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var p binderPieceSummary
		if err := rows.Scan(&p.ID, &p.Title, &p.Composer); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Server) buildBinderResponse(ctx context.Context, b *repo.Binder, userID int64, coverSeed *uint64) (*binderResponse, error) {
	c, err := s.binderContents(ctx, b, userID)
	if err != nil {
		return nil, err
	}
	cover, err := s.binderCovers(ctx, b, c.members, coverSeed)
	if err != nil {
		return nil, err
	}
	nz := func(ids []int64) []int64 {
		if ids == nil {
			return []int64{}
		}
		return ids
	}
	return &binderResponse{Binder: *b, PieceCount: len(c.members), Added: nz(c.added), Hidden: nz(c.hidden), Covers: cover}, nil
}

// GET /api/binders: every one of the caller's binders. With ?coverSeed=N
// each one's covers are three of its pieces picked at random by that seed;
// without, its first three in its own sort.
func (s *Server) handleListBinders(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionRead)
	if !ok {
		return
	}
	var coverSeed *uint64
	if raw := r.URL.Query().Get("coverSeed"); raw != "" {
		n, err := strconv.ParseUint(raw, 10, 64)
		if err != nil {
			api.WriteError(w, http.StatusBadRequest, "VALIDATION_ERROR", "coverSeed must be a whole number")
			return
		}
		coverSeed = &n
	}
	binders, err := repo.ListBinders(r.Context(), s.DB, user.ID)
	if err != nil {
		s.writeError(w, err)
		return
	}
	out := make([]*binderResponse, 0, len(binders))
	for i := range binders {
		resp, err := s.buildBinderResponse(r.Context(), &binders[i], user.ID, coverSeed)
		if err != nil {
			s.writeError(w, err)
			return
		}
		out = append(out, resp)
	}
	api.WriteData(w, http.StatusOK, out)
}

// GET /api/binders/{id}
func (s *Server) handleGetBinder(w http.ResponseWriter, r *http.Request) {
	user, b, ok := s.loadBinder(w, r)
	if !ok {
		return
	}
	s.writeBinder(w, r, b.ID, user.ID, http.StatusOK)
}

func (s *Server) loadBinder(w http.ResponseWriter, r *http.Request) (*models.User, *repo.Binder, bool) {
	user, ok := s.requirePermission(w, r, models.PermissionRead)
	if !ok {
		return nil, nil, false
	}
	id, ok := pathID(r, "id")
	if !ok {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid id")
		return nil, nil, false
	}
	b, err := repo.GetBinder(r.Context(), s.DB, user.ID, id)
	if err != nil {
		s.writeError(w, err)
		return nil, nil, false
	}
	return user, b, true
}

func (s *Server) writeBinder(w http.ResponseWriter, r *http.Request, id, userID int64, status int) {
	b, err := repo.GetBinder(r.Context(), s.DB, userID, id)
	if err != nil {
		s.writeError(w, err)
		return
	}
	resp, err := s.buildBinderResponse(r.Context(), b, userID, nil)
	if err != nil {
		s.writeError(w, err)
		return
	}
	if resp.Pieces, err = s.binderPieceSummaries(r.Context(), append(append([]int64{}, resp.Added...), resp.Hidden...)); err != nil {
		s.writeError(w, err)
		return
	}
	api.WriteData(w, status, resp)
}

// binderWriteRequest is POST /api/binders' and PATCH /api/binders/{id}'s
// body: the name, the saved search (null for a manual binder), and the
// pieces added and hidden, whole (Edit Binder's Save). On create, sort is
// where the binder's page starts (a smart binder saved from a view starts
// on that view's sort); PATCH leaves the sort to its own endpoint.
type binderWriteRequest struct {
	Name       string  `json:"name"`
	SavedQuery *string `json:"savedQuery"`
	Added      []int64 `json:"added"`
	Hidden     []int64 `json:"hidden"`
	SortField  string  `json:"sortField"`
	SortDir    string  `json:"sortDir"`
}

func (s *Server) parseBinderWrite(w http.ResponseWriter, r *http.Request, userID int64) (*binderWriteRequest, bool) {
	var req binderWriteRequest
	if err := decodeJSON(r, &req); err != nil {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid request body: "+err.Error())
		return nil, false
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "name is required")
		return nil, false
	}
	if req.SavedQuery != nil {
		norm, ok := normalizeSavedQuery(*req.SavedQuery, userID)
		if !ok {
			api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid savedQuery")
			return nil, false
		}
		req.SavedQuery = &norm
	}
	return &req, true
}

func validBinderSort(field, dir string) bool {
	_, known := pieceSortColumns[field]
	return known && (dir == "asc" || dir == "desc")
}

// POST /api/binders (read, then create)
func (s *Server) handleCreateBinder(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionRead)
	if !ok {
		return
	}
	if _, ok := s.requirePermission(w, r, models.PermissionCreate); !ok {
		return
	}
	req, ok := s.parseBinderWrite(w, r, user.ID)
	if !ok {
		return
	}
	if req.SortField == "" {
		req.SortField, req.SortDir = "dateAdded", "desc"
	}
	if !validBinderSort(req.SortField, req.SortDir) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid sort")
		return
	}
	tx, err := s.DB.BeginTx(r.Context(), nil)
	if err != nil {
		s.writeError(w, err)
		return
	}
	defer tx.Rollback()
	id, err := repo.CreateBinder(r.Context(), tx, user.ID, req.Name, req.SavedQuery, req.SortField, req.SortDir)
	if err == nil {
		err = repo.SetBinderPieces(r.Context(), tx, id, req.Added, req.Hidden)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		s.writeError(w, err)
		return
	}
	s.writeBinder(w, r, id, user.ID, http.StatusCreated)
}

// PATCH /api/binders/{id}
func (s *Server) handleUpdateBinder(w http.ResponseWriter, r *http.Request) {
	user, b, ok := s.loadBinder(w, r)
	if !ok {
		return
	}
	req, ok := s.parseBinderWrite(w, r, user.ID)
	if !ok {
		return
	}
	// Adding pieces is binder-building, as adding to a setlist is: a save
	// that adds any piece not already added needs create. Taking pieces out,
	// hiding, renaming and the search don't.
	current, _, err := repo.BinderPieceRows(r.Context(), s.DB, b.ID)
	if err != nil {
		s.writeError(w, err)
		return
	}
	for _, id := range req.Added {
		if !slices.Contains(current, id) {
			if _, ok := s.requirePermission(w, r, models.PermissionCreate); !ok {
				return
			}
			break
		}
	}
	tx, err := s.DB.BeginTx(r.Context(), nil)
	if err != nil {
		s.writeError(w, err)
		return
	}
	defer tx.Rollback()
	err = repo.UpdateBinder(r.Context(), tx, user.ID, b.ID, req.Name, req.SavedQuery)
	if err == nil {
		err = repo.SetBinderPieces(r.Context(), tx, b.ID, req.Added, req.Hidden)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		s.writeError(w, err)
		return
	}
	s.writeBinder(w, r, b.ID, user.ID, http.StatusOK)
}

// DELETE /api/binders/{id}
func (s *Server) handleDeleteBinder(w http.ResponseWriter, r *http.Request) {
	user, b, ok := s.loadBinder(w, r)
	if !ok {
		return
	}
	if err := repo.DeleteBinder(r.Context(), s.DB, user.ID, b.ID); err != nil {
		s.writeError(w, err)
		return
	}
	api.WriteData(w, http.StatusOK, map[string]bool{"deleted": true})
}

// PUT /api/binders/{id}/sort {sortField, sortDir}: the sort last used on
// the binder's page, kept for its next visit.
func (s *Server) handleSetBinderSort(w http.ResponseWriter, r *http.Request) {
	user, b, ok := s.loadBinder(w, r)
	if !ok {
		return
	}
	var req struct {
		SortField string `json:"sortField"`
		SortDir   string `json:"sortDir"`
	}
	if err := decodeJSON(r, &req); err != nil || !validBinderSort(req.SortField, req.SortDir) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid sort")
		return
	}
	if err := repo.SetBinderSort(r.Context(), s.DB, user.ID, b.ID, req.SortField, req.SortDir); err != nil {
		s.writeError(w, err)
		return
	}
	api.WriteData(w, http.StatusOK, map[string]bool{"ok": true})
}

// POST /api/binders/{id}/opened: the binder's page was opened (the
// sidebar's order after the pins).
func (s *Server) handleBinderOpened(w http.ResponseWriter, r *http.Request) {
	user, b, ok := s.loadBinder(w, r)
	if !ok {
		return
	}
	if err := repo.MarkBinderOpened(r.Context(), s.DB, user.ID, b.ID); err != nil {
		s.writeError(w, err)
		return
	}
	api.WriteData(w, http.StatusOK, map[string]bool{"ok": true})
}

// PUT /api/binders/pins {binderIds}: the pinned binders, in order, whole.
func (s *Server) handleSetBinderPins(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionRead)
	if !ok {
		return
	}
	var req struct {
		BinderIDs []int64 `json:"binderIds"`
	}
	if err := decodeJSON(r, &req); err != nil {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid request body: "+err.Error())
		return
	}
	tx, err := s.DB.BeginTx(r.Context(), nil)
	if err != nil {
		s.writeError(w, err)
		return
	}
	defer tx.Rollback()
	if err := repo.SetBinderPins(r.Context(), tx, user.ID, req.BinderIDs); err != nil {
		s.writeError(w, err)
		return
	}
	if err := tx.Commit(); err != nil {
		s.writeError(w, err)
		return
	}
	api.WriteData(w, http.StatusOK, map[string]bool{"ok": true})
}

// PUT /api/binders/{id}/pieces/{pieceId} {state}: one piece's own row —
// "added", "hidden" or "none" (Add to Binder's checkbox; "Remove from
// <binder>", and its Undo).
func (s *Server) handleSetBinderPiece(w http.ResponseWriter, r *http.Request) {
	user, b, ok := s.loadBinder(w, r)
	if !ok {
		return
	}
	pieceID, ok := pathID(r, "pieceId")
	if !ok {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid pieceId")
		return
	}
	if _, err := repo.GetPieceByID(r.Context(), s.DB, pieceID); err != nil {
		s.writeError(w, err)
		return
	}
	var req struct {
		State repo.BinderPieceState `json:"state"`
	}
	if err := decodeJSON(r, &req); err != nil {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid request body: "+err.Error())
		return
	}
	// Adding needs create; hiding and taking out (Remove, its Undo) don't.
	if req.State == repo.BinderPieceAdded {
		if _, ok := s.requirePermission(w, r, models.PermissionCreate); !ok {
			return
		}
	}
	if err := repo.SetBinderPieceState(r.Context(), s.DB, b.ID, pieceID, req.State); err != nil {
		s.writeError(w, err)
		return
	}
	s.writeBinder(w, r, b.ID, user.ID, http.StatusOK)
}

// binderStanding is how a piece stands in one binder, for Add to Binder:
// "added" individually, "matched" by the binder's search, "hidden" (matched
// but taken out), or "none". Matches says whether the search finds it at
// all, so unticking an added piece knows whether it stays (found by the
// search) or leaves.
type binderStanding struct {
	BinderID int64  `json:"binderId"`
	Standing string `json:"standing"`
	Matches  bool   `json:"matches"`
}

// GET /api/binders/standings?pieceId=: the piece's standing in every one
// of the caller's binders.
func (s *Server) handleBinderStandings(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionRead)
	if !ok {
		return
	}
	pieceID, present, ok := parseIDFilter(w, r.URL.Query(), "pieceId")
	if !ok {
		return
	}
	if !present {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "pieceId is required")
		return
	}
	binders, err := repo.ListBinders(r.Context(), s.DB, user.ID)
	if err != nil {
		s.writeError(w, err)
		return
	}
	rows, err := repo.PieceBinderRows(r.Context(), s.DB, user.ID, pieceID)
	if err != nil {
		s.writeError(w, err)
		return
	}
	out := make([]binderStanding, 0, len(binders))
	for _, b := range binders {
		matches := false
		if b.SavedQuery != nil {
			ids, err := s.pieceIDsMatching(r.Context(), *b.SavedQuery, user.ID)
			if err != nil {
				s.writeError(w, err)
				return
			}
			matches = slices.Contains(ids, pieceID)
		}
		hidden, hasRow := rows[b.ID]
		standing := "none"
		switch {
		case hasRow && !hidden:
			standing = "added"
		case matches && hasRow && hidden:
			standing = "hidden"
		case matches:
			standing = "matched"
		}
		out = append(out, binderStanding{BinderID: b.ID, Standing: standing, Matches: matches})
	}
	api.WriteData(w, http.StatusOK, out)
}

// POST /api/binders/preview {savedQuery, added, hidden}: how many pieces a
// binder would hold with these, before it's saved (Edit Binder's "Holds N
// pieces now, M after saving", and New Binder's "Will hold N").
func (s *Server) handlePreviewBinder(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionRead)
	if !ok {
		return
	}
	var req struct {
		SavedQuery *string `json:"savedQuery"`
		Added      []int64 `json:"added"`
		Hidden     []int64 `json:"hidden"`
	}
	if err := decodeJSON(r, &req); err != nil {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid request body: "+err.Error())
		return
	}
	var matched []int64
	if req.SavedQuery != nil {
		norm, ok := normalizeSavedQuery(*req.SavedQuery, user.ID)
		if !ok {
			api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid savedQuery")
			return
		}
		var err error
		if matched, err = s.pieceIDsMatching(r.Context(), norm, user.ID); err != nil {
			s.writeError(w, err)
			return
		}
	}
	gone := map[int64]bool{}
	for _, id := range req.Hidden {
		gone[id] = true
	}
	seen := map[int64]bool{}
	for _, id := range append(matched, req.Added...) {
		if !gone[id] {
			seen[id] = true
		}
	}
	api.WriteData(w, http.StatusOK, struct {
		PieceCount int     `json:"pieceCount"`
		Matched    []int64 `json:"matched"`
	}{len(seen), nonNil(matched)})
}

func nonNil(ids []int64) []int64 {
	if ids == nil {
		return []int64{}
	}
	return ids
}
