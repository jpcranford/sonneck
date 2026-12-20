package handlers

import (
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/jpcranford/sonneck/internal/api"
	"github.com/jpcranford/sonneck/internal/models"
	"github.com/jpcranford/sonneck/internal/repo"
	"github.com/jpcranford/sonneck/internal/searchfold"
)

// pieceSortColumns: sort=title strips a leading "A"/"An"/"The" via
// titleSortColumn (internal/handlers/sort.go) — the usual library-catalog
// convention, computed in SQL rather than a stored sort-name column. sort=
// composer and sort=yearWritten (both book-inheritable) rely on the LEFT
// JOIN books b added conditionally in handleSearchPieces below (only when
// one of them is actually requested) and mirror repo.ResolveEffective's
// resolveStringField fallback (internal/repo/effective.go) exactly — a
// piece's own value if non-blank, else its book's, else neither. yearWritten's
// own expression uses TRIM/NULLIF to treat whitespace-only the same as
// empty, matching resolveStringField's own isBlank check
// (strings.TrimSpace(s) == ""). The IS NULL clause (always ASC — see
// sortColumnFunc's own doc comment) makes a piece with nothing to sort by
// trail regardless of direction, rather than jumping to the front of an
// ascending list the way SQLite's default NULL-sorts-first-on-ASC would
// otherwise place it.
var pieceSortColumns = map[string]sortColumnFunc{
	"dateAdded": simpleSortColumn("p.id"),
	"title":     titleSortColumn("p.title"),
	// composer sorts by the piece's own effective first-listed composer —
	// composer/arranger overhaul (migration 00020) moved it off a plain
	// column onto an ordered join table. The COALESCE mirrors
	// repo.ResolveEffective's own all-or-nothing fallback exactly: the
	// piece's own first composer (position 0) if it has any composer at
	// all, else the book's — a piece with zero composers of its own has no
	// row in piece_composers at all, so that subquery genuinely returns
	// NULL (not an empty string), which is what makes COALESCE fall
	// through to the book's subquery correctly.
	"composer": func(dir string) string {
		const expr = `COALESCE(
			(SELECT ppl.name FROM piece_composers pc JOIN people ppl ON ppl.id = pc.person_id WHERE pc.piece_id = p.id ORDER BY pc.position LIMIT 1),
			(SELECT ppl.name FROM book_composers bc JOIN people ppl ON ppl.id = bc.person_id WHERE bc.book_id = b.id ORDER BY bc.position LIMIT 1)
		)`
		return "(" + expr + " IS NULL) ASC, " + expr + " COLLATE NOCASE " + dir
	},
	// yearWritten is book-inheritable (design doc §3) and TEXT, not INTEGER
	// (free text, e.g. "ca. 1708-1711") — same two concerns bookSortColumns'
	// own yearPublished already handles individually, combined here. The
	// COALESCE mirrors repo.resolveYearWritten exactly (extending the
	// original piece-then-book fallback): piece's own
	// non-blank year_written wins outright, else the piece's own
	// copyright_year (cast to text so COALESCE's return type stays
	// consistent — it's an INTEGER column, the other two are TEXT), else
	// the book's year_published. leading_year(...) (internal/yearparse,
	// registered internal/db/db.go) is what actually extracts a sortable
	// year out of whichever value won the fallback — it ignores any texty
	// prefix ("ca. 1685" sorts as 1685, not last) by finding the first run
	// of digits anywhere in the string, rather than the old GLOB '[0-9]*'
	// check's stricter "does the string START with a digit" test, which
	// misclassified a legitimately-dated "ca. 1685" piece as yearless.
	// Returns SQL NULL when there's no digit anywhere to find (blank, or
	// genuinely non-numeric text) — direction-invariant first clause, same
	// "blanks/non-numeric always trail" reasoning as composer above.
	"yearWritten": func(dir string) string {
		const expr = `leading_year(COALESCE(NULLIF(TRIM(p.year_written), ''), CAST(p.copyright_year AS TEXT), NULLIF(TRIM(b.year_published), '')))`
		return "(" + expr + " IS NULL) ASC, " + expr + " " + dir
	},
}

// handleSearchPieces is design doc §11's library browse/search: search-as-
// you-type text query against pieces_fts, combinable with tag/favorite/
// practiceStatus filters.
//
// Every filter here — including sheetTypeId and instrumentId, both
// book-inheritable — respects effective values (CLAUDE.md > Book-level
// soft inheritance calls this non-negotiable: a piece that only inherits
// its sheetType/instruments from its book must still be findable by them,
// the same way it's already findable by an inherited composer via the free-
// text query against pieces_fts).
//
// The free-text query itself runs through up to three tiers, each only
// attempted when every tier before it found nothing at all — never merged
// — so the common case's behavior/ranking stays completely unchanged and
// each looser tier's extra noise only ever shows up when the tighter ones
// have nothing to offer:
//  1. pieces_fts, prefix matching (sanitizeFTSQuery).
//  2. pieces_fts_trigram, substring-anywhere matching (migration 00019).
//  3. fuzzymatch(), real typo tolerance (internal/fuzzy) — a SQLite scalar
//     function, not another FTS5 table; see runFuzzyQuery below.
//
// This is why the non-free-text filters/sort/pagination below are built
// into `where`/`args` once and reused by every attempt (via runQuery/
// runFuzzyQuery) instead of being recomputed per attempt.
func (s *Server) handleSearchPieces(w http.ResponseWriter, r *http.Request) {
	s.searchPieces(w, r, false)
}

