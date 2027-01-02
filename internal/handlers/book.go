package handlers

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"image"
	_ "image/gif"  // format registration for image.DecodeConfig — handleUploadBookCover
	_ "image/jpeg" // format registration for image.DecodeConfig — handleUploadBookCover
	_ "image/png"  // format registration for image.DecodeConfig — handleUploadBookCover
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/jpcranford/sonneck/internal/api"
	"github.com/jpcranford/sonneck/internal/models"
	"github.com/jpcranford/sonneck/internal/repo"
	"github.com/jpcranford/sonneck/internal/storage"
	_ "golang.org/x/image/webp" // format registration for image.DecodeConfig — WebP covers/portraits
)

var (
	isbnPrefixPattern   = regexp.MustCompile(`(?i)^\s*isbn[\s:#-]*`)
	isbnNonDigitPattern = regexp.MustCompile(`[^0-9Xx]`)
)

// normalizeISBN strips a redundant "ISBN" label (same separator set as
// citation.go's stripImslpPrefix — space/colon/hash/dash, any case) plus any
// other punctuation/whitespace a user might have typed (e.g. a
// pre-hyphenated "978-1-56619-909-4"), leaving only digits and a possible
// trailing check-digit "X" (ISBN-10, uppercased).
//
// Unlike imslpNumber — which only ever gets its label stripped client-side,
// needing citation.go's own defensive stripImslpPrefix for legacy data at
// render time — this runs server-side on every write. Nothing downstream
// (citation formatting, the frontend's hyphenation display) ever needs to
// re-normalize what's already stored: migration 00017 did the same cleanup
// for data that predates this column existing at all, so isbn is guaranteed
// clean everywhere it's read, without a citation-time defensive step.
func normalizeISBN(raw *string) *string {
	if raw == nil {
		return nil
	}
	stripped := isbnPrefixPattern.ReplaceAllString(*raw, "")
	digits := strings.ToUpper(isbnNonDigitPattern.ReplaceAllString(stripped, ""))
	return &digits
}

// handleUploadBook is the import wizard's step 1 (design doc §5): upload
// the book PDF, dedupe on hash match, render nothing yet (thumbnails are
// rendered on demand per-page — see handleBookPageThumbnail). Requires both
// `edit` and `upload`: `edit` covers "adds
// real library metadata" (same permission handleCreateBookManual/
// handleCreatePerson need), `upload` covers "accepts a file"; uploading and
// splitting a book file needs both, not either alone.
func (s *Server) handleUploadBook(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionEdit)
	if !ok {
		return
	}
	if _, ok := s.requirePermission(w, r, models.PermissionUpload); !ok {
		return
	}
	file, header, ok := requireMultipartFile(w, r)
	if !ok {
		return
	}
	defer file.Close()

	stagingDir := filepath.Join(s.Cfg.DataDir, "library", "books")
	tempPath, hash, pageCount, ok := s.stageUpload(w, r, stagingDir, file)
	if !ok {
		return
	}

	existing, err := repo.GetBookByHash(r.Context(), s.DB, hash)
	if err != nil && !errors.Is(err, repo.ErrNotFound) {
		s.writeError(w, err)
		return
	}
	if existing != nil {
		os.Remove(tempPath)
		resp, err := api.BuildBookResponse(r.Context(), s.DB, existing, user.ID)
		if err != nil {
			s.writeError(w, err)
			return
		}
		pieces, err := repo.CountPiecesForBook(r.Context(), s.DB, existing.ID)
		if err != nil {
			s.writeError(w, err)
			return
		}
		// A book with pieces is finished and in the library: the app opens
		// it. One without is an upload that was never imported, which the
		// wizard picks up again, so it needs its pages drawn.
		if pieces == 0 {
			s.drawBookPagesAhead(existing.ID, pageCount)
		}
		api.WriteData(w, http.StatusOK, map[string]any{"book": resp, "pageCount": pageCount, "imported": pieces > 0})
		return
	}

	finalPath := storage.BookPath(s.Cfg.DataDir, hash)
	if err := storage.MoveIntoPlace(tempPath, finalPath); err != nil {
		s.writeError(w, err)
		return
	}

	var resp *api.BookResponse
	err = s.withTx(r.Context(), func(tx *sql.Tx) error {
		b := &models.Book{
			BookTitle:        defaultTitleFromFilename(header.Filename),
			ImslpNumber:      detectImslpNumber(header.Filename),
			OriginalFilename: &header.Filename,
			FilePath:         &finalPath,
			FileHash:         &hash,
		}
		id, err := repo.CreateBook(r.Context(), tx, b)
		if err != nil {
			return err
		}

		// Re-fetch rather than reusing b: CreateBook doesn't populate
		// DB-assigned defaults (importedAt) back onto it.
		created, err := repo.GetBookByID(r.Context(), tx, id)
		if err != nil {
			return err
		}
		resp, err = api.BuildBookResponse(r.Context(), tx, created, user.ID)
		return err
	})
	if err != nil {
		s.writeError(w, err)
		return
	}

	s.drawBookPagesAhead(resp.ID, pageCount)
	api.WriteData(w, http.StatusCreated, map[string]any{"book": resp, "pageCount": pageCount, "imported": false})
}

