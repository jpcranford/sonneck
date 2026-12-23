package api

import (
	"context"
	"strings"
	"time"

	"github.com/jpcranford/sonneck/internal/repo"
	"github.com/jpcranford/sonneck/internal/setlistduration"
)

// SetlistPieceSummary is the lean per-entry piece shape design doc §13's
// API surface calls for ("title, effective composer/arranger, key(s),
// duration, pageCount") — deliberately narrower than the full
// PieceResponse (no copyright/publisher/IMSLP/etc, none of which a
// setlist row shows). Composer/Arranger still go through
// repo.ResolveEffective (CLAUDE.md > Book-level soft inheritance's "one
// shared resolver, never read a book-inheritable column directly") —
// Title/Duration/PageCount/Keys are all plain, non-book-inheritable
// fields (CLAUDE.md's own Computed fields deviation for Duration; Key is
// explicitly never book-inheritable either), so those are read straight
// off the piece/entry row with no resolver needed. WorkOpusNumber is
// book-inheritable, so it's the resolved value too ("" when none), shown
// after the title on Setlist Details the way Book and Person Details do.
type SetlistPieceSummary struct {
	ID             int64      `json:"id"`
	Title          string     `json:"title"`
	WorkOpusNumber string     `json:"workOpusNumber"`
	Composer       []repo.Tag `json:"composer"`
	Arranger       []repo.Tag `json:"arranger"`
	Keys           []repo.Tag `json:"keys"`
	Duration       *int       `json:"duration"`
	PageCount      int        `json:"pageCount"`
	// The pages the Set PDF splices in: every page but those Manage Pages
	// skips (Piece.ShownRange).
	FirstPage int `json:"firstPage"`
	LastPage  int `json:"lastPage"`
}

// SetlistEntryResponse is one row of GetSetlist's own ordered "entries"
// array. Kind disambiguates piece/custom for a frontend that doesn't want
// to infer it from which optional fields are present. DisplayNumber is
// computed fresh on every read (decision 8) — nil for a non-counting
// entry (the common custom-entry case), never a stored/editable field.
type SetlistEntryResponse struct {
	ID                    int64                `json:"id"`
	Kind                  string               `json:"kind"`
	Piece                 *SetlistPieceSummary `json:"piece,omitempty"`
	CustomName            *string              `json:"customName,omitempty"`
	CustomDurationSeconds *int                 `json:"customDurationSeconds,omitempty"`
	Description           *string              `json:"description,omitempty"`
	CustomCountsAsMusic   bool                 `json:"customCountsAsMusic"`
	Role                  *string              `json:"role"`
	DisplayNumber         *int                 `json:"displayNumber"`
	// PracticeStatus is a piece entry's practice status for the setlist's
	// owner (the only account that can open it), for the program row's
	// right-click strip; omitted for a custom entry.
	PracticeStatus *string `json:"practiceStatus,omitempty"`
}

// SetlistSummaryResponse is the shape GET /api/setlists returns per row
// (Frontend surfaces item 1: name, gig date, entry/duration/page
// summary) — every total is computed at read time, never stored (design
// doc §13), same posture as EffectiveArchived itself.
type SetlistSummaryResponse struct {
	ID                   int64   `json:"id"`
	Name                 string  `json:"name"`
	GigDate              *string `json:"gigDate"`
	Archived             bool    `json:"archived"`
	EffectiveArchived    bool    `json:"effectiveArchived"`
	EntryCount           int     `json:"entryCount"`
	TotalDurationSeconds *int    `json:"totalDurationSeconds"`
	DurationEstimated    bool    `json:"durationEstimated"`
	// TotalPages is the Set PDF's page count, generated pages included;
	// the handlers set it (Server.buildSetlistResponse), since it's planned
	// in the reader's locale.
	TotalPages int `json:"totalPages"`
	// Pages are the Setlists library card's running order: the first
	// SetlistCardPageCount entries in program order, a piece by its
	// thumbnail page (and file hash, the thumbnail's cache version), a
	// custom entry by its name (drawn as its Set PDF stand-in page).
	Pages     []SetlistCardPage `json:"pages"`
	CreatedAt time.Time         `json:"createdAt"`
	UpdatedAt time.Time         `json:"updatedAt"`
}

// SetlistCardPageCount is how many entries a Setlists library card shows
// before its "+N".
const SetlistCardPageCount = 7