// handleCountPieces is GET /api/pieces/count: how many pieces the same
// query and filters as GET /api/pieces match, all pages together — the
// Library's "N pieces" beside its active filters. It runs the identical
// clauses and tier fallback (searchPieces with countOnly), so the total
// always agrees with the list; the list itself stays a bare array.
func (s *Server) handleCountPieces(w http.ResponseWriter, r *http.Request) {
	s.searchPieces(w, r, true)
}

// pieceCountResponse is the count endpoints' body (pieces and books).
type pieceCountResponse struct {
	Total int `json:"total"`
}

func (s *Server) searchPieces(w http.ResponseWriter, r *http.Request, countOnly bool) {
	user, ok := s.requirePermission(w, r, models.PermissionRead)
	if !ok {
		return
	}
	q := r.URL.Query()
	query := strings.TrimSpace(q.Get("query"))

	clauses, ok := buildPieceFilterClauses(w, q, user.ID)
	if !ok {
		return
	}
	// binderId: Binder Details narrows within one of the caller's binders.
	if c, present, ok := s.binderClause(w, r, q, user.ID); !ok {
		return
	} else if present {
		clauses = append(clauses, c)
	}
	var where []string
	var args []any
	for _, c := range clauses {
		where = append(where, c.where)
		args = append(args, c.args...)
	}

	// personId: Person Details' own "works" list — every piece crediting
	// this person as composer OR arranger, effective (book-inheritance-
	// aware). Composer and Arranger fall back to the book independently
	// (CLAUDE.md's Book-level inheritance note), so this checks all four
	// combinations separately rather than one shared "own OR book's"
	// clause the way sheetTypeId/instrumentId (a single field) can. Not
	// part of buildPieceFilterClauses (below) — personId isn't a Filter
	// Drawer facet, it's Person Details' own filter, so handlePieceFacets
	// has no reason to know about it.
	personID, byPerson, ok := parseIDFilter(w, q, "personId")
	if !ok {
		return
	}
	if byPerson {
		where = append(where, `(
			p.id IN (SELECT piece_id FROM piece_composers WHERE person_id = ?)
			OR (p.id NOT IN (SELECT piece_id FROM piece_composers)
				AND p.source_book_id IN (SELECT book_id FROM book_composers WHERE person_id = ?))
			OR p.id IN (SELECT piece_id FROM piece_arrangers WHERE person_id = ?)
			OR (p.id NOT IN (SELECT piece_id FROM piece_arrangers)
				AND p.source_book_id IN (SELECT book_id FROM book_arrangers WHERE person_id = ?))
		)`)
		args = append(args, personID, personID, personID, personID)
	}

	// sourceBookId: the Book Details page's pieces grid/list — every piece
	// belonging to this book. Sorted by start page ascending instead of the
	// default newest-first order below, with a tie-break: when two pieces
	// share a start page (e.g. a short reprise
	// that opens on the same page the piece before it is still finishing),
	// the 1-page one sorts first. No LIMIT/OFFSET either — a book's own
	// piece count is the natural bound, and the page renders all of them
	// at once rather than paginating. sort/dir (below) never apply here —
	// this is a structural property of the book, not a user preference, so
	// a sort param present alongside sourceBookId is simply not parsed/used.
	bookID, byBook, ok := parseIDFilter(w, q, "sourceBookId")
	if !ok {
		return
	}
	if byBook {
		where = append(where, "p.source_book_id = ?")
		args = append(args, bookID)
	}

	// Composer sort needs the piece's own book to fall back to (matching
	// repo.ResolveEffective's resolveStringField exactly — see
	// pieceSortColumns below), so the JOIN is added inside runQuery below,
	// but only when actually sorting by composer — no reason to pay the
	// join cost otherwise.
	var sortOrderBy string
	needsBookJoin := false
	if !byBook {
		sortField := q.Get("sort")
		if sortField == "" {
			sortField = "dateAdded"
		}
		needsBookJoin = sortField == "composer" || sortField == "yearWritten"
		sortOrderBy, ok = parseSort(w, q, pieceSortColumns, "dateAdded")
		if !ok {
			return
		}
	}

	// Neither sourceBookId nor personId paginate — both are naturally
	// bounded (a book's own piece count; a person's own credit count) and
	// the frontend renders either as a single full list with no "load
	// more"/infinite-scroll affordance, so a silent LIMIT 50 would just
	// drop real results off the end with no way for the user to reach
	// them — the same class of bug the Piece Library itself had before
	// infinite scroll was added there.
	limit := 50
	offset := 0
	if !byBook && !byPerson {
		if v := q.Get("limit"); v != "" {
			if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 200 {
				limit = n
			}
		}
		if v := q.Get("offset"); v != "" {
			if n, err := strconv.Atoi(v); err == nil && n >= 0 {
				offset = n
			}
		}
	}

	// runQuery executes the piece-id SELECT against one FTS table variant
	// (see this function's own doc comment for why there are two). Every
	// clause except the free-text one is identical between the primary and
	// fallback attempts, so those live in the already-built where/args
	// above and get prepended to here, not recomputed per attempt.
	// Each tier returns its page of ids and how many it matched (with
	// countOnly, only the count: every matching piece, unpaged).
	selectCols := "p.id"
	if countOnly {
		selectCols = "COUNT(*)"
	}
	runQuery := func(ftsTable string, sanitize func(string) string) ([]int64, int, error) {
		sqlStr := `SELECT ` + selectCols + ` FROM pieces p`
		var qWhere []string
		var qArgs []any
		if query != "" {
			sqlStr += ` JOIN ` + ftsTable + ` ON ` + ftsTable + `.piece_id = p.id`
			qWhere = append(qWhere, ftsTable+` MATCH ?`)
			qArgs = append(qArgs, sanitize(query))
		}
		if needsBookJoin {
			sqlStr += ` LEFT JOIN books b ON b.id = p.source_book_id`
		}
		qWhere = append(qWhere, where...)
		qArgs = append(qArgs, args...)
		if len(qWhere) > 0 {
			sqlStr += " WHERE " + strings.Join(qWhere, " AND ")
		}
		if countOnly {
			var n int
			err := s.DB.QueryRowContext(r.Context(), sqlStr, qArgs...).Scan(&n)
			return nil, n, err
		}

		if byBook {
			sqlStr += " ORDER BY p.source_page_start IS NULL, p.source_page_start ASC, (p.page_count = 1) DESC"
		} else if byPerson {
			// Same sortOrderBy the paginated case below uses, just with no
			// LIMIT/OFFSET — see this function's own comment on why personId
			// doesn't paginate.
			sqlStr += " ORDER BY " + sortOrderBy + ", p.id DESC"
		} else {
			// , p.id DESC: a deterministic secondary tie-break — without it,
			// rows with equal primary sort values (two identically-titled
			// pieces, two blank composers) have no guaranteed stable order,
			// which can skip or duplicate rows across LIMIT/OFFSET page
			// boundaries as infinite scroll fires further requests.
			sqlStr += " ORDER BY " + sortOrderBy + ", p.id DESC LIMIT ? OFFSET ?"
			qArgs = append(qArgs, limit, offset)
		}

		rows, err := s.DB.QueryContext(r.Context(), sqlStr, qArgs...)
		if err != nil {
			return nil, 0, err
		}
		defer rows.Close()
		var ids []int64
		for rows.Next() {
			var id int64
			if err := rows.Scan(&id); err != nil {
				return nil, 0, err
			}
			ids = append(ids, id)
		}
		return ids, len(ids), rows.Err()
	}

	// runFuzzyQuery is the third and last tier — real typo tolerance
	// (internal/fuzzy, CLAUDE.md > Search), not just substring matching.
	// Its shape genuinely differs from runQuery above (no MATCH, no second
	// FTS table — fuzzymatch() is a plain WHERE predicate against
	// pieces_fts's own already-denormalized title/composer/arranger
	// columns, real SQLite scalar function registered in internal/db),
	// so it's its own closure rather than a third case forced into
	// runQuery's shape. Still shares where/args/needsBookJoin/byBook/
	// sortOrderBy/limit/offset from the outer scope exactly like runQuery
	// does — every filter/sort/pagination behaves identically across all
	// three tiers. Sort order is still the user's chosen sort field, same
	// as the trigram tier — this tier doesn't rank by fuzzy distance, for
	// the same "don't add a fourth kind of ordering behavior" consistency
	// reasoning that already applies to the trigram tier not ranking by
	// bm25.
	runFuzzyQuery := func() ([]int64, int, error) {
		// Not a MATCH query, so the query doesn't go through
		// sanitizeFTSQuery: both sides are folded instead (searchfold —
		// accents, case, apostrophes, "&" as "and"), the index's text by
		// search_fold.
		fuzzyQuery := searchfold.Fold(query)
		sqlStr := `SELECT ` + selectCols + ` FROM pieces p JOIN pieces_fts ON pieces_fts.piece_id = p.id`
		if needsBookJoin {
			sqlStr += ` LEFT JOIN books b ON b.id = p.source_book_id`
		}
		// Title, composer, arranger and book title as one text, so a search
		// of several words may find them across the four (fuzzy.Matches:
		// every word near one in the text, in any order), folded like the
		// query.
		qWhere := []string{pieceFuzzyMatchSQL}
		qArgs := []any{fuzzyQuery}
		qWhere = append(qWhere, where...)
		qArgs = append(qArgs, args...)
		sqlStr += " WHERE " + strings.Join(qWhere, " AND ")
		if countOnly {
			var n int
			err := s.DB.QueryRowContext(r.Context(), sqlStr, qArgs...).Scan(&n)
			return nil, n, err
		}

		if byBook {
			sqlStr += " ORDER BY p.source_page_start IS NULL, p.source_page_start ASC, (p.page_count = 1) DESC"
		} else if byPerson {
			sqlStr += " ORDER BY " + sortOrderBy + ", p.id DESC"
		} else {
			sqlStr += " ORDER BY " + sortOrderBy + ", p.id DESC LIMIT ? OFFSET ?"
			qArgs = append(qArgs, limit, offset)
		}

		rows, err := s.DB.QueryContext(r.Context(), sqlStr, qArgs...)
		if err != nil {
			return nil, 0, err
		}
		defer rows.Close()
		var ids []int64
		for rows.Next() {
			var id int64
			if err := rows.Scan(&id); err != nil {
				return nil, 0, err
			}
			ids = append(ids, id)
		}
		return ids, len(ids), rows.Err()
	}

	ids, matched, err := runQuery("pieces_fts", sanitizeFTSQuery)
	if err != nil {
		s.writeError(w, err)
		return
	}

	// Trigram fallback: only when the primary (prefix) query text
	// genuinely found nothing — see this function's own doc comment for
	// why this isn't merged with the primary result instead.
	if matched == 0 && query != "" {
		ids, matched, err = runQuery("pieces_fts_trigram", sanitizeTrigramFTSQuery)
		if err != nil {
			s.writeError(w, err)
			return
		}
	}

	// Fuzzy fallback: only when *both* prior tiers found nothing — same
	// "don't change common-case behavior" reasoning as the trigram
	// fallback above, one step further out.
	if matched == 0 && query != "" {
		ids, matched, err = runFuzzyQuery()
		if err != nil {
			s.writeError(w, err)
			return
		}
	}

	if countOnly {
		api.WriteData(w, http.StatusOK, pieceCountResponse{Total: matched})
		return
	}

	results := make([]*api.PieceResponse, 0, len(ids))
	for _, id := range ids {
		p, err := repo.GetPieceByID(r.Context(), s.DB, id)
		if err != nil {
			s.writeError(w, err)
			return
		}
		resp, err := api.BuildPieceResponse(r.Context(), s.DB, p, s.Cfg.CopyrightRegion(), user.ID)
		if err != nil {
			s.writeError(w, err)
			return
		}
		results = append(results, resp)
	}

	api.WriteData(w, http.StatusOK, results)
}