// handleCreateBookManual is the Books library view's "New Book" button —
// distinct from handleUploadBook above, which always requires a real PDF.
// The resulting Book has no file (migration 00014) and, since nothing can
// attach a Piece to a book with no original PDF to split, no path to ever
// gaining one either — it exists purely as a placeholder record a user can
// fill in ahead of actually having the sheet music. Requires `edit`, not
// `upload`: this never touches a file, so
// the permission it needs is the same "adds real library metadata" one
// handleCreatePerson already uses, not the file-accepting one
// handleUploadBook (above) needs on top of that same `edit` requirement.
func (s *Server) handleCreateBookManual(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionEdit)
	if !ok {
		return
	}
	var req api.BookCreateRequest
	if err := decodeJSON(r, &req); err != nil {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid request body: "+err.Error())
		return
	}

	var resp *api.BookResponse
	err := s.withTx(r.Context(), func(tx *sql.Tx) error {
		b := &models.Book{
			BookTitle:     req.BookTitle,
			Publisher:     req.Publisher,
			YearPublished: req.YearPublished,
		}

		composerIDs, err := resolveTagNames(r.Context(), tx, repo.FindOrCreatePerson, req.Composers, "composers")
		if err != nil {
			return err
		}
		b.ComposerIDs = composerIDs
		arrangerIDs, err := resolveTagNames(r.Context(), tx, repo.FindOrCreatePerson, req.Arrangers, "arrangers")
		if err != nil {
			return err
		}
		b.ArrangerIDs = arrangerIDs

		if errs := api.ValidateBook(b); len(errs) > 0 {
			return errs
		}

		id, err := repo.CreateBook(r.Context(), tx, b)
		if err != nil {
			return err
		}
		if err := repo.SetBookComposers(r.Context(), tx, id, b.ComposerIDs); err != nil {
			return err
		}
		if err := repo.SetBookArrangers(r.Context(), tx, id, b.ArrangerIDs); err != nil {
			return err
		}

		// Re-fetch rather than reusing b: CreateBook doesn't populate
		// DB-assigned defaults (importedAt) back onto it.
		created, err := repo.GetBookByID(r.Context(), tx, id)
		if err != nil {
			return err
		}
		resp, err = api.BuildBookResponse(r.Context(), tx, created, user.ID)
		return err
	})
	if err != nil {
		s.writeError(w, err)
		return
	}

	api.WriteData(w, http.StatusCreated, resp)
}

// bookSortColumns: composer/title need no book-inheritance handling (books
// are the top of the hierarchy — see handleListBooks's own doc comment).
// title strips a leading "A"/"An"/"The" via titleSortColumn (internal/
// handlers/sort.go, shared with pieceSortColumns) — the usual library-
// catalog sort convention. yearPublished is TEXT, not INTEGER (free text,
// e.g. "ca. 1708-1711"), so a naive ORDER BY would sort lexicographically —
// leading_year(...) (internal/yearparse, registered internal/db/db.go)
// extracts the first run of digits anywhere in the string as the actual
// sort key, so a texty prefix ("ca. 1685") sorts by 1685 instead of
// trailing as if the book had no year at all — the whole first clause is
// direction-invariant (always ASC) so a book with no digits anywhere in
// its year (blank, or genuinely non-numeric text) trails regardless of the
// chosen direction, the same "blanks always last" pattern pieceSortColumns
// uses for composer, for the same reason (SQLite's own
// NULL-sorts-first-on-ASC default would otherwise put them at the front of
// an ascending list).
var bookSortColumns = map[string]sortColumnFunc{
	"dateAdded": simpleSortColumn("id"),
	"title":     titleSortColumn("book_title"),
	// composer sorts by the book's own first-listed composer (position 0)
	// — composer/arranger overhaul (migration 00020) moved it off a plain
	// column onto an ordered join table, so this is a scalar subquery now,
	// not simpleSortColumn. Same direction-invariant "blank sorts last"
	// clause as yearPublished below (a book with no composer at all has
	// nothing for the subquery to return, i.e. NULL).
	"composer": func(dir string) string {
		const expr = `(SELECT p.name FROM book_composers bc JOIN people p ON p.id = bc.person_id WHERE bc.book_id = books.id ORDER BY bc.position LIMIT 1)`
		return "(" + expr + " IS NULL) ASC, " + expr + " COLLATE NOCASE " + dir
	},
	// "yearPublished", renamed from "yearWritten" (Public Domain Badge
	// feature, migration 00022) — Book's own field is now genuinely called
	// YearPublished throughout the API contract, so its sort key follows.
	"yearPublished": func(dir string) string {
		const expr = `leading_year(year_published)`
		return "(" + expr + " IS NULL) ASC, " + expr + " " + dir
	},
	"pieceCount": simpleSortColumn(bookPieceCountSQL("books")),
}

