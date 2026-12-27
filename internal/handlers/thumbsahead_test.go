package handlers_test

import (
	"database/sql"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/jpcranford/sonneck/internal/config"
	"github.com/jpcranford/sonneck/internal/db"
	"github.com/jpcranford/sonneck/internal/handlers"
)

// aheadServer starts a server that draws thumbnails ahead of time (off in
// every other test), over a library that may already hold something.
func aheadServer(t *testing.T, dataDir string, conn *sql.DB) *handlers.Server {
	t.Helper()
	cfg := &config.Config{DataDir: dataDir, LogLevelVar: &slog.LevelVar{}, DrawThumbnailsAhead: true}
	cfg.SetCopyrightRegion("en-US")
	s := handlers.NewServer(conn, cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), mustFS(t), nil, "", "", "", "docker", nil, nil)
	t.Cleanup(s.WaitForThumbnails)
	return s
}

func newAheadLibrary(t *testing.T) (*handlers.Server, http.Handler, string, *sql.DB) {
	t.Helper()
	dataDir := t.TempDir()
	conn, err := db.Open(filepath.Join(dataDir, "sonneck.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.Close() })
	s := aheadServer(t, dataDir, conn)
	return s, s.Handler(), dataDir, conn
}

// drawnThumbs lists what's in the thumbnail cache, sorted.
func drawnThumbs(t *testing.T, dataDir string) []string {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(dataDir, "cache", "thumbnails", "*"))
	if err != nil {
		t.Fatal(err)
	}
	names := []string{}
	for _, f := range files {
		names = append(names, filepath.Base(f))
	}
	slices.Sort(names)
	return names
}

func wantThumbs(t *testing.T, dataDir, when string, want ...string) {
	t.Helper()
	slices.Sort(want)
	if got := drawnThumbs(t, dataDir); !slices.Equal(got, want) {
		t.Errorf("%s: drawn %v, want %v", when, got, want)
	}
}

// Every way a piece gets a new thumbnail draws it, unasked: added, another
// page picked, pages skipped, its file replaced.
func TestThumbnailsAhead_Pieces(t *testing.T) {
	s, h, dataDir, _ := newAheadLibrary(t)
	pdf := func(name string, pages int) []byte {
		path := filepath.Join(t.TempDir(), name)
		writeFixturePDF(t, path, pages)
		return readAll(t, path)
	}

	var p pieceResponse
	decodeData(t, recordRequest(h, multipartUpload(t, "/api/pieces", "a.pdf", pdf("a.pdf", 4))), &p)
	s.WaitForThumbnails()
	page := func(n int) string { return fmt.Sprintf("piece-%d-page-%d.png", p.ID, n) }
	wantThumbs(t, dataDir, "added", page(1))

	decodeData(t, doJSON(t, h, http.MethodPatch, apiPiecesURL(p.ID)+"/thumbnail-page", map[string]any{"page": 3}), nil)
	s.WaitForThumbnails()
	wantThumbs(t, dataDir, "page 3 picked", page(1), page(3))

	// Page 3 is skipped now, so the thumbnail moves to page 4.
	decodeData(t, doJSON(t, h, http.MethodPut, apiPiecesURL(p.ID)+"/skipped-pages", map[string]any{"skipStart": 3, "skipEnd": 0}), nil)
	s.WaitForThumbnails()
	wantThumbs(t, dataDir, "pages skipped", page(1), page(3), page(4))

	// The old file's thumbnails go; only the new one's own is drawn.
	decodeData(t, recordRequest(h, multipartUpload(t, apiPiecesURL(p.ID)+"/replace-file", "b.pdf", pdf("b.pdf", 2))), nil)
	s.WaitForThumbnails()
	wantThumbs(t, dataDir, "file replaced", page(1))
}

// An uploaded book's pages are drawn for the split step. Once it's
// imported only its first page stays (its cover), beside each piece's own.
func TestThumbnailsAhead_BookImport(t *testing.T) {
	s, h, dataDir, _ := newAheadLibrary(t)
	bookID, _ := uploadBook(t, h, "book.pdf", 5)
	s.WaitForThumbnails()
	book := func(n int) string { return fmt.Sprintf("book-%d-page-%d.png", bookID, n) }
	wantThumbs(t, dataDir, "uploaded", book(1), book(2), book(3), book(4), book(5))

	var result struct {
		Pieces []pieceResponse `json:"pieces"`
	}
	decodeData(t, doJSON(t, h, http.MethodPost, apiBooksURL(bookID)+"/confirm-import", map[string]any{
		"ranges": []map[string]any{{"start": 1, "end": 2}, {"start": 3, "end": 5}},
		"pieces": []map[string]any{{"title": "One", "composers": []string{"Someone"}}, {"title": "Two", "composers": []string{"Someone"}}},
	}), &result)
	s.WaitForThumbnails()
	wantThumbs(t, dataDir, "imported", book(1),
		fmt.Sprintf("piece-%d-page-1.png", result.Pieces[0].ID), fmt.Sprintf("piece-%d-page-1.png", result.Pieces[1].ID))
}

// Importing (or deleting) a book while its pages are still being drawn
// leaves none of them behind, however far along they were.
func TestThumbnailsAhead_BookGoneMidway(t *testing.T) {
	s, h, dataDir, _ := newAheadLibrary(t)
	imported, _ := uploadBook(t, h, "a.pdf", 12)
	decodeData(t, doJSON(t, h, http.MethodPost, apiBooksURL(imported)+"/confirm-import", map[string]any{
		"ranges": []map[string]any{{"start": 1, "end": 12}},
		"pieces": []map[string]any{{"title": "Whole", "composers": []string{"Someone"}}},
	}), new(any))
	s.WaitForThumbnails()
	for _, name := range drawnThumbs(t, dataDir) {
		if name != fmt.Sprintf("book-%d-page-1.png", imported) && name != "piece-1-page-1.png" {
			t.Errorf("%s left behind after the import", name)
		}
	}

	deleted, _ := uploadBook(t, h, "b.pdf", 13)
	if rec := doJSON(t, h, http.MethodDelete, apiBooksURL(deleted), nil); rec.Code >= 300 {
		t.Fatalf("delete: status %d", rec.Code)
	}
	s.WaitForThumbnails()
	for _, name := range drawnThumbs(t, dataDir) {
		if m, _ := filepath.Match(fmt.Sprintf("book-%d-*", deleted), name); m {
			t.Errorf("%s left behind after the book was deleted", name)
		}
	}
}

// A server starting up draws what's missing: each piece's own thumbnail
// page and each book's first-page cover, not a book with a cover of its own.
func TestThumbnailsAhead_MissingAtStartup(t *testing.T) {
	h, dataDir, conn := newTestServerWithDataDir(t)
	bookID, _ := uploadBook(t, h, "book.pdf", 4)
	covered, _ := uploadBook(t, h, "covered.pdf", 3)
	var result struct {
		Pieces []pieceResponse `json:"pieces"`
	}
	decodeData(t, doJSON(t, h, http.MethodPost, apiBooksURL(bookID)+"/confirm-import", map[string]any{
		"ranges": []map[string]any{{"start": 1, "end": 4}},
		"pieces": []map[string]any{{"title": "Whole", "composers": []string{"Someone"}}},
	}), &result)
	id := result.Pieces[0].ID
	decodeData(t, doJSON(t, h, http.MethodPatch, apiPiecesURL(id)+"/thumbnail-page", map[string]any{"page": 2}), nil)
	cover := filepath.Join(t.TempDir(), "cover.png")
	writeFixturePNG(t, cover, [3]byte{200, 40, 40})
	decodeData(t, recordRequest(h, multipartUpload(t, apiBooksURL(covered)+"/cover", "cover.png", readAll(t, cover))), nil)
	wantThumbs(t, dataDir, "before (nothing asked for any)")

	s := aheadServer(t, dataDir, conn)
	s.WaitForThumbnails()
	want := []string{fmt.Sprintf("book-%d-page-1.png", bookID), fmt.Sprintf("piece-%d-page-2.png", id)}
	wantThumbs(t, dataDir, "started", want...)

	// Starting again finds nothing to do, and never redraws one.
	before, err := os.Stat(filepath.Join(dataDir, "cache", "thumbnails", want[1]))
	if err != nil {
		t.Fatal(err)
	}
	aheadServer(t, dataDir, conn).WaitForThumbnails()
	after, err := os.Stat(filepath.Join(dataDir, "cache", "thumbnails", want[1]))
	if err != nil || !after.ModTime().Equal(before.ModTime()) {
		t.Errorf("redrawn on the second start (%v)", err)
	}
	wantThumbs(t, dataDir, "started again", want...)
}