// pieceFuzzyMatchSQL is the typo tier's predicate (searchPieces' runFuzzyQuery,
// and a smart binder's saved search): the piece's title, composer, arranger
// and book title as one folded text, matched against the folded query (its
// one argument, searchfold.Fold(query)), with pieces_fts joined.
const pieceFuzzyMatchSQL = `fuzzymatch(search_fold(COALESCE(pieces_fts.title, '') || ' ' || COALESCE(pieces_fts.composer, '') || ' ' || COALESCE(pieces_fts.arranger, '') || ' ' || COALESCE(pieces_fts.book_title, '')), ?)`

// parseIDFilter reads an optional int64 query param, writing a 400
// response itself on a malformed value. The three-value return
// (id, present, ok) lets callers write `if id, present, ok := ...; !ok {
// return } else if present { ... }` instead of repeating the parse-and-
// error-response block per filter.
func parseIDFilter(w http.ResponseWriter, q url.Values, param string) (id int64, present, ok bool) {
	v := q.Get(param)
	if v == "" {
		return 0, false, true
	}
	id, err := strconv.ParseInt(v, 10, 64)
	if err != nil {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid "+param)
		return 0, false, false
	}
	return id, true, true
}

// parseIDListFilter is parseIDFilter's multi-value counterpart, for the
// Filter Drawer's real multi-select facets (Key/Instrument/SheetType/
// UserTag on pieces, SheetType/Instrument on books) — comma-separated,
// same convention as the pre-existing practiceStatus filter. An empty
// segment (a stray comma) is rejected the same as any other malformed
// value, rather than silently skipped.
func parseIDListFilter(w http.ResponseWriter, q url.Values, param string) (ids []int64, present, ok bool) {
	v := q.Get(param)
	if v == "" {
		return nil, false, true
	}
	parts := strings.Split(v, ",")
	ids = make([]int64, 0, len(parts))
	for _, part := range parts {
		id, err := strconv.ParseInt(strings.TrimSpace(part), 10, 64)
		if err != nil {
			api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid "+param)
			return nil, false, false
		}
		ids = append(ids, id)
	}
	return ids, true, true
}