// bookPieceCountSQL is how many pieces a book holds, the number its card
// shows (repo.CountPiecesForBook), 0 with none. `table` is what the query
// calls the books table.
func bookPieceCountSQL(table string) string {
	return "(SELECT COUNT(*) FROM pieces WHERE source_book_id = " + table + ".id)"
}

// bookPieceCountClauses is the Piece count filter (minPieces/maxPieces, a
// range with either end optional), shared by the Books list, its count and
// its filter counts. One clause name for both ends, so the filter's own
// counts skip the whole range.
func bookPieceCountClauses(w http.ResponseWriter, q url.Values, table string) (clauses []namedClause, ok bool) {
	for _, end := range []struct{ param, op string }{{"minPieces", ">="}, {"maxPieces", "<="}} {
		v := q.Get(end.param)
		if v == "" {
			continue
		}
		n, err := strconv.Atoi(v)
		if err != nil || n < 0 {
			api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, end.param+" must be a whole number of pieces, 0 or more")
			return nil, false
		}
		clauses = append(clauses, namedClause{name: "pieces", where: bookPieceCountSQL(table) + " " + end.op + " ?", args: []any{n}})
	}
	return clauses, true
}

// handleListBooks is the Books library view's browse/search (mirrors
// handleSearchPieces's shape) — text query against book_title/composer/
// publisher via plain LIKE, not FTS5: unlike pieces_fts (design doc §11),
// there's no books_fts table, and a books library realistically holds a
// tiny fraction of the row count a pieces library does, so a LIKE scan
// costs nothing worth building real full-text search to avoid.
//
// sheetTypeId/instrumentId need none of pieces' book-inheritance
// complexity — a Book is the top of the hierarchy, nothing to fall back
// to (CLAUDE.md > Book-level soft inheritance).
func (s *Server) handleListBooks(w http.ResponseWriter, r *http.Request) {
	s.listBooks(w, r, false)
}

// handleCountBooks is GET /api/books/count: how many books the same query
// and filters as GET /api/books match, all pages together (listBooks with
// countOnly: COUNT(*) over the identical clauses) — the Books library's
// "N books" beside its active filters.
func (s *Server) handleCountBooks(w http.ResponseWriter, r *http.Request) {
	s.listBooks(w, r, true)
}

