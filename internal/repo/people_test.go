package repo_test

import (
	"context"
	"slices"
	"testing"

	"github.com/jpcranford/sonneck/internal/models"
	"github.com/jpcranford/sonneck/internal/repo"
)

// TestPeopleByIDs_PreservesOrder is the regression test for the one
// genuine novelty over Instruments' own order-blind TagsByIDs: composer/
// arranger credit order is meaningful, so `WHERE id IN (...)`'s lack of
// argument-order guarantee has to be corrected in Go — mirrors
// TestKeysByIDs-style coverage this codebase already has for the
// identical KeysByIDs pattern.
func TestPeopleByIDs_PreservesOrder(t *testing.T) {
	ctx := context.Background()
	dbConn := newTestDB(t)

	// Created in reverse of the order we'll request them, so a naive
	// unordered SELECT would come back id-ascending (wrong order) rather
	// than matching the requested slice.
	zebra, err := repo.FindOrCreatePerson(ctx, dbConn, "Zebra Person")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}
	apple, err := repo.FindOrCreatePerson(ctx, dbConn, "Apple Person")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}

	got, err := repo.PeopleByIDs(ctx, dbConn, []int64{zebra, apple})
	if err != nil {
		t.Fatalf("PeopleByIDs: %v", err)
	}
	if len(got) != 2 || got[0].Name != "Zebra Person" || got[1].Name != "Apple Person" {
		t.Errorf("PeopleByIDs = %+v, want [Zebra Person, Apple Person] in that exact order", got)
	}
}

// TestFindOrCreatePerson_ReusesExistingByName mirrors the same guarantee
// FindOrCreateInstrument/Key/SheetType already have — a second call with
// the same name returns the same id, not a duplicate row.
func TestFindOrCreatePerson_ReusesExistingByName(t *testing.T) {
	ctx := context.Background()
	dbConn := newTestDB(t)

	first, err := repo.FindOrCreatePerson(ctx, dbConn, "Clara Schumann")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}
	second, err := repo.FindOrCreatePerson(ctx, dbConn, "Clara Schumann")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}
	if first != second {
		t.Errorf("FindOrCreatePerson called twice with the same name returned different ids: %d, %d", first, second)
	}
}

// TestSplitPerson_SplicesInReplacementsAtTheOriginalPosition covers Split
// People's own core contract: a piece crediting [A, target, B] becomes
// [A, replacement1, replacement2, B] — replacements land exactly where the
// split person was, not appended at the end — and the original person's
// own row survives with zero credits (not deleted).
func TestSplitPerson_SplicesInReplacementsAtTheOriginalPosition(t *testing.T) {
	ctx := context.Background()
	dbConn := newTestDB(t)

	before, err := repo.FindOrCreatePerson(ctx, dbConn, "Before")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}
	target, err := repo.FindOrCreatePerson(ctx, dbConn, "Target")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}
	after, err := repo.FindOrCreatePerson(ctx, dbConn, "After")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}
	replacement1, err := repo.FindOrCreatePerson(ctx, dbConn, "Replacement 1")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}
	replacement2, err := repo.FindOrCreatePerson(ctx, dbConn, "Replacement 2")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}

	pieceID, err := repo.CreatePiece(ctx, dbConn, &models.Piece{
		Title:    "Collaboration",
		FilePath: "/data/library/pieces/collab.pdf",
		FileHash: "collab-hash",
	})
	if err != nil {
		t.Fatalf("CreatePiece: %v", err)
	}
	if err := repo.SetPieceComposers(ctx, dbConn, pieceID, []int64{before, target, after}); err != nil {
		t.Fatalf("SetPieceComposers: %v", err)
	}

	affected, err := repo.SplitPerson(ctx, dbConn, target, []int64{replacement1, replacement2})
	if err != nil {
		t.Fatalf("SplitPerson: %v", err)
	}
	if len(affected) != 1 || affected[0] != pieceID {
		t.Errorf("affected piece ids = %v, want exactly [%d]", affected, pieceID)
	}

	piece, err := repo.GetPieceByID(ctx, dbConn, pieceID)
	if err != nil {
		t.Fatalf("GetPieceByID: %v", err)
	}
	want := []int64{before, replacement1, replacement2, after}
	if len(piece.ComposerIDs) != len(want) {
		t.Fatalf("composer ids = %v, want %v", piece.ComposerIDs, want)
	}
	for i, id := range want {
		if piece.ComposerIDs[i] != id {
			t.Errorf("composer ids = %v, want %v (mismatch at index %d)", piece.ComposerIDs, want, i)
		}
	}

	// The original person's own row must still exist — Split People is
	// explicitly not a delete.
	stillExists, err := repo.GetPersonByID(ctx, dbConn, target)
	if err != nil {
		t.Fatalf("GetPersonByID after split: %v", err)
	}
	if stillExists.Name != "Target" {
		t.Errorf("split person's own row = %+v, want it to still exist unchanged", stillExists)
	}
	count, err := repo.CountPiecesForPerson(ctx, dbConn, target)
	if err != nil {
		t.Fatalf("CountPiecesForPerson: %v", err)
	}
	if count != 0 {
		t.Errorf("split person's own pieceCount = %d, want 0 (all credits reassigned)", count)
	}
}

