package repo

import (
	"context"
	"math"
)

// PageRotations is how far Even Out Pages rotates each of a piece's crooked
// pages (migration 00052), by page: degrees, clockwise when positive. A page
// that isn't rotated has none.
type PageRotations map[int]float64

// PageRotationMax is the furthest a page is rotated, either way: the
// frontend's ROTATION_MAX, with a hair to spare for rounding.
const PageRotationMax = 3 + 1e-6

// Valid reports whether every rotation is a real one, within reach, on a page
// from 1 to pageCount.
func (t PageRotations) Valid(pageCount int) bool {
	for page, deg := range t {
		if page < 1 || page > pageCount || math.IsNaN(deg) || deg == 0 || math.Abs(deg) > PageRotationMax {
			return false
		}
	}
	return true
}

// GetPageRotations reads pieceID's rotations. Never nil.
func GetPageRotations(ctx context.Context, q Queryer, pieceID int64) (PageRotations, error) {
	rotations := PageRotations{}
	rows, err := q.QueryContext(ctx,
		`SELECT page, degrees FROM piece_page_rotations WHERE piece_id = ? ORDER BY page`, pieceID)
	if err != nil {
		return rotations, err
	}
	defer rows.Close()
	for rows.Next() {
		var page int
		var deg float64
		if err := rows.Scan(&page, &deg); err != nil {
			return rotations, err
		}
		rotations[page] = deg
	}
	return rotations, rows.Err()
}

// SetPageRotations replaces pieceID's rotations with these (none removes
// them all).
func SetPageRotations(ctx context.Context, q Queryer, pieceID int64, rotations PageRotations) error {
	if _, err := q.ExecContext(ctx, `DELETE FROM piece_page_rotations WHERE piece_id = ?`, pieceID); err != nil {
		return err
	}
	for page, deg := range rotations {
		if _, err := q.ExecContext(ctx,
			`INSERT INTO piece_page_rotations (piece_id, page, degrees) VALUES (?, ?, ?)`, pieceID, page, deg); err != nil {
			return err
		}
	}
	return nil
}