func (s *Server) listBooks(w http.ResponseWriter, r *http.Request, countOnly bool) {
	user, ok := s.requirePermission(w, r, models.PermissionRead)
	if !ok {
		return
	}
	q := r.URL.Query()

	var where []string
	var args []any

	sqlStr := `SELECT id FROM books`

	// The text search (booksearch.go) goes in front of the filters once
	// it's decided which tier finds something.
	query := strings.TrimSpace(q.Get("query"))

	// Comma-separated, same OR-match multi-select convention as
	// handleSearchPieces's own keyId/instrumentId/sheetTypeId/userTagId
	// filters (see parseIDListFilter's doc comment) — the Filter Drawer's
	// Sheet Type/Instrument sections are real multi-select checkbox lists.
	if ids, present, ok := parseIDListFilter(w, q, "sheetTypeId"); !ok {
		return
	} else if present {
		where = append(where, "sheet_type_id IN ("+sqlPlaceholders(len(ids))+")")
		args = append(args, idsToArgs(ids)...)
	}
	// excludeSheetTypeId (the Filter Drawer's
	// segmented exclude/neutral/include control): negateClause, not a bare
	// NOT IN, since sheet_type_id is nullable (a book with none set) and a
	// bare `sheet_type_id NOT IN (...)` evaluates to SQL NULL rather than
	// TRUE for a NULL column, silently dropping that book from an exclude
	// result even though it plainly doesn't carry the excluded type.
	if ids, present, ok := parseIDListFilter(w, q, "excludeSheetTypeId"); !ok {
		return
	} else if present {
		where = append(where, negateClause("sheet_type_id IN ("+sqlPlaceholders(len(ids))+")"))
		args = append(args, idsToArgs(ids)...)
	}

	if ids, present, ok := parseIDListFilter(w, q, "instrumentId"); !ok {
		return
	} else if present {
		where = append(where, "id IN (SELECT book_id FROM book_instruments WHERE instrument_id IN ("+sqlPlaceholders(len(ids))+"))")
		args = append(args, idsToArgs(ids)...)
	}

	// Your tags on the book (migration 00044); tag ids are private to
	// their owner, so they scope this to the caller.
	if ids, present, ok := parseIDListFilter(w, q, "userTagId"); !ok {
		return
	} else if present {
		where = append(where, "id IN (SELECT book_id FROM book_user_tags WHERE tag_id IN ("+sqlPlaceholders(len(ids))+"))")
		args = append(args, idsToArgs(ids)...)
	}
	if ids, present, ok := parseIDListFilter(w, q, "excludeUserTagId"); !ok {
		return
	} else if present {
		where = append(where, "id NOT IN (SELECT book_id FROM book_user_tags WHERE tag_id IN ("+sqlPlaceholders(len(ids))+"))")
		args = append(args, idsToArgs(ids)...)
	}
	if ids, present, ok := parseIDListFilter(w, q, "excludeInstrumentId"); !ok {
		return
	} else if present {
		where = append(where, "id NOT IN (SELECT book_id FROM book_instruments WHERE instrument_id IN ("+sqlPlaceholders(len(ids))+"))")
		args = append(args, idsToArgs(ids)...)
	}

	if clauses, ok := bookPieceCountClauses(w, q, "books"); !ok {
		return
	} else {
		for _, c := range clauses {
			where = append(where, c.where)
			args = append(args, c.args...)
		}
	}

	// personId: Person Details' own "Also credited directly on N books"
	// chip strip — every book directly crediting this person as composer
	// OR arranger. No inheritance concern here (Book is the top of the
	// hierarchy), unlike the piece-side personId filter.
	if id, present, ok := parseIDFilter(w, q, "personId"); !ok {
		return
	} else if present {
		where = append(where, `(
			id IN (SELECT book_id FROM book_composers WHERE person_id = ?)
			OR id IN (SELECT book_id FROM book_arrangers WHERE person_id = ?)
		)`)
		args = append(args, id, id)
	}

	// The search's first tier, else its typo tier when the first finds no
	// book among the filtered ones (as piece search falls back), so the
	// count and the list always agree.
	if textWhere, textArgs := bookTextMatch("", query); textWhere != "" {
		filterWhere := strings.Join(where, " AND ")
		count := func(text string, textArgs []any) (int, error) {
			countSQL := "SELECT COUNT(*) FROM books WHERE " + text
			if filterWhere != "" {
				countSQL += " AND " + filterWhere
			}
			var n int
			err := s.DB.QueryRowContext(r.Context(), countSQL, append(append([]any{}, textArgs...), args...)...).Scan(&n)
			return n, err
		}
		n, err := count(textWhere, textArgs)
		if err != nil {
			s.writeError(w, err)
			return
		}
		if n == 0 {
			textWhere, textArgs = bookFuzzyMatch("", query)
		}
		where = append([]string{textWhere}, where...)
		args = append(append([]any{}, textArgs...), args...)
	}
	if len(where) > 0 {
		sqlStr += " WHERE " + strings.Join(where, " AND ")
	}
	if countOnly {
		var n int
		countSQL := "SELECT COUNT(*) FROM (" + sqlStr + ")"
		if err := s.DB.QueryRowContext(r.Context(), countSQL, args...).Scan(&n); err != nil {
			s.writeError(w, err)
			return
		}
		api.WriteData(w, http.StatusOK, pieceCountResponse{Total: n})
		return
	}

	sortOrderBy, ok := parseSort(w, q, bookSortColumns, "dateAdded")
	if !ok {
		return
	}

	limit := 50
	if v := q.Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 200 {
			limit = n
		}
	}
	offset := 0
	if v := q.Get("offset"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 {
			offset = n
		}
	}
	// , id DESC: deterministic secondary tie-break, same reasoning as
	// handleSearchPieces's own ", p.id DESC" — without it, rows with equal
	// primary sort values have no guaranteed stable order across paginated
	// requests.
	sqlStr += " ORDER BY " + sortOrderBy + ", id DESC LIMIT ? OFFSET ?"
	args = append(args, limit, offset)

	rows, err := s.DB.QueryContext(r.Context(), sqlStr, args...)
	if err != nil {
		s.writeError(w, err)
		return
	}
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			s.writeError(w, err)
			return
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		s.writeError(w, err)
		return
	}
	rows.Close()

	results := make([]*api.BookResponse, 0, len(ids))
	for _, id := range ids {
		b, err := repo.GetBookByID(r.Context(), s.DB, id)
		if err != nil {
			s.writeError(w, err)
			return
		}
		resp, err := api.BuildBookResponse(r.Context(), s.DB, b, user.ID)
		if err != nil {
			s.writeError(w, err)
			return
		}
		results = append(results, resp)
	}

	api.WriteData(w, http.StatusOK, results)
}

func (s *Server) handleGetBook(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionRead)
	if !ok {
		return
	}
	id, ok := pathID(r, "id")
	if !ok {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid book id")
		return
	}
	b, err := repo.GetBookByID(r.Context(), s.DB, id)
	if err != nil {
		s.writeError(w, err)
		return
	}
	resp, err := api.BuildBookResponse(r.Context(), s.DB, b, user.ID)
	if err != nil {
		s.writeError(w, err)
		return
	}
	api.WriteData(w, http.StatusOK, resp)
}