// namedClause is one Filter Drawer facet's own WHERE fragment + its bound
// args, tagged with the query-param name it came from. buildPieceFilterClauses
// (below) returns these instead of the flat where []string/args []any pair
// handleSearchPieces builds directly for personId/sourceBookId, specifically
// so handlePieceFacets can compose "every active filter except this one
// dimension's own" per facet — see combineClauses.
//
// An exclude* param (e.g. excludeKeyId) generates a *second* namedClause
// carrying the exact same `name` as its include sibling (e.g. "keyId"),
// not a distinct name — combineClauses's single-string `exclude` skip
// param then drops both together when a facet computes its own count,
// which is exactly what the faceted-search "never self-narrow" rule
// wants: a value's displayed count reflects every OTHER active filter,
// regardless of whether this dimension's own current selection includes,
// excludes, or leaves it neutral. Both can also be present simultaneously
// (e.g. practiceStatus=Learning excludePracticeStatus=Stalled) and simply
// AND together like any two clauses — the frontend's own tri-state model
// never puts the same single value in both lists at once, but nothing here
// depends on that.
type namedClause struct {
	name  string
	where string
	args  []any
}

// negateClause wraps an include fragment's exact WHERE text (reusing its
// args unchanged) into its exclude counterpart. COALESCE(...,0), not a bare
// NOT(...) — several fragments below (sheetTypeId/instrumentId/
// hasImslpNumber) are an inheritance-aware `x IN (ids) OR (x IS NULL AND
// ...)` shape, and when the leading `x IN (ids)` half is evaluated against
// a NULL column it yields SQL NULL, not FALSE — so `NULL OR FALSE` is
// itself NULL, and a bare `NOT (...)` of that is NULL too, which a WHERE
// clause treats as no-match. That silently drops a piece with no own value
// and a book whose value doesn't match either from an *exclude* result,
// even though it plainly doesn't carry the excluded value. COALESCE forces
// that indeterminate case to a definite FALSE before negating, so it
// correctly reads as "doesn't have it" → matches the exclude filter. Simple
// clauses (keyId, favorite, bookless, ...) never actually hit this — they
// only ever resolve to a real TRUE/FALSE — so the wrapper is a no-op there,
// applied uniformly rather than hand-verified per clause.
func negateClause(where string) string {
	return "NOT COALESCE((" + where + "), 0)"
}

