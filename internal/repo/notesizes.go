package repo

import (
	"context"
	"math"
)

// NoteSizes is how large a piece's notes are printed, which Even Out Pages
// measures (migration 00045):
// the space between two staff lines as a share of the page's height, for
// all pages and for any page measured on its own.
type NoteSizes struct {
	All   *float64        `json:"all"`
	Pages map[int]float64 `json:"pages"`
}

// The space a measurement may be, as a share of the page's height: the
// frontend's ruler limits (RULER_MIN and RULER_MAX, a quarter of each, since
// the ruler spans four spaces), with a hair to spare for rounding.
const (
	NoteSizeMin = 0.002 - 1e-6
	NoteSizeMax = 0.0625 + 1e-6
)

func validSpace(v float64) bool {
	return !math.IsNaN(v) && v >= NoteSizeMin && v <= NoteSizeMax
}

// Valid reports whether n's measurements are in range, on pages from 1 to
// pageCount, with a page's own measurement only alongside one for all pages.
func (n NoteSizes) Valid(pageCount int) bool {
	if n.All != nil && !validSpace(*n.All) {
		return false
	}
	if len(n.Pages) > 0 && n.All == nil {
		return false
	}
	for page, v := range n.Pages {
		if page < 1 || page > pageCount || !validSpace(v) {
			return false
		}
	}
	return true
}

// GetNoteSizes reads pieceID's measurements. Pages is never nil.
func GetNoteSizes(ctx context.Context, q Queryer, pieceID int64) (NoteSizes, error) {
	sizes := NoteSizes{Pages: map[int]float64{}}
	rows, err := q.QueryContext(ctx,
		`SELECT page, space FROM piece_note_sizes WHERE piece_id = ? ORDER BY page`, pieceID)
	if err != nil {
		return sizes, err
	}
	defer rows.Close()
	for rows.Next() {
		var page int
		var space float64
		if err := rows.Scan(&page, &space); err != nil {
			return sizes, err
		}
		if page == 0 {
			sizes.All = &space
		} else {
			sizes.Pages[page] = space
		}
	}
	return sizes, rows.Err()
}

// SetNoteSizes replaces pieceID's measurements with these (none removes
// them all).
func SetNoteSizes(ctx context.Context, q Queryer, pieceID int64, sizes NoteSizes) error {
	if _, err := q.ExecContext(ctx, `DELETE FROM piece_note_sizes WHERE piece_id = ?`, pieceID); err != nil {
		return err
	}
	put := func(page int, space float64) error {
		_, err := q.ExecContext(ctx,
			`INSERT INTO piece_note_sizes (piece_id, page, space) VALUES (?, ?, ?)`, pieceID, page, space)
		return err
	}
	if sizes.All != nil {
		if err := put(0, *sizes.All); err != nil {
			return err
		}
	}
	for page, space := range sizes.Pages {
		if err := put(page, space); err != nil {
			return err
		}
	}
	return nil
}