// handleUpdateBook is the Book Properties Edit Menu (design doc §16):
// writes only the Book row, then fans the search-index resync out to
// every piece that inherits from it — not just this one row.
func (s *Server) handleUpdateBook(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionEdit)
	if !ok {
		return
	}
	id, ok := pathID(r, "id")
	if !ok {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid book id")
		return
	}

	var req api.BookWriteRequest
	if err := decodeJSON(r, &req); err != nil {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid request body: "+err.Error())
		return
	}

	var resp *api.BookResponse
	err := s.withTx(r.Context(), func(tx *sql.Tx) error {
		b, err := repo.GetBookByID(r.Context(), tx, id)
		if err != nil {
			return err
		}

		b.BookTitle = req.BookTitle
		b.YearPublished = req.YearPublished
		b.WorkOpusNumber = req.WorkOpusNumber
		b.Publisher = req.Publisher
		b.PublisherID = req.PublisherID
		b.Description = req.Description
		b.ImslpNumber = req.ImslpNumber
		b.ISBN = normalizeISBN(req.ISBN)
		// Public Domain Badge feature (migration 00022) — full-replace,
		// same as every other field above.
		b.CopyrightYear = req.CopyrightYear
		b.CopyrightHolder = req.CopyrightHolder
		b.CopyrightSlug = req.CopyrightSlug
		b.CopyrightStatus = req.CopyrightStatus
		b.CopyrightRenewed = req.CopyrightRenewed

		sheetTypeID, err := resolveOptionalTagName(r.Context(), tx, repo.FindOrCreateSheetType, req.SheetTypeName, "sheetTypeName")
		if err != nil {
			return err
		}
		b.SheetTypeID = sheetTypeID

		instrumentIDs, err := resolveTagNames(r.Context(), tx, repo.FindOrCreateInstrument, req.Instruments, "instruments")
		if err != nil {
			return err
		}
		b.InstrumentIDs = instrumentIDs

		composerIDs, err := resolveTagNames(r.Context(), tx, repo.FindOrCreatePerson, req.Composers, "composers")
		if err != nil {
			return err
		}
		b.ComposerIDs = composerIDs
		arrangerIDs, err := resolveTagNames(r.Context(), tx, repo.FindOrCreatePerson, req.Arrangers, "arrangers")
		if err != nil {
			return err
		}
		b.ArrangerIDs = arrangerIDs

		if errs := api.ValidateBook(b); len(errs) > 0 {
			return errs
		}

		if err := repo.UpdateBook(r.Context(), tx, b); err != nil {
			return err
		}
		if err := repo.SetBookInstruments(r.Context(), tx, id, b.InstrumentIDs); err != nil {
			return err
		}
		if err := repo.SetBookComposers(r.Context(), tx, id, b.ComposerIDs); err != nil {
			return err
		}
		if err := repo.SetBookArrangers(r.Context(), tx, id, b.ArrangerIDs); err != nil {
			return err
		}
		// Your own tags on the book, only when the request names them.
		if req.UserTags != nil {
			findOrCreateOwnUserTag := func(ctx context.Context, q repo.Queryer, name string) (int64, error) {
				return repo.FindOrCreateUserTag(ctx, q, user.ID, name)
			}
			tagIDs, err := resolveTagNames(r.Context(), tx, findOrCreateOwnUserTag, *req.UserTags, "userTags")
			if err != nil {
				return err
			}
			if err := repo.SetBookUserTags(r.Context(), tx, id, user.ID, tagIDs); err != nil {
				return err
			}
		}
		if err := repo.ResyncSearchIndexForBook(r.Context(), tx, id); err != nil {
			return err
		}

		resp, err = api.BuildBookResponse(r.Context(), tx, b, user.ID)
		return err
	})
	if err != nil {
		s.writeError(w, err)
		return
	}

	api.WriteData(w, http.StatusOK, resp)
}

// handleDeleteBook implements the Book Library's context menu "Delete Book"
// action — a cascade delete: removes the Book and every Piece that
// references it in one action, not an unlink-and-keep. This is the single
// largest blast-radius action in the app, gated by a strong frontend
// confirmation naming the piece count.
//
// Distinct from the existing orphan-cleanup path (handleDeletePiece, which
// only ever deletes a Book once its *last* referencing Piece is gone one at
// a time) — this is reachable with pieces still attached and removes them
// too, in one transaction, same delete-then-file-cleanup-then-log shape as
// handleDeletePiece just fanned out over every piece up front.
//
// File-hash reference counts (CLAUDE.md > File handling: piece uploads
// aren't deduped, so two pieces can legitimately share a hash — e.g.
// duplicate blank pages split from the same book) are computed only after
// *all* of this book's own pieces are already deleted from the table, not
// piece-by-piece as each is removed — otherwise a still-undeleted sibling
// piece in the same batch would make an already-deleted piece's file look
// "still referenced" and wrongly survive the cleanup.
func (s *Server) handleDeleteBook(w http.ResponseWriter, r *http.Request) {
	s.deleteBook(w, r, false)
}

// handleCancelBookUpload deletes a book whose import was never finished: the
// upload wizard's Cancel, and Drop to Upload's "Delete draft". It refuses a
// book that has pieces. The browser decides which book to cancel from what it
// remembers (its own upload, or a draft kept in localStorage), and that can be
// a finished book: one uploaded a second time, or a draft whose import was
// completed on another device. Deleting it would take every piece with it.
func (s *Server) handleCancelBookUpload(w http.ResponseWriter, r *http.Request) {
	s.deleteBook(w, r, true)
}

// errBookImported refuses to cancel the upload of a book that has pieces.
var errBookImported = errors.New("book already imported")

