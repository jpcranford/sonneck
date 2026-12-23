package handlers

import (
	"net/http"

	"github.com/jpcranford/sonneck/internal/api"
	"github.com/jpcranford/sonneck/internal/repo"
)

// Practice History (opened from the Practice Dashboard's week): the caller's
// whole practice log in one request, the page working out weeks, streaks and
// recency itself (frontend lib/practiceHistory.ts). Gated `read` then
// `practice` like the dashboard. Track practice being off changes nothing
// here: it stops recording, and what was recorded before still shows.

type practiceHistoryPiece struct {
	ID            int64      `json:"id"`
	Title         string     `json:"title"`
	Composer      []repo.Tag `json:"composer"`
	Arranger      []repo.Tag `json:"arranger"`
	ThumbnailPage int        `json:"thumbnailPage"`
	FileHash      string     `json:"fileHash"`
}

type practiceHistoryResponse struct {
	// Every practiced day through ?day=, oldest first. A day with no pieces
	// was practiced on pieces since deleted.
	Days []repo.PracticeDay `json:"days"`
	// Every piece the days name.
	Pieces []practiceHistoryPiece `json:"pieces"`
	// The caller's setlists whose gig date has come, archived included.
	Gigs []repo.PastGig `json:"gigs"`
	// The weekly target over time, oldest first, never empty.
	Targets []repo.TargetChange `json:"targets"`
}

func (s *Server) handlePracticeHistory(w http.ResponseWriter, r *http.Request) {
	user, ok := s.practiceUser(w, r)
	if !ok {
		return
	}
	day := r.URL.Query().Get("day")
	if !validDay(day) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "day must be YYYY-MM-DD")
		return
	}
	ctx := r.Context()
	resp := practiceHistoryResponse{Pieces: []practiceHistoryPiece{}}
	var err error
	if resp.Days, err = repo.ListPracticeDays(ctx, s.DB, user.ID, day); err != nil {
		s.writeError(w, err)
		return
	}
	if resp.Gigs, err = repo.ListPastGigs(ctx, s.DB, user.ID, day); err != nil {
		s.writeError(w, err)
		return
	}
	if resp.Targets, err = repo.ListTargetChanges(ctx, s.DB, user.ID); err != nil {
		s.writeError(w, err)
		return
	}
	seen := map[int64]bool{}
	for _, d := range resp.Days {
		for _, id := range d.PieceIDs {
			if seen[id] {
				continue
			}
			seen[id] = true
			summary, thumb, err := api.BuildPieceSummaryWithPage(ctx, s.DB, id)
			if err != nil {
				s.writeError(w, err)
				return
			}
			resp.Pieces = append(resp.Pieces, practiceHistoryPiece{
				ID: id, Title: summary.Title, Composer: summary.Composer, Arranger: summary.Arranger,
				ThumbnailPage: thumb.ThumbnailPage, FileHash: thumb.FileHash,
			})
		}
	}
	api.WriteData(w, http.StatusOK, resp)
}
