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
// (pieceIDsMatching), plus the pieces added individually and every piece of
// the books added whole (migration 00049), less the hidden.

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
// the pieces added individually, the books added whole and their pieces
// (viaBook), the hidden pieces, and the result — (matches or added or a
// book's) less hidden.
type binderContents struct {
	matched, added, hidden, books, viaBook, members []int64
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
	if c.books, err = repo.BinderBookRows(ctx, s.DB, b.ID); err != nil {
		return nil, err
	}
	if c.viaBook, err = s.bookPieceIDs(ctx, c.books); err != nil {
		return nil, err
	}
	c.members = memberIDs(c.matched, c.added, c.viaBook, c.hidden)
	return c, nil
}

// memberIDs is (matched or added or a book's) less hidden, each once.
func memberIDs(matched, added, viaBook, hidden []int64) []int64 {
	gone := map[int64]bool{}
	for _, id := range hidden {
		gone[id] = true
	}
	seen := map[int64]bool{}
	var out []int64
	for _, list := range [][]int64{matched, added, viaBook} {
		for _, id := range list {
			if !gone[id] && !seen[id] {
				seen[id] = true
				out = append(out, id)
			}
		}
	}
	return out
}

// bookPieceIDs is every piece whose source book is one of bookIDs.
func (s *Server) bookPieceIDs(ctx context.Context, bookIDs []int64) ([]int64, error) {
	if len(bookIDs) == 0 {
		return nil, nil
	}
	raw, _ := json.Marshal(bookIDs)
	return queryIDs(ctx, s, `SELECT p.id FROM pieces p WHERE p.source_book_id IN (SELECT value FROM json_each(?))`, string(raw))
}

// pruneBinderHidden clears a binder's hidden rows for pieces nothing would
// bring in any more (its search, or a book it holds) — after a book is
// taken out or the search changes.
func (s *Server) pruneBinderHidden(ctx context.Context, b *repo.Binder, userID int64) error {
	c, err := s.binderContents(ctx, b, userID)
	if err != nil {
		return err
	}
	return repo.DeleteBinderHiddenExcept(ctx, s.DB, b.ID, append(append([]int64{}, c.matched...), c.viaBook...))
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
	Books      []int64              `json:"books"`
	Covers     []binderCover        `json:"covers"`
	Pieces     []binderPieceSummary `json:"pieces,omitempty"`
	BookList   []binderBookSummary  `json:"bookList,omitempty"`
}

// binderBookSummary names one book added whole, for Edit Binder's row: its
// title, how many pieces it has, and the hash its cover's URL is versioned
// by (its own cover image's, else its file's; empty for neither).
type binderBookSummary struct {
	ID         int64  `json:"id"`
	Title      string `json:"title"`
	PieceCount int    `json:"pieceCount"`
	CoverHash  string `json:"coverHash"`
}