func (s *Server) deleteBook(w http.ResponseWriter, r *http.Request, unfinishedOnly bool) {
	if _, ok := s.requirePermission(w, r, models.PermissionDelete); !ok {
		return
	}
	id, ok := pathID(r, "id")
	if !ok {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid book id")
		return
	}

	var book *models.Book
	var deletedPieces []*models.Piece
	var fileStillReferenced []bool // parallel to deletedPieces

	err := s.withTx(r.Context(), func(tx *sql.Tx) error {
		b, err := repo.GetBookByID(r.Context(), tx, id)
		if err != nil {
			return err
		}
		book = b

		pieceIDs, err := repo.PieceIDsForBook(r.Context(), tx, id)
		if err != nil {
			return err
		}
		if unfinishedOnly && len(pieceIDs) > 0 {
			return errBookImported
		}

		pieces := make([]*models.Piece, 0, len(pieceIDs))
		for _, pieceID := range pieceIDs {
			p, err := repo.GetPieceByID(r.Context(), tx, pieceID)
			if err != nil {
				return err
			}
			pieces = append(pieces, p)
		}

		for _, pieceID := range pieceIDs {
			if err := repo.DeletePiece(r.Context(), tx, pieceID); err != nil {
				return err
			}
			if err := repo.ResyncSearchIndex(r.Context(), tx, pieceID); err != nil {
				return err
			}
		}

		// Every piece this book referenced is gone from the table now, so
		// this count only reflects genuinely unrelated pieces/books that
		// happen to share a hash — see the file comment above.
		for _, p := range pieces {
			remaining, err := repo.CountPiecesWithFileHash(r.Context(), tx, p.FileHash)
			if err != nil {
				return err
			}
			fileStillReferenced = append(fileStillReferenced, remaining > 0)
		}
		deletedPieces = pieces

		return repo.DeleteBook(r.Context(), tx, id)
	})
	if errors.Is(err, errBookImported) {
		api.WriteError(w, http.StatusConflict, api.CodeConflict, "This book is already in your library, so nothing was deleted.")
		return
	}
	if err != nil {
		s.writeError(w, err)
		return
	}

	for i, p := range deletedPieces {
		if !fileStillReferenced[i] {
			if err := os.Remove(p.FilePath); err != nil && !os.IsNotExist(err) {
				s.Logger.Error("failed to remove piece file after delete", "error", err, "pieceId", p.ID, "filePath", p.FilePath)
			}
			s.removePageCache(p.FileHash)
		}
		s.Logger.Info("piece deleted", "pieceId", p.ID, "fileHash", p.FileHash, "title", p.Title)
	}

	// FilePath is nil only for a manually created book (migration 00014,
	// the Books library view's "New Book" button) — a real, reachable case
	// here, unlike the same nil check in handleDeletePiece's orphan-cleanup
	// path (a book can exist with zero pieces and still have this action
	// run against it directly).
	if book.FilePath != nil {
		if err := os.Remove(*book.FilePath); err != nil && !os.IsNotExist(err) {
			s.Logger.Error("failed to remove book file after delete", "error", err, "bookId", book.ID, "filePath", *book.FilePath)
		}
	}
	// Cached page thumbnails (handleBookPageThumbnail) are keyed by bookId,
	// not tied to the piece rows just deleted above — a book cancelled out
	// of the upload wizard before any piece exists yet still needs this,
	// since its About/Split/Titles screens all render book-page thumbnails
	// straight from the original file.
	if err := purgeBookPageThumbnails(s.Cfg.DataDir, book.ID); err != nil {
		s.Logger.Error("failed to purge cached page thumbnails after book delete", "error", err, "bookId", book.ID)
	}
	// Same pointer-dereference note as handleDeletePiece's orphan-cleanup
	// logging — slog's default %v on a *string logs the pointer address.
	fileHash := "(none)"
	if book.FileHash != nil {
		fileHash = *book.FileHash
	}
	reason := "direct delete (cascade)"
	if unfinishedOnly {
		reason = "upload cancelled"
	}
	s.Logger.Info("book deleted", "bookId", book.ID, "fileHash", fileHash, "bookTitle", book.BookTitle,
		"pieceCount", len(deletedPieces), "reason", reason)

	api.WriteData(w, http.StatusOK, map[string]any{"deleted": true, "id": id})
}

// handleBookPageThumbnail renders (and caches) a single page of a book as
// a PNG, for the wizard's split step (design doc §5) and the basic piece
// preview (§7).
func (s *Server) handleBookPageThumbnail(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requirePermission(w, r, models.PermissionRead); !ok {
		return
	}
	id, ok := pathID(r, "id")
	if !ok {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid book id")
		return
	}
	page, err := strconv.Atoi(r.PathValue("page"))
	if err != nil || page < 1 {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid page number")
		return
	}

	b, err := repo.GetBookByID(r.Context(), s.DB, id)
	if err != nil {
		s.writeError(w, err)
		return
	}
	// A manually created Book (migration 00014) has no file to render a
	// page from at all — a clean 404 here, not a nil-pointer panic.
	if b.FilePath == nil {
		api.WriteError(w, http.StatusNotFound, api.CodeNotFound, "this book has no file")
		return
	}

	thumbPath, err := s.cachedThumbnail(r.Context(), *b.FilePath, page, ThumbnailDPI, bookThumbKey(id, page))
	if err != nil {
		s.writeError(w, err)
		return
	}

	imageCacheHeaders(w, r)
	http.ServeFile(w, r, thumbPath)
}