// SetlistCardPage is one page of a Setlists library card's running order.
type SetlistCardPage struct {
	Kind          string `json:"kind"`
	PieceID       int64  `json:"pieceId,omitempty"`
	ThumbnailPage int    `json:"thumbnailPage,omitempty"`
	FileHash      string `json:"fileHash,omitempty"`
	Name          string `json:"name,omitempty"`
}

// SetlistResponse is GET /api/setlists/{id}'s full detail — the summary
// shape plus Description and the ordered Entries themselves.
type SetlistResponse struct {
	SetlistSummaryResponse
	Description *string                `json:"description"`
	Entries     []SetlistEntryResponse `json:"entries"`
}

// setlistTotals computes entryCount/totalDurationSeconds from an
// already-loaded entry list. totalDurationSeconds is the running time from
// internal/setlistduration — a typical length assumed for any entry
// without a duration, durationEstimated reporting whether one was — and nil
// only for an empty program.
func setlistTotals(entries []repo.SetlistEntry) (entryCount int, totalDurationSeconds *int, durationEstimated bool) {
	entryCount = len(entries)
	items := make([]setlistduration.Entry, len(entries))
	for i, e := range entries {
		if e.PieceID != nil {
			items[i] = setlistduration.Entry{Seconds: e.PieceDuration, IsMusic: true}
		} else {
			items[i] = setlistduration.Entry{Seconds: e.CustomDurationSeconds, IsMusic: e.CountsAsMusic()}
		}
	}
	if entryCount > 0 {
		seconds, estimated := setlistduration.Total(items)
		totalDurationSeconds, durationEstimated = &seconds, estimated
	}
	return entryCount, totalDurationSeconds, durationEstimated
}

// BuildSetlistResponse builds GET /api/setlists/{id}'s full detail,
// resolving each piece entry's own summary and computing every entry's
// displayNumber (decision 8: a running counter over "counts as music"
// entries only, in program order — never stored).
func BuildSetlistResponse(ctx context.Context, q repo.Queryer, s *repo.Setlist) (*SetlistResponse, error) {
	entries, err := repo.ListSetlistEntries(ctx, q, s.ID)
	if err != nil {
		return nil, err
	}
	entryCount, totalDurationSeconds, durationEstimated := setlistTotals(entries)
	today := time.Now().Format("2006-01-02")

	respEntries := make([]SetlistEntryResponse, 0, len(entries))
	pages := []SetlistCardPage{}
	counter := 0
	for _, e := range entries {
		resp := SetlistEntryResponse{
			ID:                    e.ID,
			CustomDurationSeconds: e.CustomDurationSeconds,
			Description:           e.Description,
			CustomCountsAsMusic:   e.CustomCountsAsMusic,
			Role:                  e.Role,
		}
		if e.CountsAsMusic() {
			counter++
			n := counter
			resp.DisplayNumber = &n
		}
		if e.PieceID != nil {
			resp.Kind = "piece"
			summary, thumb, err := buildSetlistPieceSummary(ctx, q, *e.PieceID)
			if err != nil {
				return nil, err
			}
			resp.Piece = summary
			if len(pages) < SetlistCardPageCount {
				pages = append(pages, thumb)
			}
			userData, err := repo.GetUserPieceData(ctx, q, s.OwnerUserID, *e.PieceID)
			if err != nil {
				return nil, err
			}
			resp.PracticeStatus = userData.PracticeStatus
		} else {
			resp.Kind = "custom"
			resp.CustomName = e.CustomName
			if len(pages) < SetlistCardPageCount {
				name := ""
				if e.CustomName != nil {
					name = *e.CustomName
				}
				pages = append(pages, SetlistCardPage{Kind: "custom", Name: name})
			}
		}
		respEntries = append(respEntries, resp)
	}

	return &SetlistResponse{
		SetlistSummaryResponse: SetlistSummaryResponse{
			ID:                   s.ID,
			Name:                 s.Name,
			GigDate:              s.GigDate,
			Archived:             s.Archived,
			EffectiveArchived:    s.EffectiveArchived(today),
			EntryCount:           entryCount,
			TotalDurationSeconds: totalDurationSeconds,
			DurationEstimated:    durationEstimated,
			Pages:                pages,
			CreatedAt:            s.CreatedAt,
			UpdatedAt:            s.UpdatedAt,
		},
		Description: s.Description,
		Entries:     respEntries,
	}, nil
}