func (s *Server) binderBookSummaries(ctx context.Context, ids []int64) ([]binderBookSummary, error) {
	out := []binderBookSummary{}
	for _, id := range ids {
		var b binderBookSummary
		err := s.DB.QueryRowContext(ctx, `SELECT bk.id, bk.book_title,
				(SELECT COUNT(*) FROM pieces p WHERE p.source_book_id = bk.id),
				COALESCE(bk.cover_image_hash, bk.file_hash, '')
			FROM books bk WHERE bk.id = ?`, id).Scan(&b.ID, &b.Title, &b.PieceCount, &b.CoverHash)
		if err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, nil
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
	return &binderResponse{Binder: *b, PieceCount: len(c.members), Added: nz(c.added), Hidden: nz(c.hidden), Books: nz(c.books), Covers: cover}, nil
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
	if resp.BookList, err = s.binderBookSummaries(r.Context(), resp.Books); err != nil {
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
	// Books added whole. A client that leaves it out keeps the binder's
	// books as they are (an older Edit Binder, or New Binder with none).
	Books     *[]int64 `json:"books"`
	SortField string   `json:"sortField"`
	SortDir   string   `json:"sortDir"`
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
	if err == nil && req.Books != nil {
		err = repo.SetBinderBooks(r.Context(), tx, id, *req.Books)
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
	currentBooks, err := repo.BinderBookRows(r.Context(), s.DB, b.ID)
	if err != nil {
		s.writeError(w, err)
		return
	}
	adds := false
	for _, id := range req.Added {
		adds = adds || !slices.Contains(current, id)
	}
	if req.Books != nil {
		for _, id := range *req.Books {
			adds = adds || !slices.Contains(currentBooks, id)
		}
	}
	if adds {
		if _, ok := s.requirePermission(w, r, models.PermissionCreate); !ok {
			return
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
	if err == nil && req.Books != nil {
		err = repo.SetBinderBooks(r.Context(), tx, b.ID, *req.Books)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err == nil {
		b.SavedQuery = req.SavedQuery
		err = s.pruneBinderHidden(r.Context(), b, user.ID)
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
	s.Logger.Info("binder deleted", "binderId", b.ID, "name", b.Name, "userId", user.ID)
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

// PUT /api/binders/{id}/books/{bookId} {added}: the book added whole, or
// taken out (Add to Binder on a book). Adding needs create; taking it out
// also clears hidden rows for pieces nothing else brings in.
func (s *Server) handleSetBinderBook(w http.ResponseWriter, r *http.Request) {
	user, b, ok := s.loadBinder(w, r)
	if !ok {
		return
	}
	bookID, ok := pathID(r, "bookId")
	if !ok {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid bookId")
		return
	}
	var req struct {
		Added *bool `json:"added"`
	}
	if err := decodeJSON(r, &req); err != nil || req.Added == nil {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "added (true or false) is required")
		return
	}
	if *req.Added {
		if _, ok := s.requirePermission(w, r, models.PermissionCreate); !ok {
			return
		}
	}
	if err := repo.SetBinderBook(r.Context(), s.DB, b.ID, bookID, *req.Added); err != nil {
		s.writeError(w, err)
		return
	}
	if !*req.Added {
		if err := s.pruneBinderHidden(r.Context(), b, user.ID); err != nil {
			s.writeError(w, err)
			return
		}
	}
	s.writeBinder(w, r, b.ID, user.ID, http.StatusOK)
}

// bookBinderStanding is how a book stands in one binder, for Add to Binder
// on a book: added whole, or not — and then how many of its pieces the
// binder holds another way (added, found by its search, another book's).
type bookBinderStanding struct {
	BinderID int64 `json:"binderId"`
	Added    bool  `json:"added"`
	PiecesIn int   `json:"piecesIn"`
}

// GET /api/binders/book-standings?bookId=: the book's standing in every one
// of the caller's binders.
func (s *Server) handleBookBinderStandings(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionRead)
	if !ok {
		return
	}
	bookID, present, ok := parseIDFilter(w, r.URL.Query(), "bookId")
	if !ok {
		return
	}
	if !present {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "bookId is required")
		return
	}
	binders, err := repo.ListBinders(r.Context(), s.DB, user.ID)
	if err != nil {
		s.writeError(w, err)
		return
	}
	holding, err := repo.BookBinderIDs(r.Context(), s.DB, user.ID, bookID)
	if err != nil {
		s.writeError(w, err)
		return
	}
	bookPieces, err := s.bookPieceIDs(r.Context(), []int64{bookID})
	if err != nil {
		s.writeError(w, err)
		return
	}
	out := make([]bookBinderStanding, 0, len(binders))
	for i := range binders {
		st := bookBinderStanding{BinderID: binders[i].ID, Added: slices.Contains(holding, binders[i].ID)}
		if !st.Added && len(bookPieces) > 0 {
			c, err := s.binderContents(r.Context(), &binders[i], user.ID)
			if err != nil {
				s.writeError(w, err)
				return
			}
			for _, id := range bookPieces {
				if slices.Contains(c.members, id) {
					st.PiecesIn++
				}
			}
		}
		out = append(out, st)
	}
	api.WriteData(w, http.StatusOK, out)
}

// binderStanding is how a piece stands in one binder, for Add to Binder:
// "added" individually, "matched" by the binder's search, "viaBook" (in
// through a book added whole), "hidden" (matched or a book's, but taken
// out), or "none". Matches and ViaBook say whether the search finds it and
// whether a book brings it in, so unticking or removing knows whether it
// would stay (and so must be hidden) or leave.
type binderStanding struct {
	BinderID int64  `json:"binderId"`
	Standing string `json:"standing"`
	Matches  bool   `json:"matches"`
	ViaBook  bool   `json:"viaBook"`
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
	// The piece's own book (0 for none), and each binder's added books.
	var pieceBook int64
	if err := s.DB.QueryRowContext(r.Context(), `SELECT COALESCE(source_book_id, 0) FROM pieces WHERE id = ?`, pieceID).Scan(&pieceBook); err != nil {
		s.writeError(w, err)
		return
	}
	bookOf := map[int64][]int64{}
	if pieceBook != 0 {
		ids, err := repo.BookBinderIDs(r.Context(), s.DB, user.ID, pieceBook)
		if err != nil {
			s.writeError(w, err)
			return
		}
		for _, id := range ids {
			bookOf[id] = []int64{pieceBook}
		}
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
		viaBook := slices.Contains(bookOf[b.ID], pieceBook)
		hidden, hasRow := rows[b.ID]
		standing := "none"
		switch {
		case hasRow && !hidden:
			standing = "added"
		case (matches || viaBook) && hasRow && hidden:
			standing = "hidden"
		case matches:
			standing = "matched"
		case viaBook:
			standing = "viaBook"
		}
		out = append(out, binderStanding{BinderID: b.ID, Standing: standing, Matches: matches, ViaBook: viaBook})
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
		Books      []int64 `json:"books"`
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
	viaBook, err := s.bookPieceIDs(r.Context(), req.Books)
	if err != nil {
		s.writeError(w, err)
		return
	}
	api.WriteData(w, http.StatusOK, struct {
		PieceCount int     `json:"pieceCount"`
		Matched    []int64 `json:"matched"`
		ViaBook    []int64 `json:"viaBook"`
	}{len(memberIDs(matched, req.Added, viaBook, req.Hidden)), nonNil(matched), nonNil(viaBook)})
}

func nonNil(ids []int64) []int64 {
	if ids == nil {
		return []int64{}
	}
	return ids
}