// detectImageContentType validates that path is a real, decodable image and
// returns its MIME type — sniffed once at upload time (image.DecodeConfig
// only reads the header, not the full image, so this is cheap regardless of
// file size) rather than trusting the client-supplied filename/Content-Type,
// same "don't trust the upload, verify it" posture as stageUpload's own
// pdf.PageCount check for book/piece PDFs. Accepts PNG, JPEG and GIF (the
// standard library) and WebP (golang.org/x/image, already a dependency —
// pure Go, decode-only, which is all this needs: the file is stored and
// served exactly as uploaded, never re-encoded).
func detectImageContentType(path string) (string, bool) {
	f, err := os.Open(path)
	if err != nil {
		return "", false
	}
	defer f.Close()

	_, format, err := image.DecodeConfig(f)
	if err != nil {
		return "", false
	}
	switch format {
	case "png":
		return "image/png", true
	case "jpeg":
		return "image/jpeg", true
	case "gif":
		return "image/gif", true
	case "webp":
		return "image/webp", true
	default:
		return "", false
	}
}

// handleGetBookCover is the one URL every part of the frontend uses to show
// "this book's cover" (Book Details header, Books library cards) — it
// decides the fallback chain server-side (custom cover, then the derived
// first-page-of-PDF thumbnail, then 404) so no call site needs to
// special-case which source a given book's cover actually comes from.
func (s *Server) handleGetBookCover(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requirePermission(w, r, models.PermissionRead); !ok {
		return
	}
	id, ok := pathID(r, "id")
	if !ok {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid book id")
		return
	}
	b, err := repo.GetBookByID(r.Context(), s.DB, id)
	if err != nil {
		s.writeError(w, err)
		return
	}

	if b.CoverImageHash != nil {
		// Set explicitly before ServeFile: http.ServeContent only falls
		// back to extension/content-sniffing when the Content-Type header
		// isn't already present, and CoverImagePath has no extension to
		// sniff from (see that function's own comment).
		w.Header().Set("Content-Type", *b.CoverImageContentType)
		imageCacheHeaders(w, r)
		http.ServeFile(w, r, storage.CoverImagePath(s.Cfg.DataDir, *b.CoverImageHash))
		return
	}
	if b.FilePath != nil {
		thumbPath, err := s.cachedThumbnail(r.Context(), *b.FilePath, 1, ThumbnailDPI, bookThumbKey(id, 1))
		if err != nil {
			s.writeError(w, err)
			return
		}
		imageCacheHeaders(w, r)
		http.ServeFile(w, r, thumbPath)
		return
	}
	api.WriteError(w, http.StatusNotFound, api.CodeNotFound, "this book has no cover")
}

// handleUploadBookCover sets/replaces a Book's manually uploaded custom
// cover image (migration 00018) — independent of whether the book already
// has a real PDF file: a book with a perfectly good derived thumbnail can
// still have it overridden, not just a book with no cover to begin with.
// Same move-into-place-then-transaction-then-orphan-cleanup shape as
// handleReplacePieceFile.
func (s *Server) handleUploadBookCover(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionEdit)
	if !ok {
		return
	}
	id, ok := pathID(r, "id")
	if !ok {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid book id")
		return
	}

	file, _, ok := requireMultipartFile(w, r)
	if !ok {
		return
	}
	defer file.Close()

	stagingDir := filepath.Join(s.Cfg.DataDir, "library", "covers")
	tempPath, hash, _, err := storage.SaveStreamed(stagingDir, file)
	if err != nil {
		s.writeError(w, err)
		return
	}

	contentType, valid := detectImageContentType(tempPath)
	if !valid {
		os.Remove(tempPath)
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError,
			"uploaded file is not a valid image (PNG, JPEG, GIF, or WebP)")
		return
	}

	newPath := storage.CoverImagePath(s.Cfg.DataDir, hash)
	// Content-addressed storage means newPath may already exist (this
	// upload happens to match another book's cover, or this book's own
	// previous cover being re-uploaded) — remember that before moving, same
	// caveat as handleReplacePieceFile.
	_, statErr := os.Stat(newPath)
	newPathPreexisted := statErr == nil
	if err := storage.MoveIntoPlace(tempPath, newPath); err != nil {
		s.writeError(w, err)
		return
	}

	var oldHash *string
	var resp *api.BookResponse
	err = s.withTx(r.Context(), func(tx *sql.Tx) error {
		b, err := repo.GetBookByID(r.Context(), tx, id)
		if err != nil {
			return err
		}
		oldHash = b.CoverImageHash

		if err := repo.UpdateBookCoverImage(r.Context(), tx, id, &hash, &contentType); err != nil {
			return err
		}
		b.CoverImageHash = &hash
		b.CoverImageContentType = &contentType

		resp, err = api.BuildBookResponse(r.Context(), tx, b, user.ID)
		return err
	})
	if err != nil {
		if !newPathPreexisted {
			os.Remove(newPath)
		}
		s.writeError(w, err)
		return
	}

	if oldHash != nil && *oldHash != hash {
		remaining, err := repo.CountBooksWithCoverImageHash(r.Context(), s.DB, *oldHash)
		if err != nil {
			s.Logger.Error("failed to check old cover image hash reference count after replace",
				"error", err, "bookId", id, "coverImageHash", *oldHash)
		} else if remaining == 0 {
			oldPath := storage.CoverImagePath(s.Cfg.DataDir, *oldHash)
			if err := os.Remove(oldPath); err != nil && !os.IsNotExist(err) {
				s.Logger.Error("failed to remove old book cover image after replace",
					"error", err, "bookId", id, "filePath", oldPath)
			}
		}
	}

	s.Logger.Info("book cover image set", "bookId", id, "coverImageHash", hash)

	api.WriteData(w, http.StatusOK, resp)
}