// idListClause builds one namedClause (or its exclude counterpart, via
// negateClause) for a simple "the piece's id appears in this join-table
// subquery" facet — keyId's own shape (userTagId has its own, userTagClause), no book-inheritance
// fallback to worry about.
func idListClause(name, subqueryTable, subqueryCol string, ids []int64, excl bool) namedClause {
	where := "p.id IN (SELECT piece_id FROM " + subqueryTable + " WHERE " + subqueryCol + " IN (" + sqlPlaceholders(len(ids)) + "))"
	if excl {
		where = negateClause(where)
	}
	return namedClause{name: name, where: where, args: idsToArgs(ids)}
}

// userTagClause matches a piece carrying any of these tags, its own or its
// book's (migration 00044: a book's tags are added to its pieces', never
// replacing them). Tag ids are already private to their owner, so the ids
// scope it to the caller. Excluding goes through negateClause: a bookless
// piece's `source_book_id IN (...)` is NULL, which COALESCE makes false.
func userTagClause(ids []int64, excl bool) namedClause {
	ph := sqlPlaceholders(len(ids))
	where := "(p.id IN (SELECT piece_id FROM piece_user_tags WHERE tag_id IN (" + ph + "))" +
		" OR p.source_book_id IN (SELECT book_id FROM book_user_tags WHERE tag_id IN (" + ph + ")))"
	if excl {
		where = negateClause(where)
	}
	return namedClause{name: "userTagId", where: where, args: append(idsToArgs(ids), idsToArgs(ids)...)}
}

// shownPagesSQL is a piece's shown pages: the pages the Sheet Viewer shows,
// those Manage Pages skips left out (never fewer than 1, like
// models.Piece.ShownRange). The Pages filter counts these rather than the
// file's pages — a deliberate exception to the file count used everywhere
// but the viewer and setlist totals, since "how long is it" is the point.
const shownPagesSQL = "MAX(1, p.page_count - p.skip_start - p.skip_end)"

// pagesTop is the Pages filter's top stop ("12+"): its counts group every
// piece of that many shown pages or more together.
const pagesTop = 12

