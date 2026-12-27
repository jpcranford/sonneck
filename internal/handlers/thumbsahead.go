package handlers

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sync"

	"github.com/jpcranford/sonneck/internal/repo"
)

// Thumbnails are drawn ahead of time, in the background, so a page of them
// is ready the first time it's shown: a piece's own (the page its cards
// show), a book's first-page cover, and the pages of a book just uploaded
// (for the step that marks where each piece begins). Drawing one takes
// about half a second and a browser has only six connections to the server
// over plain HTTP, so a page of undrawn ones filled in slowly everywhere,
// and in Safari held up the next page's data too.
//
// One worker draws one at a time, so it never crowds out the page on
// screen: a thumbnail asked for meanwhile is drawn at once by its own
// request, as before (cachedThumbnail joins the two if they're the same).

// thumbJob is one thing to draw. It names a record rather than a file: the
// file is looked up when its turn comes, since a piece may have been
// deleted or its file replaced by then.
type thumbJob struct {
	kind thumbKind
	id   int64
	// page and pages are for a bookPages job: the next page to draw, and
	// the last.
	page, pages int
}

type thumbKind int

const (
	pieceThumb thumbKind = iota
	bookCover
	bookPages
)

// The worker takes from the first queue that has something in it.
const (
	aheadNew      = iota // a piece just added, or whose thumbnail just changed
	aheadBook            // the pages of a book being imported
	aheadMissing         // whatever was missing when the server started
	aheadPriority        // how many there are
)

// thumbsAhead is the worker's bookkeeping. Its zero value is ready to use.
type thumbsAhead struct {
	mu      sync.Mutex
	queues  [aheadPriority][]thumbJob
	running bool
	// missing counts the thumbnails drawn since the server started that it
	// found missing then, for one log line at the end.
	missing int
	jobs    sync.WaitGroup
}

// drawAhead queues thumbnails to draw in the background. It does nothing
// unless the config asks for it (config.Load does; most tests don't).
func (s *Server) drawAhead(priority int, jobs ...thumbJob) {
	if !s.Cfg.DrawThumbnailsAhead || len(jobs) == 0 {
		return
	}
	a := &s.ahead
	a.mu.Lock()
	defer a.mu.Unlock()
	a.queues[priority] = append(a.queues[priority], jobs...)
	if !a.running {
		a.running = true
		a.jobs.Add(1)
		go s.drawQueued()
	}
}

// drawPiecesAhead queues the given pieces' own thumbnails: call it, after
// the change is saved, wherever a piece is added or gets a new file or
// thumbnail page.
func (s *Server) drawPiecesAhead(ids ...int64) {
	jobs := make([]thumbJob, len(ids))
	for i, id := range ids {
		jobs[i] = thumbJob{kind: pieceThumb, id: id}
	}
	s.drawAhead(aheadNew, jobs...)
}

// drawBookPagesAhead queues every page of a book just uploaded. They stop
// being drawn once the book's import is confirmed or it's deleted.
func (s *Server) drawBookPagesAhead(bookID int64, pageCount int) {
	s.drawAhead(aheadBook, thumbJob{kind: bookPages, id: bookID, page: 1, pages: pageCount})
}

// drawMissingAhead queues, as the server starts, every piece's thumbnail
// and every book's first-page cover; the ones already drawn are skipped
// when their turn comes. So thumbnails cleared for a new format, or missing
// from a restored library, come back without waiting to be looked at. The
// newest pieces are first, as the Library shows them; covers are last, since
// a big scanned book's can take several seconds.
func (s *Server) drawMissingAhead() {
	if s.Cfg == nil || !s.Cfg.DrawThumbnailsAhead {
		return
	}
	ctx := context.Background()
	pieces, err := repo.AllPieceIDs(ctx, s.DB)
	if err != nil {
		s.logThumbnailCacheError(err)
		return
	}
	books, err := repo.BookIDsShowingFirstPage(ctx, s.DB)
	if err != nil {
		s.logThumbnailCacheError(err)
		return
	}
	jobs := make([]thumbJob, 0, len(pieces)+len(books))
	for _, id := range slices.Backward(pieces) {
		jobs = append(jobs, thumbJob{kind: pieceThumb, id: id})
	}
	for _, id := range slices.Backward(books) {
		jobs = append(jobs, thumbJob{kind: bookCover, id: id})
	}
	s.drawAhead(aheadMissing, jobs...)
}

// drawQueued is the worker: it runs until there's nothing left to draw.
func (s *Server) drawQueued() {
	a := &s.ahead
	defer a.jobs.Done()
	for {
		a.mu.Lock()
		priority := 0
		for priority < aheadPriority && len(a.queues[priority]) == 0 {
			priority++
		}
		if priority == aheadPriority {
			a.running = false
			if a.missing > 0 {
				s.logInfo("missing thumbnails drawn", "count", a.missing)
				a.missing = 0
			}
			a.mu.Unlock()
			return
		}
		job := a.queues[priority][0]
		a.queues[priority] = a.queues[priority][1:]
		a.mu.Unlock()

		drawn, more, err := s.drawJob(context.Background(), job)
		a.mu.Lock()
		if drawn && priority == aheadMissing {
			a.missing++
		}
		if more {
			// A book's next page goes back in front of its own queue, so
			// anything newer (a piece just added) is still drawn before it.
			job.page++
			a.queues[priority] = append([]thumbJob{job}, a.queues[priority]...)
		}
		if err != nil {
			// The database itself failed (the server is closing, most
			// likely): every other job would fail the same way.
			a.queues = [aheadPriority][]thumbJob{}
			s.logThumbnailCacheError(err)
		}
		a.mu.Unlock()
	}
}