// handleDeleteBookCover clears a Book's custom cover image, reverting to
// the derived first-page-of-PDF thumbnail (or the "No-File Cover"
// placeholder). Same orphan-cleanup-then-log shape as the piece/book file
// deletion paths elsewhere in this file.
func (s *Server) handleDeleteBookCover(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionEdit)
	if !ok {
		return
	}
	id, ok := pathID(r, "id")
	if !ok {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid book id")
		return
	}

	var oldHash *string
	var resp *api.BookResponse
	err := s.withTx(r.Context(), func(tx *sql.Tx) error {
		b, err := repo.GetBookByID(r.Context(), tx, id)
		if err != nil {
			return err
		}
		oldHash = b.CoverImageHash

		if oldHash != nil {
			if err := repo.UpdateBookCoverImage(r.Context(), tx, id, nil, nil); err != nil {
				return err
			}
			b.CoverImageHash = nil
			b.CoverImageContentType = nil
		}

		resp, err = api.BuildBookResponse(r.Context(), tx, b, user.ID)
		return err
	})
	if err != nil {
		s.writeError(w, err)
		return
	}

	if oldHash != nil {
		remaining, err := repo.CountBooksWithCoverImageHash(r.Context(), s.DB, *oldHash)
		if err != nil {
			s.Logger.Error("failed to check cover image hash reference count after remove",
				"error", err, "bookId", id, "coverImageHash", *oldHash)
		} else if remaining == 0 {
			oldPath := storage.CoverImagePath(s.Cfg.DataDir, *oldHash)
			if err := os.Remove(oldPath); err != nil && !os.IsNotExist(err) {
				s.Logger.Error("failed to remove book cover image after remove",
					"error", err, "bookId", id, "filePath", oldPath)
			}
		}
		s.Logger.Info("book cover image removed", "bookId", id, "coverImageHash", *oldHash)
	}

	api.WriteData(w, http.StatusOK, resp)
}

// handleDownloadBookFile is the Book Details page's "Open Book PDF"
// button — mirrors handleDownloadPieceFile (piece.go) closely: Content-
// Disposition "inline" (not "attachment") opens the original file in a
// new tab rather than forcing a download, with the same "<composer/
// arranger/publisher> - <title> (<yearWritten>).pdf" filename hint. A
// Book has nothing to inherit from (it's the top of the hierarchy), so
// this reads its own columns directly rather than going through
// repo.ResolveEffective (that's piece-only). A manually created Book
// (migration 00014) has no file at all — a clean 404, same guard
// handleBookPageThumbnail already uses, not a nil-pointer panic.
func (s *Server) handleDownloadBookFile(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requirePermission(w, r, models.PermissionRead); !ok {
		return
	}
	if _, ok := s.requirePermission(w, r, models.PermissionDownload); !ok {
		return
	}
	id, ok := pathID(r, "id")
	if !ok {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid book id")
		return
	}
	b, err := repo.GetBookByID(r.Context(), s.DB, id)
	if err != nil {
		s.writeError(w, err)
		return
	}
	if b.FilePath == nil {
		api.WriteError(w, http.StatusNotFound, api.CodeNotFound, "this book has no file")
		return
	}
	var publisher, yearWritten string
	if b.Publisher != nil {
		publisher = *b.Publisher
	}
	if b.YearPublished != nil {
		yearWritten = *b.YearPublished
	}
	// Composer/Arranger are ordered lists now (migration 00020) — joined
	// into a single display name via joinPersonNames, same treatment as
	// handleDownloadPieceFile's own resolution.
	composerNames, err := personNames(r.Context(), s.DB, b.ComposerIDs)
	if err != nil {
		s.writeError(w, err)
		return
	}
	arrangerNames, err := personNames(r.Context(), s.DB, b.ArrangerIDs)
	if err != nil {
		s.writeError(w, err)
		return
	}
	filename := downloadFilename(joinPersonNames(composerNames), joinPersonNames(arrangerNames), publisher, b.BookTitle, yearWritten)
	w.Header().Set("Content-Disposition", fmt.Sprintf("inline; filename=%q", filename+".pdf"))
	http.ServeFile(w, r, *b.FilePath)
}