// BuildPieceSummary is the same lean piece shape, for the Practice List.
func BuildPieceSummary(ctx context.Context, q repo.Queryer, pieceID int64) (*SetlistPieceSummary, error) {
	summary, _, err := buildSetlistPieceSummary(ctx, q, pieceID)
	return summary, err
}

// BuildPieceSummaryWithPage is BuildPieceSummary with the piece's thumbnail
// page and file hash (Practice History's rows).
func BuildPieceSummaryWithPage(ctx context.Context, q repo.Queryer, pieceID int64) (*SetlistPieceSummary, SetlistCardPage, error) {
	return buildSetlistPieceSummary(ctx, q, pieceID)
}

// buildSetlistPieceSummary resolves pieceID's own lean setlist-row shape,
// and its page for a Setlists library card. Composer/Arranger go through
// repo.ResolveEffective (the one shared resolver); Keys/Duration/PageCount
// are read directly off the piece, which is correct (not a shortcut) since
// none of the three is book-inheritable.
func buildSetlistPieceSummary(ctx context.Context, q repo.Queryer, pieceID int64) (*SetlistPieceSummary, SetlistCardPage, error) {
	var thumb SetlistCardPage
	p, err := repo.GetPieceByID(ctx, q, pieceID)
	if err != nil {
		return nil, thumb, err
	}
	thumb = SetlistCardPage{Kind: "piece", PieceID: p.ID, ThumbnailPage: p.ThumbnailPage, FileHash: p.FileHash}
	eff, err := repo.ResolveEffective(ctx, q, p)
	if err != nil {
		return nil, thumb, err
	}

	first, last := p.ShownRange()
	summary := &SetlistPieceSummary{
		ID:             p.ID,
		Title:          p.Title,
		WorkOpusNumber: eff.WorkOpusNumber.Value,
		Composer:       []repo.Tag{},
		Arranger:       []repo.Tag{},
		Keys:           []repo.Tag{},
		Duration:       p.Duration,
		PageCount:      p.PageCount,
		FirstPage:      first,
		LastPage:       last,
	}
	if len(eff.Composer.IDs) > 0 {
		people, err := repo.PeopleByIDs(ctx, q, eff.Composer.IDs)
		if err != nil {
			return nil, thumb, err
		}
		summary.Composer = people
	}
	if len(eff.Arranger.IDs) > 0 {
		people, err := repo.PeopleByIDs(ctx, q, eff.Arranger.IDs)
		if err != nil {
			return nil, thumb, err
		}
		summary.Arranger = people
	}
	if len(p.KeyIDs) > 0 {
		keys, err := repo.KeysByIDs(ctx, q, p.KeyIDs)
		if err != nil {
			return nil, thumb, err
		}
		summary.Keys = keys
	}
	return summary, thumb, nil
}

// ValidateSetlistName is Setlist's one required field — same "an empty
// name is a confusing empty state everywhere it's displayed" reasoning
// ValidateBook's own bookTitle check already uses.
func ValidateSetlistName(name string) ValidationErrors {
	if strings.TrimSpace(name) == "" {
		return ValidationErrors{{Field: "name", Message: "is required"}}
	}
	return nil
}

// SetlistEntryInput is the request shape for POST /api/setlists/{id}/entries
// — either PieceID or CustomName must be set, matching the migration's own
// XOR CHECK constraint; ValidateSetlistEntryInput enforces that before it
// ever reaches the repo layer, so a caller never actually trips the raw
// CHECK constraint as an opaque 500.
type SetlistEntryInput struct {
	PieceID               *int64  `json:"pieceId"`
	CustomName            *string `json:"customName"`
	CustomDurationSeconds *int    `json:"customDurationSeconds"`
	Description           *string `json:"description"`
	CustomCountsAsMusic   bool    `json:"customCountsAsMusic"`
	Role                  *string `json:"role"`
}

// ValidateSetlistEntryInput enforces the exactly-one-of-pieceId/customName
// rule and rejects a blank custom name.
func ValidateSetlistEntryInput(in SetlistEntryInput) ValidationErrors {
	havePiece := in.PieceID != nil
	haveCustom := in.CustomName != nil && strings.TrimSpace(*in.CustomName) != ""
	if havePiece == haveCustom {
		return ValidationErrors{{Field: "pieceId", Message: "exactly one of pieceId or customName is required"}}
	}
	return nil
}