// drawJob draws one thumbnail, if it's still wanted and not there yet.
// more says the job has a next page. Only a database failure is an error: a
// file that can't be drawn is logged and passed over.
func (s *Server) drawJob(ctx context.Context, job thumbJob) (drawn, more bool, err error) {
	switch job.kind {
	case pieceThumb:
		p, err := repo.GetPieceByID(ctx, s.DB, job.id)
		if err != nil {
			return false, false, ignoreNotFound(err)
		}
		path, _ := s.drawOneAhead(ctx, p.FilePath, p.ThumbnailPage, pieceThumbKey(p.ID, p.ThumbnailPage))
		if path == "" {
			return false, false, nil
		}
		// Deleted, or its file replaced, while it was being drawn: what was
		// drawn is of the old file, under the name the new one's will have.
		now, err := repo.GetPieceByID(ctx, s.DB, job.id)
		if err != nil || now.FileHash != p.FileHash {
			os.Remove(path)
			return false, false, ignoreNotFound(err)
		}
		return true, false, nil

	case bookCover:
		b, err := repo.GetBookByID(ctx, s.DB, job.id)
		if err != nil {
			return false, false, ignoreNotFound(err)
		}
		if b.FilePath == nil || b.CoverImageHash != nil {
			return false, false, nil
		}
		path, _ := s.drawOneAhead(ctx, *b.FilePath, 1, bookThumbKey(b.ID, 1))
		return path != "", false, nil

	case bookPages:
		path, importing, err := s.bookBeingImported(ctx, job.id)
		if err != nil || !importing {
			return false, false, err
		}
		thumb, ok := s.drawOneAhead(ctx, path, job.page, bookThumbKey(job.id, job.page))
		// Confirming the import clears the book's page thumbnails but the
		// first (purgeStaleBookThumbnailsAfterImport), and deleting it
		// clears them all; one drawn meanwhile goes the same way.
		_, importing, err = s.bookBeingImported(ctx, job.id)
		if err != nil || !importing {
			if thumb != "" && (job.page > 1 || !s.bookExists(ctx, job.id)) {
				os.Remove(thumb)
			}
			return false, false, err
		}
		// A page that can't be drawn ends it: the rest would likely fail
		// too, each with its own warning.
		return thumb != "", ok && job.page < job.pages, nil
	}
	return false, false, nil
}

// bookBeingImported is the book's file, and whether it still waits to be
// split: it exists and no piece came from it yet.
func (s *Server) bookBeingImported(ctx context.Context, id int64) (string, bool, error) {
	b, err := repo.GetBookByID(ctx, s.DB, id)
	if err != nil {
		return "", false, ignoreNotFound(err)
	}
	if b.FilePath == nil {
		return "", false, nil
	}
	pieces, err := repo.CountPiecesForBook(ctx, s.DB, id)
	return *b.FilePath, err == nil && pieces == 0, err
}

func (s *Server) bookExists(ctx context.Context, id int64) bool {
	_, err := repo.GetBookByID(ctx, s.DB, id)
	return err == nil
}

// drawOneAhead draws one page into the thumbnail cache, returning where it
// is, or "" if it was there already. ok is false when it couldn't be drawn:
// its file is gone (reported at startup, internal/librarycheck), or the
// drawing failed, which is logged.
func (s *Server) drawOneAhead(ctx context.Context, src string, page int, key string) (path string, ok bool) {
	if _, err := os.Stat(filepath.Join(s.Cfg.DataDir, "cache", "thumbnails", key+".png")); err == nil {
		return "", true
	}
	if _, err := os.Stat(src); err != nil {
		return "", false
	}
	path, err := s.cachedThumbnail(ctx, src, page, ThumbnailDPI, key)
	if err != nil {
		s.Logger.Warn("drawing a thumbnail ahead of time failed", "thumbnail", key, "error", err)
		return "", false
	}
	return path, true
}

// WaitForThumbnails blocks until everything queued has been drawn — for
// tests, which must not leave one being written into a removed temp
// directory.
func (s *Server) WaitForThumbnails() {
	s.ahead.jobs.Wait()
}

func ignoreNotFound(err error) error {
	if errors.Is(err, repo.ErrNotFound) {
		return nil
	}
	return err
}

// pieceThumbKey and bookThumbKey name a page's file in the thumbnail cache.
func pieceThumbKey(id int64, page int) string { return fmt.Sprintf("piece-%d-page-%d", id, page) }
func bookThumbKey(id int64, page int) string  { return fmt.Sprintf("book-%d-page-%d", id, page) }