// TestAffectedPieceIDsForPerson_IncludesPiecesInheritingFromABook covers
// the "before a destructive change, find every piece that could be
// affected" helper delete/split both rely on — a piece with no composer of
// its own that inherits from a book crediting the person must be included.
func TestAffectedPieceIDsForPerson_IncludesPiecesInheritingFromABook(t *testing.T) {
	ctx := context.Background()
	dbConn := newTestDB(t)

	bookID, err := repo.CreateBook(ctx, dbConn, &models.Book{
		BookTitle:        "Anthology",
		OriginalFilename: strPtr("anthology.pdf"),
		FilePath:         strPtr("/data/library/books/anthology.pdf"),
		FileHash:         strPtr("anthology-affected-hash"),
	})
	if err != nil {
		t.Fatalf("CreateBook: %v", err)
	}
	composer, err := repo.FindOrCreatePerson(ctx, dbConn, "Book Composer")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}
	if err := repo.SetBookComposers(ctx, dbConn, bookID, []int64{composer}); err != nil {
		t.Fatalf("SetBookComposers: %v", err)
	}

	pieceID, err := repo.CreatePiece(ctx, dbConn, &models.Piece{
		Title:        "Inherits",
		SourceBookID: &bookID,
		FilePath:     "/data/library/pieces/inherits.pdf",
		FileHash:     "inherits-hash",
	})
	if err != nil {
		t.Fatalf("CreatePiece: %v", err)
	}

	affected, err := repo.AffectedPieceIDsForPerson(ctx, dbConn, composer)
	if err != nil {
		t.Fatalf("AffectedPieceIDsForPerson: %v", err)
	}
	if len(affected) != 1 || affected[0] != pieceID {
		t.Errorf("affected = %v, want exactly [%d] (the inheriting piece)", affected, pieceID)
	}
}

