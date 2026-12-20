package repo

import (
	"context"
	"database/sql"
	"errors"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Binder is one of a user's own collections of pieces (migration 00048).
// SavedQuery is a smart binder's saved search, stored as the Library's own
// GET /api/pieces query string (the text and the Filter Drawer's params);
// nil means a manual binder. Its pieces are (the search's matches or the
// pieces added individually) less the ones hidden from it — the handlers
// work that out, since matching runs through the Library's search.
type Binder struct {
	ID           int64      `json:"id"`
	OwnerUserID  int64      `json:"-"`
	Name         string     `json:"name"`
	SavedQuery   *string    `json:"savedQuery"`
	SortField    string     `json:"sortField"`
	SortDir      string     `json:"sortDir"`
	PinPosition  *int       `json:"pinPosition"`
	LastOpenedAt *time.Time `json:"lastOpenedAt"`
	CreatedAt    time.Time  `json:"createdAt"`
	UpdatedAt    time.Time  `json:"updatedAt"`
}

// ErrValidation is a request the binder rules refuse (too many pins, a piece
// both added and hidden); writeError sends it as a 400 with its message.
type ErrValidation string

func (e ErrValidation) Error() string { return string(e) }

// expectOneRow turns an UPDATE/DELETE that touched no row (wrong id, or
// someone else's binder) into ErrNotFound.
func expectOneRow(res sql.Result, err error) error {
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// MaxPinnedBinders is how many binders the sidebar holds pinned.
const MaxPinnedBinders = 5

const binderColumns = `id, owner_user_id, name, saved_query, sort_field, sort_dir, pin_position,
	last_opened_at, created_at, updated_at`

func scanBinder(row interface{ Scan(...any) error }) (*Binder, error) {
	b := &Binder{}
	var pin sql.NullInt64
	var opened sql.NullTime
	if err := row.Scan(&b.ID, &b.OwnerUserID, &b.Name, &b.SavedQuery, &b.SortField, &b.SortDir, &pin,
		&opened, &b.CreatedAt, &b.UpdatedAt); err != nil {
		return nil, err
	}
	if pin.Valid {
		p := int(pin.Int64)
		b.PinPosition = &p
	}
	if opened.Valid {
		b.LastOpenedAt = &opened.Time
	}
	return b, nil
}

// ListBinders returns ownerUserID's binders, oldest first (callers order
// them for display).
func ListBinders(ctx context.Context, q Queryer, ownerUserID int64) ([]Binder, error) {
	rows, err := q.QueryContext(ctx, `SELECT `+binderColumns+` FROM binders WHERE owner_user_id = ? ORDER BY id`, ownerUserID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Binder
	for rows.Next() {
		b, err := scanBinder(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *b)
	}
	return out, rows.Err()
}

// GetBinder loads one of ownerUserID's binders; someone else's is
// ErrNotFound, as a setlist is.
func GetBinder(ctx context.Context, q Queryer, ownerUserID, id int64) (*Binder, error) {
	b, err := scanBinder(q.QueryRowContext(ctx, `SELECT `+binderColumns+` FROM binders WHERE id = ? AND owner_user_id = ?`, id, ownerUserID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	return b, err
}

// CreateBinder adds a binder; savedQuery nil makes a manual one. Names may
// repeat, as setlist names may.
func CreateBinder(ctx context.Context, q Queryer, ownerUserID int64, name string, savedQuery *string, sortField, sortDir string) (int64, error) {
	res, err := q.ExecContext(ctx, `INSERT INTO binders (owner_user_id, name, saved_query, sort_field, sort_dir) VALUES (?, ?, ?, ?, ?)`,
		ownerUserID, name, savedQuery, sortField, sortDir)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

// UpdateBinder sets a binder's name and saved search (nil turns it into a
// manual binder: Convert to manual binder).
func UpdateBinder(ctx context.Context, q Queryer, ownerUserID, id int64, name string, savedQuery *string) error {
	return expectOneRow(q.ExecContext(ctx, `UPDATE binders SET name = ?, saved_query = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND owner_user_id = ?`,
		name, savedQuery, id, ownerUserID))
}

// SetBinderSort remembers the sort last used on the binder's page.
func SetBinderSort(ctx context.Context, q Queryer, ownerUserID, id int64, field, dir string) error {
	return expectOneRow(q.ExecContext(ctx, `UPDATE binders SET sort_field = ?, sort_dir = ? WHERE id = ? AND owner_user_id = ?`,
		field, dir, id, ownerUserID))
}

// MarkBinderOpened stamps the binder as opened now (the sidebar's order
// for the binders that aren't pinned).
func MarkBinderOpened(ctx context.Context, q Queryer, ownerUserID, id int64) error {
	return expectOneRow(q.ExecContext(ctx, `UPDATE binders SET last_opened_at = CURRENT_TIMESTAMP WHERE id = ? AND owner_user_id = ?`,
		id, ownerUserID))
}

// DeleteBinder removes a binder; its binder_pieces rows go with it. The
// pieces themselves are untouched.
func DeleteBinder(ctx context.Context, q Queryer, ownerUserID, id int64) error {
	return expectOneRow(q.ExecContext(ctx, `DELETE FROM binders WHERE id = ? AND owner_user_id = ?`, id, ownerUserID))
}

// SetBinderPins replaces ownerUserID's pinned binders with ids, in order
// (at most MaxPinnedBinders, each one of theirs); every other binder is
// unpinned.
func SetBinderPins(ctx context.Context, q Queryer, ownerUserID int64, ids []int64) error {
	if len(ids) > MaxPinnedBinders {
		return ErrValidation("at most 5 binders can be pinned")
	}
	seen := map[int64]bool{}
	for _, id := range ids {
		if seen[id] {
			return ErrValidation("a binder can be pinned only once")
		}
		seen[id] = true
		if _, err := GetBinder(ctx, q, ownerUserID, id); err != nil {
			return err
		}
	}
	if _, err := q.ExecContext(ctx, `UPDATE binders SET pin_position = NULL WHERE owner_user_id = ?`, ownerUserID); err != nil {
		return err
	}
	for i, id := range ids {
		if _, err := q.ExecContext(ctx, `UPDATE binders SET pin_position = ? WHERE id = ?`, i, id); err != nil {
			return err
		}
	}
	return nil
}

// BinderPieceRows returns a binder's individually added and hidden pieces.
func BinderPieceRows(ctx context.Context, q Queryer, binderID int64) (added, hidden []int64, err error) {
	rows, err := q.QueryContext(ctx, `SELECT piece_id, hidden FROM binder_pieces WHERE binder_id = ? ORDER BY added_at, piece_id`, binderID)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var h bool
		if err := rows.Scan(&id, &h); err != nil {
			return nil, nil, err
		}
		if h {
			hidden = append(hidden, id)
		} else {
			added = append(added, id)
		}
	}
	return added, hidden, rows.Err()
}

// SetBinderPieces replaces a binder's added and hidden pieces whole (Edit
// Binder's Save). A piece in both lists is refused. Rows for pieces already
// kept keep their added_at, so the "individually added" order holds.
func SetBinderPieces(ctx context.Context, q Queryer, binderID int64, added, hidden []int64) error {
	state := map[int64]int{}
	for _, id := range added {
		state[id] = 0
	}
	for _, id := range hidden {
		if _, dup := state[id]; dup {
			return ErrValidation("a piece can't be both added and hidden")
		}
		state[id] = 1
	}
	rows, err := q.QueryContext(ctx, `SELECT piece_id FROM binder_pieces WHERE binder_id = ?`, binderID)
	if err != nil {
		return err
	}
	var existing []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		existing = append(existing, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, id := range existing {
		if _, keep := state[id]; !keep {
			if _, err := q.ExecContext(ctx, `DELETE FROM binder_pieces WHERE binder_id = ? AND piece_id = ?`, binderID, id); err != nil {
				return err
			}
		}
	}
	for id, h := range state {
		if _, err := q.ExecContext(ctx, `INSERT INTO binder_pieces (binder_id, piece_id, hidden) VALUES (?, ?, ?)
			ON CONFLICT (binder_id, piece_id) DO UPDATE SET hidden = excluded.hidden`, binderID, id, h); err != nil {
			return err
		}
	}
	return nil
}

// BinderPieceState is how one piece stands in a binder's own rows: added
// individually, hidden from its search, or neither.
type BinderPieceState string

const (
	BinderPieceAdded  BinderPieceState = "added"
	BinderPieceHidden BinderPieceState = "hidden"
	BinderPieceNone   BinderPieceState = "none"
)

// SetBinderPieceState sets one piece's row (Add to Binder's checkbox, and
// "Remove from <binder>").
func SetBinderPieceState(ctx context.Context, q Queryer, binderID, pieceID int64, state BinderPieceState) error {
	switch state {
	case BinderPieceNone:
		_, err := q.ExecContext(ctx, `DELETE FROM binder_pieces WHERE binder_id = ? AND piece_id = ?`, binderID, pieceID)
		return err
	case BinderPieceAdded, BinderPieceHidden:
		h := 0
		if state == BinderPieceHidden {
			h = 1
		}
		_, err := q.ExecContext(ctx, `INSERT INTO binder_pieces (binder_id, piece_id, hidden) VALUES (?, ?, ?)
			ON CONFLICT (binder_id, piece_id) DO UPDATE SET hidden = excluded.hidden`, binderID, pieceID, h)
		return err
	default:
		return ErrValidation("state must be added, hidden or none")
	}
}

// PieceBinderRows returns, for each of ownerUserID's binders with a row for
// pieceID, whether that row hides it (true) or adds it (false).
func PieceBinderRows(ctx context.Context, q Queryer, ownerUserID, pieceID int64) (map[int64]bool, error) {
	rows, err := q.QueryContext(ctx, `SELECT bp.binder_id, bp.hidden FROM binder_pieces bp
		JOIN binders b ON b.id = bp.binder_id
		WHERE b.owner_user_id = ? AND bp.piece_id = ?`, ownerUserID, pieceID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int64]bool{}
	for rows.Next() {
		var id int64
		var h bool
		if err := rows.Scan(&id, &h); err != nil {
			return nil, err
		}
		out[id] = h
	}
	return out, rows.Err()
}

// RewriteBinderQueries follows a rename, merge or delete of something a saved
// search names (a sheet type, instrument or your tag by id, a practice
// status by name): in every saved search — only ownerUserID's when given,
// for your own tags and statuses — each of params' comma-separated lists has
// oldValue replaced by newValue, or removed when newValue is nil. A param
// left empty is dropped. Without this, a binder naming a merged tag or a
// renamed status would silently stop finding its pieces.
func RewriteBinderQueries(ctx context.Context, q Queryer, ownerUserID *int64, params []string, oldValue string, newValue *string) error {
	sqlStr := `SELECT id, saved_query FROM binders WHERE saved_query IS NOT NULL`
	var args []any
	if ownerUserID != nil {
		sqlStr += ` AND owner_user_id = ?`
		args = append(args, *ownerUserID)
	}
	rows, err := q.QueryContext(ctx, sqlStr, args...)
	if err != nil {
		return err
	}
	type change struct {
		id    int64
		query string
	}
	var changes []change
	for rows.Next() {
		var id int64
		var raw string
		if err := rows.Scan(&id, &raw); err != nil {
			rows.Close()
			return err
		}
		v, err := url.ParseQuery(raw)
		if err != nil {
			continue
		}
		changed := false
		for _, p := range params {
			list := v.Get(p)
			if list == "" {
				continue
			}
			var kept []string
			seen := map[string]bool{}
			for _, part := range strings.Split(list, ",") {
				part = strings.TrimSpace(part)
				if part == oldValue {
					changed = true
					if newValue == nil {
						continue
					}
					part = *newValue
				}
				if !seen[part] {
					seen[part] = true
					kept = append(kept, part)
				}
			}
			if len(kept) == 0 {
				v.Del(p)
			} else {
				v.Set(p, strings.Join(kept, ","))
			}
		}
		if changed {
			changes = append(changes, change{id, v.Encode()})
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, c := range changes {
		if _, err := q.ExecContext(ctx, `UPDATE binders SET saved_query = ? WHERE id = ?`, c.query, c.id); err != nil {
			return err
		}
	}
	return nil
}

// rewriteBinderIDs is RewriteBinderQueries for an id-valued filter.
func rewriteBinderIDs(ctx context.Context, q Queryer, ownerUserID *int64, params []string, oldID int64, newID *int64) error {
	var nv *string
	if newID != nil {
		s := strconv.FormatInt(*newID, 10)
		nv = &s
	}
	return RewriteBinderQueries(ctx, q, ownerUserID, params, strconv.FormatInt(oldID, 10), nv)
}