// buildPieceFilterClauses parses the Piece Filter Drawer's own filter query
// params — keyId/sheetTypeId/instrumentId/userTagId/favorite/
// practiceStatus/bookless/hasImslpNumber, plus each one's exclude*
// counterpart (excludeKeyId/excludeSheetTypeId/excludeInstrumentId/
// excludeUserTagId/excludePracticeStatus — the Filter Drawer's segmented
// exclude/neutral/include control) — into one
// namedClause per active filter. Shared by handleSearchPieces (which
// flattens every clause into one WHERE exactly as it did before this
// existed) and handlePieceFacets (which needs "every active filter except
// this dimension's own" per facet — the standard multi-select faceted-
// search rule: a facet value's own displayed count reflects what checking
// it would add on top of every OTHER active filter/search, not a count
// that self-narrows against its own current selection — an include and its
// sibling exclude clause share one `name` for exactly this reason, see
// namedClause's own comment). Deliberately excludes personId/sourceBookId —
// neither is a Filter Drawer facet (personId is Person Details' own
// works-list filter, sourceBookId is Book Details' pieces list), so
// handleSearchPieces still parses those two separately, unchanged.
// userID (multi-user support, migration 00025) scopes the favorite and
// practiceStatus filters — both moved off Piece into per-user tables, so
// "favorite" now genuinely means "favorited by the calling user", not a
// single shared column.
func buildPieceFilterClauses(w http.ResponseWriter, q url.Values, userID int64) (clauses []namedClause, ok bool) {
	if ids, present, ok := parseIDListFilter(w, q, "keyId"); !ok {
		return nil, false
	} else if present {
		clauses = append(clauses, idListClause("keyId", "piece_keys", "key_id", ids, false))
	}
	if ids, present, ok := parseIDListFilter(w, q, "excludeKeyId"); !ok {
		return nil, false
	} else if present {
		clauses = append(clauses, idListClause("keyId", "piece_keys", "key_id", ids, true))
	}

	if ids, present, ok := parseIDListFilter(w, q, "sheetTypeId"); !ok {
		return nil, false
	} else if present {
		clauses = append(clauses, sheetTypeClause(ids, false))
	}
	if ids, present, ok := parseIDListFilter(w, q, "excludeSheetTypeId"); !ok {
		return nil, false
	} else if present {
		clauses = append(clauses, sheetTypeClause(ids, true))
	}

	if ids, present, ok := parseIDListFilter(w, q, "instrumentId"); !ok {
		return nil, false
	} else if present {
		clauses = append(clauses, instrumentClause(ids, false))
	}
	if ids, present, ok := parseIDListFilter(w, q, "excludeInstrumentId"); !ok {
		return nil, false
	} else if present {
		clauses = append(clauses, instrumentClause(ids, true))
	}

	if ids, present, ok := parseIDListFilter(w, q, "userTagId"); !ok {
		return nil, false
	} else if present {
		clauses = append(clauses, userTagClause(ids, false))
	}
	if ids, present, ok := parseIDListFilter(w, q, "excludeUserTagId"); !ok {
		return nil, false
	} else if present {
		clauses = append(clauses, userTagClause(ids, true))
	}

	// favorite: genuinely tri-state on the wire (true → must be favorite,
	// false → must NOT be favorite, absent → no constraint). Migration
	// 00025 moved favorite off Piece into piece_favorites (per-user), so
	// this is now a join-table membership check scoped to userID — same
	// shape idListClause already uses for keyId/userTagId — rather than a
	// plain `p.favorite = ?` column comparison.
	if v := q.Get("favorite"); v != "" {
		fav, err := strconv.ParseBool(v)
		if err != nil {
			api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid favorite")
			return nil, false
		}
		clauses = append(clauses, favoriteClause(userID, fav))
	}

	// practiceStatus: comma-separated for an OR match against several
	// statuses at once — the Filter Drawer's own multi-select is the only
	// remaining caller of this by *name* (the sidebar's three fixed views
	// switched to practiceStatusSlot below, precisely because a name-based
	// match breaks the moment the status is renamed). excludePracticeStatus
	// is the same list, negated — both can be present at once (e.g.
	// practiceStatus=Learning excludePracticeStatus=Stalled), which simply
	// ANDs the two conditions like any other pair of clauses.
	if clause, present, ok := practiceStatusClause(w, q, "practiceStatus", false, userID); !ok {
		return nil, false
	} else if present {
		clauses = append(clauses, clause)
	}
	if clause, present, ok := practiceStatusClause(w, q, "excludePracticeStatus", true, userID); !ok {
		return nil, false
	} else if present {
		clauses = append(clauses, clause)
	}

	// practiceStatusSlot: the sidebar's fixed Want to Learn/Currently
	// Practicing/Learned views — renaming a status in User Settings must not
	// break these. Matches practice_statuses.sidebar_slot
	// (migration 00026) instead of the live name — set once when a status is
	// seeded, untouched by RenamePracticeStatus, so a rename never affects
	// which pieces these three views show. "practicing" naturally OR-matches
	// both Learning and Stalled, since both rows carry that slot — no
	// separate multi-value handling needed the way the name-based
	// practiceStatus param has. Shares practiceStatusClause's own "practiceStatus"
	// namedClause name (self-narrowing/facet-skip purposes) even though nothing
	// currently uses both params in the same request — the Filter Drawer's own
	// Practice Status row is always hidden on these three pages.
	if clause, present, ok := practiceStatusSlotClause(w, q, userID); !ok {
		return nil, false
	} else if present {
		clauses = append(clauses, clause)
	}

	// minPages/maxPages: the Pages filter, a range of shown pages (see
	// shownPagesSQL), either end optional. One clause name for both, so
	// its facet skips the whole range.
	for _, end := range []struct{ param, op string }{{"minPages", ">="}, {"maxPages", "<="}} {
		v := q.Get(end.param)
		if v == "" {
			continue
		}
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, end.param+" must be a whole number of pages, at least 1")
			return nil, false
		}
		clauses = append(clauses, namedClause{name: "pages", where: shownPagesSQL + " " + end.op + " ?", args: []any{n}})
	}

	// bookless: pieces with no sourceBookId at all (design doc §3/§5 — a
	// piece with no book is a normal, first-class case, e.g. a single
	// downloaded score). Genuinely tri-state — true → bookless only,
	// false → book-having only, absent → no constraint. IS NULL/IS NOT
	// NULL are already exact complements
	// (no NULL-propagation risk the way a bare column IN(...) check has),
	// so no negateClause wrapper is needed here.
	if v := q.Get("bookless"); v != "" {
		bookless, err := strconv.ParseBool(v)
		if err != nil {
			api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid bookless")
			return nil, false
		}
		where := "p.source_book_id IS NULL"
		if !bookless {
			where = "p.source_book_id IS NOT NULL"
		}
		clauses = append(clauses, namedClause{name: "bookless", where: where})
	}

	// hasImslpNumber: pieces with a non-blank *effective* IMSLP number —
	// own value if set, else the book's (same inheritance-aware "own OR
	// book's" shape sheetTypeId/instrumentId use above, but testing
	// presence/non-blankness rather than a specific id match; NULLIF(TRIM(
	// ...), '') IS NOT NULL is this file's own established non-blank test,
	// matching the composer sort expression above and resolveStringField's
	// isBlank check). Genuinely tri-state.
	if v := q.Get("hasImslpNumber"); v != "" {
		has, err := strconv.ParseBool(v)
		if err != nil {
			api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid hasImslpNumber")
			return nil, false
		}
		clauses = append(clauses, hasImslpClause(has))
	}

	// hasAnnotations: pieces the caller has marked in the Sheet Viewer
	// (piece_annotations, migration 00035) or written notes on (Edit Piece's
	// notes, the viewer's Info) — each account's own, so scoped to userID
	// like favorite. Genuinely tri-state.
	if v := q.Get("hasAnnotations"); v != "" {
		has, err := strconv.ParseBool(v)
		if err != nil {
			api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid hasAnnotations")
			return nil, false
		}
		clauses = append(clauses, hasAnnotationsClause(userID, has))
	}

	return clauses, true
}