// TestCountPiecesForPerson_IsEffectiveIncludingBookInheritance is the
// direct regression for a real reported gap: the People Library card,
// its default >2-piece "Show only" filter, and Person Details' own
// "Saving will update N works" footer all undercounted a person credited
// only through a book, never directly on any piece — CountPiecesForPerson
// used to query piece_composers/piece_arrangers alone. Composer and
// Arranger are checked independently (a piece can override one and
// inherit the other), and a piece with its own direct credit for either
// role must not double-count its book's inherited one.
func TestCountPiecesForPerson_IsEffectiveIncludingBookInheritance(t *testing.T) {
	ctx := context.Background()
	dbConn := newTestDB(t)

	bookID, err := repo.CreateBook(ctx, dbConn, &models.Book{
		BookTitle:        "Anthology",
		OriginalFilename: strPtr("anthology.pdf"),
		FilePath:         strPtr("/data/library/books/anthology.pdf"),
		FileHash:         strPtr("anthology-count-hash"),
	})
	if err != nil {
		t.Fatalf("CreateBook: %v", err)
	}
	composer, err := repo.FindOrCreatePerson(ctx, dbConn, "Only Ever Book-Credited")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}
	if err := repo.SetBookComposers(ctx, dbConn, bookID, []int64{composer}); err != nil {
		t.Fatalf("SetBookComposers: %v", err)
	}

	// Two pieces inherit the book's composer (no override of their own);
	// a third overrides its own composer to someone else entirely, so it
	// must NOT be counted for `composer`.
	other, err := repo.FindOrCreatePerson(ctx, dbConn, "Someone Else")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}
	if _, err := repo.CreatePiece(ctx, dbConn, &models.Piece{
		Title:        "Inherits One",
		SourceBookID: &bookID,
		FilePath:     "/data/library/pieces/inherits-one.pdf",
		FileHash:     "inherits-one-hash",
	}); err != nil {
		t.Fatalf("CreatePiece: %v", err)
	}
	if _, err := repo.CreatePiece(ctx, dbConn, &models.Piece{
		Title:        "Inherits Two",
		SourceBookID: &bookID,
		FilePath:     "/data/library/pieces/inherits-two.pdf",
		FileHash:     "inherits-two-hash",
	}); err != nil {
		t.Fatalf("CreatePiece: %v", err)
	}
	overriddenID, err := repo.CreatePiece(ctx, dbConn, &models.Piece{
		Title:        "Overridden",
		SourceBookID: &bookID,
		FilePath:     "/data/library/pieces/overridden.pdf",
		FileHash:     "overridden-hash",
	})
	if err != nil {
		t.Fatalf("CreatePiece: %v", err)
	}
	if err := repo.SetPieceComposers(ctx, dbConn, overriddenID, []int64{other}); err != nil {
		t.Fatalf("SetPieceComposers: %v", err)
	}

	count, err := repo.CountPiecesForPerson(ctx, dbConn, composer)
	if err != nil {
		t.Fatalf("CountPiecesForPerson: %v", err)
	}
	if count != 2 {
		t.Errorf("CountPiecesForPerson = %d, want 2 (the two inheriting pieces, not the one that overrides its own composer)", count)
	}
}

// TestCountPersonCredits splits a person's pieces by role, effective (own
// credit, else the book's), and counts books crediting them directly.
func TestCountPersonCredits(t *testing.T) {
	ctx := context.Background()
	dbConn := newTestDB(t)

	person, err := repo.FindOrCreatePerson(ctx, dbConn, "Both Roles")
	if err != nil {
		t.Fatalf("FindOrCreatePerson: %v", err)
	}
	bookID, err := repo.CreateBook(ctx, dbConn, &models.Book{
		BookTitle:        "Arranged Album",
		OriginalFilename: strPtr("album.pdf"),
		FilePath:         strPtr("/data/library/books/album.pdf"),
		FileHash:         strPtr("credits-album-hash"),
	})
	if err != nil {
		t.Fatalf("CreateBook: %v", err)
	}
	if err := repo.SetBookArrangers(ctx, dbConn, bookID, []int64{person}); err != nil {
		t.Fatalf("SetBookArrangers: %v", err)
	}
	newPiece := func(title string, book *int64) int64 {
		id, err := repo.CreatePiece(ctx, dbConn, &models.Piece{
			Title: title, SourceBookID: book,
			FilePath: "/data/library/pieces/" + title + ".pdf", FileHash: title + "-hash",
		})
		if err != nil {
			t.Fatalf("CreatePiece: %v", err)
		}
		return id
	}
	// Composed directly, no book.
	composed := newPiece("composed", nil)
	if err := repo.SetPieceComposers(ctx, dbConn, composed, []int64{person}); err != nil {
		t.Fatalf("SetPieceComposers: %v", err)
	}
	// Arranged through the book, and composed directly too: counts in both.
	both := newPiece("both", &bookID)
	if err := repo.SetPieceComposers(ctx, dbConn, both, []int64{person}); err != nil {
		t.Fatalf("SetPieceComposers: %v", err)
	}
	// Arranged through the book only.
	newPiece("arranged", &bookID)

	got, err := repo.CountPersonCredits(ctx, dbConn, person)
	if err != nil {
		t.Fatalf("CountPersonCredits: %v", err)
	}
	want := repo.PersonCredits{Pieces: 3, Composed: 2, Arranged: 2, Books: 1}
	if got != want {
		t.Errorf("CountPersonCredits = %+v, want %+v", got, want)
	}
}

// A piece or book holds each person, instrument and tag once. A list that
// names one twice (the same new name typed twice into a field) used to break
// the tables' primary keys, which came back as "internal error".
func TestRepeatedPeopleAndTags_SavedOnce(t *testing.T) {
	ctx := context.Background()
	dbConn := newTestDB(t)
	id := func(got int64, err error) int64 {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		return got
	}

	piece := id(repo.CreatePiece(ctx, dbConn, &models.Piece{Title: "Twice", FilePath: "/data/library/pieces/twice.pdf", FileHash: "twice"}))
	book := id(repo.CreateBook(ctx, dbConn, &models.Book{BookTitle: "Twice"}))
	zed := id(repo.FindOrCreatePerson(ctx, dbConn, "Zed"))
	amy := id(repo.FindOrCreatePerson(ctx, dbConn, "Amy"))
	organ := id(repo.FindOrCreateInstrument(ctx, dbConn, "Organ"))
	tag := id(repo.FindOrCreateUserTag(ctx, dbConn, 1, "Christmas"))

	for _, tc := range []struct {
		name, query string
		owner       int64
		set         func() error
		want        []int64
	}{
		{"piece composers", `SELECT person_id FROM piece_composers WHERE piece_id = ? ORDER BY position`, piece,
			func() error { return repo.SetPieceComposers(ctx, dbConn, piece, []int64{zed, amy, zed}) }, []int64{zed, amy}},
		{"book arrangers", `SELECT person_id FROM book_arrangers WHERE book_id = ? ORDER BY position`, book,
			func() error { return repo.SetBookArrangers(ctx, dbConn, book, []int64{zed, zed, amy}) }, []int64{zed, amy}},
		{"piece instruments", `SELECT instrument_id FROM piece_instruments WHERE piece_id = ?`, piece,
			func() error { return repo.SetPieceInstruments(ctx, dbConn, piece, []int64{organ, organ}) }, []int64{organ}},
		{"book instruments", `SELECT instrument_id FROM book_instruments WHERE book_id = ?`, book,
			func() error { return repo.SetBookInstruments(ctx, dbConn, book, []int64{organ, organ}) }, []int64{organ}},
		{"piece tags", `SELECT tag_id FROM piece_user_tags WHERE piece_id = ?`, piece,
			func() error { return repo.SetPieceUserTags(ctx, dbConn, piece, 1, []int64{tag, tag}) }, []int64{tag}},
		{"book tags", `SELECT tag_id FROM book_user_tags WHERE book_id = ?`, book,
			func() error { return repo.SetBookUserTags(ctx, dbConn, book, 1, []int64{tag, tag}) }, []int64{tag}},
	} {
		if err := tc.set(); err != nil {
			t.Errorf("%s: %v", tc.name, err)
			continue
		}
		rows, err := dbConn.QueryContext(ctx, tc.query, tc.owner)
		if err != nil {
			t.Fatal(err)
		}
		var got []int64
		for rows.Next() {
			var v int64
			if err := rows.Scan(&v); err != nil {
				t.Fatal(err)
			}
			got = append(got, v)
		}
		rows.Close()
		if !slices.Equal(got, tc.want) {
			t.Errorf("%s = %v, want %v", tc.name, got, tc.want)
		}
	}
}