// sheetTypeClause/instrumentClause factor out the two book-inheritance-aware
// "own value, else the book's" fragments buildPieceFilterClauses needs
// twice each (once for the include param, once for exclude) — negateClause,
// not a hand-written negation, since the leading bare `p.sheet_type_id IN
// (...)`/piece_instruments membership check can evaluate to SQL NULL rather
// than FALSE when that column is itself NULL (see negateClause's own
// comment for why that matters here specifically).
func sheetTypeClause(ids []int64, excl bool) namedClause {
	ph := sqlPlaceholders(len(ids))
	var args []any
	args = append(args, idsToArgs(ids)...)
	args = append(args, idsToArgs(ids)...)
	where := `(p.sheet_type_id IN (` + ph + `) OR (p.sheet_type_id IS NULL AND p.source_book_id IN (
		SELECT id FROM books WHERE sheet_type_id IN (` + ph + `)
	)))`
	if excl {
		where = negateClause(where)
	}
	return namedClause{name: "sheetTypeId", where: where, args: args}
}

func instrumentClause(ids []int64, excl bool) namedClause {
	ph := sqlPlaceholders(len(ids))
	var args []any
	args = append(args, idsToArgs(ids)...)
	args = append(args, idsToArgs(ids)...)
	where := `(p.id IN (SELECT piece_id FROM piece_instruments WHERE instrument_id IN (` + ph + `))
		OR (p.id NOT IN (SELECT piece_id FROM piece_instruments)
			AND p.source_book_id IN (SELECT book_id FROM book_instruments WHERE instrument_id IN (` + ph + `))))`
	if excl {
		where = negateClause(where)
	}
	return namedClause{name: "instrumentId", where: where, args: args}
}

func hasImslpClause(has bool) namedClause {
	where := `(NULLIF(TRIM(p.imslp_number), '') IS NOT NULL OR (NULLIF(TRIM(p.imslp_number), '') IS NULL AND p.source_book_id IN (
		SELECT id FROM books WHERE NULLIF(TRIM(imslp_number), '') IS NOT NULL
	)))`
	if !has {
		where = negateClause(where)
	}
	return namedClause{name: "hasImslpNumber", where: where}
}

// annotatedPiecesCondition matches the pieces a user has annotated: any
// marks (a row is only kept for a page with marks) or non-blank notes. Its
// two `?` are both the user id (annotatedPiecesArgs).
const annotatedPiecesCondition = `(p.id IN (SELECT piece_id FROM piece_annotations WHERE user_id = ?)
	OR p.id IN (SELECT piece_id FROM piece_user_notes WHERE user_id = ? AND NULLIF(TRIM(notes), '') IS NOT NULL))`

func annotatedPiecesArgs(userID int64) []any { return []any{userID, userID} }

func hasAnnotationsClause(userID int64, has bool) namedClause {
	where := annotatedPiecesCondition
	if !has {
		where = negateClause(where)
	}
	return namedClause{name: "hasAnnotations", where: where, args: annotatedPiecesArgs(userID)}
}

// favoriteClause is the join-table-membership counterpart to idListClause,
// scoped to a single userID rather than a set of ids — favorite became
// per-user (piece_favorites, migration 00025), so this is "does a
// (userID, piece) row exist" rather than a plain column comparison.
func favoriteClause(userID int64, fav bool) namedClause {
	where := "p.id IN (SELECT piece_id FROM piece_favorites WHERE user_id = ?)"
	if !fav {
		where = negateClause(where)
	}
	return namedClause{name: "favorite", where: where, args: []any{userID}}
}

// practiceStatusClause parses one comma-separated status-list param
// (practiceStatus or its excludePracticeStatus sibling) into a namedClause,
// both sharing the "practiceStatus" name so a facet's own count skips both
// together (see buildPieceFilterClauses's own comment). Scoped to userID
// (migration 00025: practice status is now a per-user practice_statuses
// row, not a fixed CHECK-constrained column) — matches by status *name*
// within that user's own set, same as before on the wire, just resolved via
// a join instead of a plain column IN check.
func practiceStatusClause(w http.ResponseWriter, q url.Values, param string, excl bool, userID int64) (clause namedClause, present, ok bool) {
	v := q.Get(param)
	if v == "" {
		return namedClause{}, false, true
	}
	statuses := strings.Split(v, ",")
	placeholders := make([]string, len(statuses))
	args := make([]any, 0, len(statuses)+1)
	args = append(args, userID)
	for i, status := range statuses {
		placeholders[i] = "?"
		args = append(args, strings.TrimSpace(status))
	}
	where := `p.id IN (
		SELECT pps.piece_id FROM piece_practice_status pps
		JOIN practice_statuses ps ON ps.id = pps.status_id
		WHERE pps.user_id = ? AND ps.name IN (` + strings.Join(placeholders, ",") + `)
	)`
	if excl {
		where = negateClause(where)
	}
	return namedClause{name: "practiceStatus", where: where, args: args}, true, true
}

// practiceStatusSlotClause is the sidebar's own rename-proof counterpart to
// practiceStatusClause above — see buildPieceFilterClauses's own comment on
// why this exists. Single-value, not comma-separated: unlike the name-based
// param (which needs a multi-value list because names are arbitrary and
// user-chosen), the three valid slots already fully enumerate the sidebar's
// fixed views, and "practicing" already covers both Learning/Stalled server-
// side via the join, with no equivalent multi-value request needed.
func practiceStatusSlotClause(w http.ResponseWriter, q url.Values, userID int64) (clause namedClause, present, ok bool) {
	slot := q.Get("practiceStatusSlot")
	if slot == "" {
		return namedClause{}, false, true
	}
	switch slot {
	case "want_to_learn", "practicing", "learned":
	default:
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid practiceStatusSlot")
		return namedClause{}, false, false
	}
	where := `p.id IN (
		SELECT pps.piece_id FROM piece_practice_status pps
		JOIN practice_statuses ps ON ps.id = pps.status_id
		WHERE pps.user_id = ? AND ps.sidebar_slot = ?
	)`
	return namedClause{name: "practiceStatus", where: where, args: []any{userID, slot}}, true, true
}

// combineClauses ANDs together every namedClause except the one matching
// `exclude` (pass "" to include everything) — handlePieceFacets's own
// per-dimension "every other active filter" composition.
func combineClauses(clauses []namedClause, exclude string) (where string, args []any) {
	var parts []string
	for _, c := range clauses {
		if c.name == exclude {
			continue
		}
		parts = append(parts, c.where)
		args = append(args, c.args...)
	}
	return strings.Join(parts, " AND "), args
}

// sqlPlaceholders builds "?,?,...,?" for an IN clause of n values.
func sqlPlaceholders(n int) string {
	return strings.TrimSuffix(strings.Repeat("?,", n), ",")
}

// idsToArgs widens []int64 to []any so it can be spread into a QueryContext
// args slice alongside other parameter types.
func idsToArgs(ids []int64) []any {
	args := make([]any, len(ids))
	for i, id := range ids {
		args[i] = id
	}
	return args
}

// quoteFTSToken wraps a single whitespace-separated token as a safe,
// literal FTS5 phrase — FTS5's default query syntax treats hyphens,
// colons, and unmatched quotes as operators (column filters, NOT,
// unterminated strings) rather than literal text, so an ordinary search
// like "F-sharp" or a partial title containing a quote mark would
// otherwise throw a SQL error instead of returning results. Embedded
// quotes are doubled, FTS5's own escaping rule.
func quoteFTSToken(f string) string {
	return `"` + strings.ReplaceAll(f, `"`, `""`) + `"`
}

// sanitizeFTSQuery turns free user input into a safe, prefix-matching
// pieces_fts MATCH query. Each whitespace-separated token becomes its own
// quoted phrase (quoteFTSToken), joined with AND — "every one of these
// terms, any order" search-box behavior — with a trailing `*` on each:
// FTS5's phrase-prefix syntax, valid on a single-token "phrase" the same as
// a multi-token one, so a still-being-typed word matches ("andan" finds
// "Andantino"/"Andante sostenuto"), not just a complete one.
//
// This is prefix matching only — a query has to match some word's actual
// start. handleSearchPieces retries via sanitizeTrigramFTSQuery/
// pieces_fts_trigram (migration 00019) when this finds nothing, covering a
// mid-word fragment ("crack" finding "Nutcracker") that isn't a prefix of
// anything. Neither tier is fuzzy/typo-tolerant matching — a misspelled
// letter still won't match either way — that's the third tier,
// runFuzzyQuery below (internal/fuzzy).
//
// repo.NormalizeAmpersand runs first so "&" and "and" are interchangeable
// in either direction — pieces_fts's own indexed content gets the identical
// normalization at write time (repo.ResyncSearchIndex), so a query for
// "Rodgers and Hammerstein" finds data stored as "Rodgers & Hammerstein"
// and vice versa.
func sanitizeFTSQuery(query string) string {
	fields := strings.Fields(repo.NormalizeAmpersand(query))
	if len(fields) == 0 {
		return ""
	}
	quoted := make([]string, len(fields))
	for i, f := range fields {
		quoted[i] = quoteFTSToken(f) + `*`
	}
	return strings.Join(quoted, " AND ")
}

// sanitizeTrigramFTSQuery is sanitizeFTSQuery's counterpart for
// pieces_fts_trigram — same safe-quoting, no trailing `*`: trigram's own
// tokenizer already matches a token anywhere inside a word (that's the
// point of the fallback), so the prefix operator doesn't add anything and
// isn't needed. A token shorter than 3 characters (trigram's own minimum)
// simply matches nothing rather than erroring — verified against this
// project's actual pinned driver before relying on it, not assumed from
// SQLite's docs alone.
func sanitizeTrigramFTSQuery(query string) string {
	fields := strings.Fields(repo.NormalizeAmpersand(query))
	if len(fields) == 0 {
		return ""
	}
	quoted := make([]string, len(fields))
	for i, f := range fields {
		quoted[i] = quoteFTSToken(f)
	}
	return strings.Join(quoted, " AND ")
}
