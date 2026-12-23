package repo

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"strconv"
	"strings"
)

// UserPieceData is the per-(user,piece) data — favorite/notes/practice
// status — that used to be flat columns on Piece before migration 00025
// moved them into their own tables. Fetched/written separately from
// GetPieceByID/UpdatePiece, deliberately: most GetPieceByID callers (search
// indexing, thumbnail maintenance, CSV export, the CLI) have no
// request-scoped user at all, so this stays an explicit, opt-in call made
// only by the handlers that actually need one user's view of one piece.
type UserPieceData struct {
	Favorite       bool
	UserNotes      *string
	PracticeStatus *string // status name, resolved against practice_statuses
}

// GetUserPieceData loads userID's favorite/notes/practice-status for
// pieceID. Never errors on "no rows" for any of the three — each is
// independently optional (a piece with no favorite/notes/status row simply
// reports the zero value), so this issues three narrow queries rather than
// one row-shaped query that would need awkward outer-join NULL handling.
func GetUserPieceData(ctx context.Context, q Queryer, userID, pieceID int64) (UserPieceData, error) {
	var data UserPieceData

	err := q.QueryRowContext(ctx,
		`SELECT 1 FROM piece_favorites WHERE user_id = ? AND piece_id = ?`, userID, pieceID,
	).Scan(new(int))
	switch {
	case err == nil:
		data.Favorite = true
	case errors.Is(err, sql.ErrNoRows):
		// not favorited — zero value already correct
	default:
		return data, err
	}

	err = q.QueryRowContext(ctx,
		`SELECT notes FROM piece_user_notes WHERE user_id = ? AND piece_id = ?`, userID, pieceID,
	).Scan(&data.UserNotes)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return data, err
	}

	err = q.QueryRowContext(ctx, `
		SELECT ps.name FROM piece_practice_status pps
		JOIN practice_statuses ps ON ps.id = pps.status_id
		WHERE pps.user_id = ? AND pps.piece_id = ?`, userID, pieceID,
	).Scan(&data.PracticeStatus)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return data, err
	}

	return data, nil
}

// SetUserPieceData writes userID's favorite/notes/practice-status for
// pieceID, full-replace per field (same convention as every other setter in
// this app — the caller always supplies the field's complete new state, not
// a delta). statusID is the already-resolved practice_statuses.id for
// data.PracticeStatus (nil clears it) — resolving a status *name* to an id
// (and validating it belongs to userID) is the caller's job, done once
// up front so this function never has to fail mid-write on a bad name.
func SetUserPieceData(ctx context.Context, q Queryer, userID, pieceID int64, data UserPieceData, statusID *int64) error {
	if data.Favorite {
		if _, err := q.ExecContext(ctx,
			`INSERT INTO piece_favorites (user_id, piece_id) VALUES (?, ?)
			 ON CONFLICT (user_id, piece_id) DO NOTHING`, userID, pieceID,
		); err != nil {
			return err
		}
	} else if _, err := q.ExecContext(ctx,
		`DELETE FROM piece_favorites WHERE user_id = ? AND piece_id = ?`, userID, pieceID,
	); err != nil {
		return err
	}

	if err := SetUserNotes(ctx, q, userID, pieceID, data.UserNotes); err != nil {
		return err
	}

	return SetUserPracticeStatus(ctx, q, userID, pieceID, statusID)
}

// SetUserPracticeStatus sets userID's practice status for pieceID (a
// practice_statuses id already checked to be that user's own), or clears it
// when statusID is nil — leaving their favorite and notes alone. The piece
// menu's practice status strip writes through this alone. updated_at
// (migration 00041, Currently Practicing's order on the Practice Dashboard)
// moves only when the status actually changes, so saving Edit Piece with
// the same status doesn't bump it.
func SetUserPracticeStatus(ctx context.Context, q Queryer, userID, pieceID int64, statusID *int64) error {
	if statusID != nil {
		_, err := q.ExecContext(ctx, `
			INSERT INTO piece_practice_status (user_id, piece_id, status_id, updated_at)
			VALUES (?, ?, ?, strftime('%Y-%m-%d %H:%M:%f', 'now'))
			ON CONFLICT (user_id, piece_id) DO UPDATE SET
				updated_at = CASE WHEN piece_practice_status.status_id = excluded.status_id
					THEN piece_practice_status.updated_at ELSE excluded.updated_at END,
				status_id = excluded.status_id`,
			userID, pieceID, *statusID,
		)
		return err
	}
	_, err := q.ExecContext(ctx,
		`DELETE FROM piece_practice_status WHERE user_id = ? AND piece_id = ?`, userID, pieceID,
	)
	return err
}

// SetUserNotes sets userID's notes on pieceID; empty or nil clears them.
func SetUserNotes(ctx context.Context, q Queryer, userID, pieceID int64, notes *string) error {
	if notes != nil && *notes != "" {
		_, err := q.ExecContext(ctx, `
			INSERT INTO piece_user_notes (user_id, piece_id, notes) VALUES (?, ?, ?)
			ON CONFLICT (user_id, piece_id) DO UPDATE SET notes = excluded.notes`,
			userID, pieceID, *notes,
		)
		return err
	}
	_, err := q.ExecContext(ctx,
		`DELETE FROM piece_user_notes WHERE user_id = ? AND piece_id = ?`, userID, pieceID,
	)
	return err
}

// PracticeSettings is one user's Sheet Viewer settings for one piece
// (migration 00032): the page's look — photo filters and the edge margin —
// and whether the notes bar shows (migration 00034: nil when the user
// hasn't chosen for this piece, so it follows UserSettings.NotesBarDefault).
// The clock's settings are per account
// instead (UserSettings). JSON tags match GET/PUT
// /api/pieces/{id}/practice-settings.
type PracticeSettings struct {
	// Brightness and Contrast are percentages, PhotoStepMin…PhotoStepMax in
	// steps of PhotoStep.
	Brightness    int   `json:"brightness"`
	Contrast      int   `json:"contrast"`
	Grayscale     bool  `json:"grayscale"`
	Invert        bool  `json:"invert"`
	EdgeMargin    bool  `json:"edgeMargin"`
	NotesBarShown *bool `json:"notesBarShown"`
	// HiddenColors (migration 00035): the annotation colors hidden on this
	// piece, bit i for color i.
	HiddenColors int `json:"hiddenColors"`
	// Metronome (migration 00037): nil until the user changes the
	// metronome on this piece; the viewer then starts it from the piece's
	// own BPM and beats per measure.
	Metronome *MetronomeSettings `json:"metronome"`
	// The page layout on screens big enough for more than one page
	// (migration 00038): Pages is one of LayoutPages and Turn one of
	// LayoutTurns, each nil to follow the user's default
	// (UserSettings.SheetViewerPages/Turn). FirstAlone shows page 1 by
	// itself; Links lists each page kept in one spread with the next (4
	// keeps 4 and 5 together), ascending, never nil. Both only matter when
	// turning by spread.
	Pages      *string `json:"pages"`
	Turn       *string `json:"turn"`
	FirstAlone bool    `json:"firstAlone"`
	Links      []int   `json:"links"`
	// ShowOriginal (migration 00043): Display's Show original pages, the
	// piece's pages as they are instead of trimmed. On until the user does
	// a step of Piece Preparation on the piece themselves.
	ShowOriginal bool `json:"showOriginal"`
}

// The Display panel's choices: as many pages as fit or one, and turning by
// spread or sliding a page at a time.
var (
	LayoutPages = []string{"auto", "one"}
	LayoutTurns = []string{"spread", "slide"}
)

// isDefault reports whether s is what a piece the user never adjusted has.
func (s PracticeSettings) isDefault() bool {
	return s.Brightness == 100 && s.Contrast == 100 && !s.Grayscale && !s.Invert && !s.EdgeMargin &&
		s.NotesBarShown == nil && s.HiddenColors == 0 && s.Metronome == nil &&
		s.Pages == nil && s.Turn == nil && !s.FirstAlone && len(s.Links) == 0 && s.ShowOriginal
}

// The links as stored ("4,9"), and back.
func joinLinks(links []int) any {
	if len(links) == 0 {
		return nil
	}
	parts := make([]string, len(links))
	for i, l := range links {
		parts[i] = strconv.Itoa(l)
	}
	return strings.Join(parts, ",")
}

func splitLinks(stored string) []int {
	links := []int{}
	for _, part := range strings.Split(stored, ",") {
		if n, err := strconv.Atoi(part); err == nil {
			links = append(links, n)
		}
	}
	slices.Sort(links)
	return links
}

// MetronomeSettings is the Sheet Viewer metronome's setting for one piece.
type MetronomeSettings struct {
	BPM int `json:"bpm"`
	// Levels has one entry per beat: 0 silent, 1 played, 2 accented.
	Levels []int `json:"levels"`
	// Subdivision is the clicks per beat: 1, 2, 3 (triplets) or 4.
	Subdivision int `json:"subdivision"`
}

// The metronome's limits, matching the frontend's lib/metronome.ts.
const (
	MetronomeMinBPM         = 30
	MetronomeMaxBPM         = 300
	MetronomeMaxBeats       = 12
	MetronomeMaxSubdivision = 4
)

// Valid reports whether m is within the metronome's limits.
func (m MetronomeSettings) Valid() bool {
	if m.BPM < MetronomeMinBPM || m.BPM > MetronomeMaxBPM {
		return false
	}
	if m.Subdivision < 1 || m.Subdivision > MetronomeMaxSubdivision {
		return false
	}
	if len(m.Levels) < 1 || len(m.Levels) > MetronomeMaxBeats {
		return false
	}
	for _, l := range m.Levels {
		if l < 0 || l > 2 {
			return false
		}
	}
	return true
}

// metronomeBeats stores beat levels as a string of digits ("2111").
func metronomeBeats(levels []int) string {
	b := make([]byte, len(levels))
	for i, l := range levels {
		b[i] = byte('0' + l)
	}
	return string(b)
}

func metronomeLevels(beats string) []int {
	levels := make([]int, len(beats))
	for i := range beats {
		levels[i] = int(beats[i] - '0')
	}
	return levels
}

// The photo panel's brightness/contrast range, in percent.
const (
	PhotoStepMin = 50
	PhotoStepMax = 150
	PhotoStep    = 10
)

// DefaultPracticeSettings is what a piece the user has never adjusted uses.
var DefaultPracticeSettings = PracticeSettings{Brightness: 100, Contrast: 100, Links: []int{}, ShowOriginal: true}

// GetPracticeSettings loads userID's settings for pieceID, or the defaults
// when there are none.
func GetPracticeSettings(ctx context.Context, q Queryer, userID, pieceID int64) (PracticeSettings, error) {
	s := DefaultPracticeSettings
	var bpm, subdivision sql.NullInt64
	var beats, links sql.NullString
	err := q.QueryRowContext(ctx, `
		SELECT brightness, contrast, grayscale, invert, edge_margin, notes_bar, hidden_colors,
			metronome_bpm, metronome_beats, metronome_subdivision, pages, turn, first_alone, links, show_original
		FROM piece_practice_settings WHERE user_id = ? AND piece_id = ?`, userID, pieceID,
	).Scan(&s.Brightness, &s.Contrast, &s.Grayscale, &s.Invert, &s.EdgeMargin, &s.NotesBarShown, &s.HiddenColors,
		&bpm, &beats, &subdivision, &s.Pages, &s.Turn, &s.FirstAlone, &links, &s.ShowOriginal)
	if errors.Is(err, sql.ErrNoRows) {
		return DefaultPracticeSettings, nil
	}
	s.Links = []int{}
	if links.Valid {
		s.Links = splitLinks(links.String)
	}
	if bpm.Valid && beats.Valid && subdivision.Valid {
		s.Metronome = &MetronomeSettings{
			BPM:         int(bpm.Int64),
			Levels:      metronomeLevels(beats.String),
			Subdivision: int(subdivision.Int64),
		}
	}
	return s, err
}

// SetPracticeSettings writes userID's full settings for pieceID
// (full-replace). Settings back at the defaults remove the row, so the
// table only holds pieces someone actually adjusted.
func SetPracticeSettings(ctx context.Context, q Queryer, userID, pieceID int64, s PracticeSettings) error {
	if s.isDefault() {
		_, err := q.ExecContext(ctx,
			`DELETE FROM piece_practice_settings WHERE user_id = ? AND piece_id = ?`, userID, pieceID,
		)
		return err
	}
	var bpm, beats, subdivision any
	if m := s.Metronome; m != nil {
		bpm, beats, subdivision = m.BPM, metronomeBeats(m.Levels), m.Subdivision
	}
	_, err := q.ExecContext(ctx, `
		INSERT INTO piece_practice_settings
			(user_id, piece_id, brightness, contrast, grayscale, invert, edge_margin, notes_bar, hidden_colors,
				metronome_bpm, metronome_beats, metronome_subdivision, pages, turn, first_alone, links, show_original)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (user_id, piece_id) DO UPDATE SET
			brightness = excluded.brightness, contrast = excluded.contrast,
			grayscale = excluded.grayscale, invert = excluded.invert,
			edge_margin = excluded.edge_margin, notes_bar = excluded.notes_bar,
			hidden_colors = excluded.hidden_colors, metronome_bpm = excluded.metronome_bpm,
			metronome_beats = excluded.metronome_beats, metronome_subdivision = excluded.metronome_subdivision,
			pages = excluded.pages, turn = excluded.turn, first_alone = excluded.first_alone,
			links = excluded.links, show_original = excluded.show_original`,
		userID, pieceID, s.Brightness, s.Contrast, s.Grayscale, s.Invert, s.EdgeMargin, s.NotesBarShown, s.HiddenColors,
		bpm, beats, subdivision, s.Pages, s.Turn, s.FirstAlone, joinLinks(s.Links), s.ShowOriginal,
	)
	return err
}

// DeleteUserPieceData removes every per-user row for pieceID across all
// users, not just one — called from handleDeletePiece alongside DeletePiece
// itself. ON DELETE CASCADE on piece_id already covers this in principle,
// but these three tables key on pieceID a plain DELETE FROM pieces WHERE id
// = ? already cascades correctly on its own; this function exists only for
// symmetry with callers that delete a piece's per-user data without also
// deleting the piece row itself (there are none today) — kept minimal
// rather than half-built for a case that doesn't exist yet.

// PracticeStatus is a per-user practice-status row — same id+name wire
// shape as repo.Tag (JSON tags included, so this can be returned directly
// from a handler the same way Tag already is), plus IconKey (migration
// 00026) — nil for anything but the five seeded defaults, which the
// frontend's own PRACTICE_STATUS_ICON_COMPONENTS map (User Settings) keys
// by. Durable and rename-proof by construction: RenamePracticeStatus only
// ever touches `name`.
type PracticeStatus struct {
	ID      int64   `json:"id"`
	Name    string  `json:"name"`
	IconKey *string `json:"iconKey"`
}

// ListPracticeStatuses returns userID's own practice statuses, alphabetical
// — same convention ListUserTags already uses for its combobox/settings
// list.
func ListPracticeStatuses(ctx context.Context, q Queryer, userID int64) ([]PracticeStatus, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT id, name, icon_key FROM practice_statuses WHERE owner_user_id = ? ORDER BY name`, userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	statuses := []PracticeStatus{}
	for rows.Next() {
		var s PracticeStatus
		if err := rows.Scan(&s.ID, &s.Name, &s.IconKey); err != nil {
			return nil, err
		}
		statuses = append(statuses, s)
	}
	return statuses, rows.Err()
}

// FindPracticeStatusByName resolves a status name to its id, scoped to
// userID's own set — used both to validate a piece write's practiceStatus
// field and to resolve the merge-target id on delete. ok is false (with no
// error) when userID has no status by that name; callers treat that as a
// validation failure, not an infrastructure error.
func FindPracticeStatusByName(ctx context.Context, q Queryer, userID int64, name string) (id int64, ok bool, err error) {
	err = q.QueryRowContext(ctx,
		`SELECT id FROM practice_statuses WHERE owner_user_id = ? AND name = ?`, userID, name,
	).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, err
	}
	return id, true, nil
}

// CreatePracticeStatus adds a new status owned by userID — blank-name
// rejection is the caller's job (api.ValidateTagName), duplicate-name
// rejection (within that user's own set) is this function's, via
// createNamedRow (internal/repo/lookup.go), returning ErrDuplicateName
// rather than surfacing the table's own UNIQUE constraint as an opaque 500.
func CreatePracticeStatus(ctx context.Context, q Queryer, userID int64, name string) (int64, error) {
	return createNamedRow(ctx, q, "practice_statuses", "owner_user_id", name, userID)
}

// RenamePracticeStatus changes statusID's display name within userID's own
// set (User Settings' Practice Status card) — via
// renameNamedRow (internal/repo/lookup.go), same duplicate/ownership
// guarantees as RenameUserTag. Not indexed in pieces_fts (unlike a tag
// rename), so no search-index resync is needed here.
func RenamePracticeStatus(ctx context.Context, q Queryer, userID, statusID int64, name string) error {
	var oldName string
	if err := q.QueryRowContext(ctx, `SELECT name FROM practice_statuses WHERE id = ? AND owner_user_id = ?`, statusID, userID).Scan(&oldName); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return ErrNotFound
		}
		return err
	}
	if err := renameNamedRow(ctx, q, "practice_statuses", "owner_user_id", userID, statusID, name); err != nil {
		return err
	}
	// A saved search names the status by name, so it follows the rename.
	return RewriteBinderQueries(ctx, q, &userID, []string{"practiceStatus", "excludePracticeStatus"}, oldName, &name)
}

// DeletePracticeStatus removes statusID (already confirmed to belong to
// userID by the caller). mergeIntoID present means every piece_practice_status
// row pointing at statusID is repointed to mergeIntoID first, in the same
// transaction — same merge-then-delete shape Admin Settings' lookup-table
// delete/merge already uses; nil means delete outright, and affected pieces
// simply lose that status via ON DELETE CASCADE.
func DeletePracticeStatus(ctx context.Context, q Queryer, statusID int64, mergeIntoID *int64) error {
	if mergeIntoID != nil {
		if _, err := q.ExecContext(ctx, `
			UPDATE piece_practice_status SET status_id = ?
			WHERE status_id = ? AND piece_id NOT IN (
				SELECT piece_id FROM piece_practice_status WHERE status_id = ?
			)`, *mergeIntoID, statusID, *mergeIntoID,
		); err != nil {
			return err
		}
		// Any row left pointing at statusID at this point belongs to a piece
		// that already also had mergeIntoID set (impossible under this
		// table's own PRIMARY KEY (user_id, piece_id) — a piece can only
		// ever have one status per user — but deleted defensively rather
		// than assumed away) or the UPDATE above already moved it; either
		// way the plain DELETE TABLE below (via ON DELETE CASCADE, once
		// practice_statuses itself is deleted) cleans up whatever remains.
	}
	// Saved searches name a status by its name (as the Library's filter
	// does), within its owner's binders.
	var owner int64
	var oldName string
	if err := q.QueryRowContext(ctx, `SELECT owner_user_id, name FROM practice_statuses WHERE id = ?`, statusID).Scan(&owner, &oldName); err != nil {
		return err
	}
	var newName *string
	if mergeIntoID != nil {
		var n string
		if err := q.QueryRowContext(ctx, `SELECT name FROM practice_statuses WHERE id = ?`, *mergeIntoID).Scan(&n); err != nil {
			return err
		}
		newName = &n
	}
	if err := RewriteBinderQueries(ctx, q, &owner, []string{"practiceStatus", "excludePracticeStatus"}, oldName, newName); err != nil {
		return err
	}
	_, err := q.ExecContext(ctx, `DELETE FROM practice_statuses WHERE id = ?`, statusID)
	return err
}

// --- User settings ---

// UserSettings is the small fixed set of admin-screen-visible per-user
// preferences (migration 00025's user_settings table). JSON tags included
// (same convention as PracticeStatus/Tag) — GET/PATCH /api/user-settings
// return/accept this shape directly.
type UserSettings struct {
	ShowBooksInSidebar bool   `json:"showBooksInSidebar"`
	ThemePreference    string `json:"themePreference"`
	ContentViewMode    string `json:"contentViewMode"`
	// DarkModeScores inverts sheet-music page images while the dark theme
	// is on (migration 00030). Applied entirely in the frontend.
	DarkModeScores bool `json:"darkModeScores"`
	// TurnGuardMs is the Sheet Viewer's double-turn guard (migration
	// 00031): a second page turn the same way within this many milliseconds
	// is ignored; 0 is off. One of TurnGuardChoices.
	TurnGuardMs int `json:"turnGuardMs"`
	// The Sheet Viewer's clock (migration 00032), the same on every piece:
	// whether it shows, ClockModes, and the clock's seconds (the stopwatch
	// always shows them).
	ClockShown   bool   `json:"clockShown"`
	ClockMode    string `json:"clockMode"`
	ClockSeconds bool   `json:"clockSeconds"`
	// TrackPractice (migration 00033): off, the Sheet Viewer marks nothing
	// practiced and records nothing.
	TrackPractice bool `json:"trackPractice"`
	// LearningPace (migration 00051): how much practice moves a piece to
	// Learning by itself, one of LearningPaces.
	LearningPace string `json:"learningPace"`
	// NotesBarDefault (migration 00034): whether the notes bar shows on a
	// piece whose banner the user hasn't set (PracticeSettings.NotesBarShown
	// nil).
	NotesBarDefault bool `json:"notesBarDefault"`
	// GhostMarks (migration 00035): a hidden annotation color's marks stay
	// as faint ghosts.
	GhostMarks bool `json:"ghostMarks"`
	// KeepAwake (migration 00046): while the Sheet Viewer is open, the
	// device's display doesn't dim or sleep. Applied in the frontend.
	KeepAwake bool `json:"keepAwake"`
	// MetronomeShow (migration 00037): what the Sheet Viewer metronome's
	// toolbar button shows beside its icon, one of MetronomeShows.
	MetronomeShow string `json:"metronomeShow"`
	// The Display panel's defaults for a piece whose own Pages or Turn
	// isn't set (migration 00038): one of LayoutPages, one of LayoutTurns.
	SheetViewerPages string `json:"sheetViewerPages"`
	SheetViewerTurn  string `json:"sheetViewerTurn"`
	// The Practice Dashboard week's Customize settings (migration 00041):
	// one of PracticeHistoryModes; the weekly target in days (1–7); and the
	// week's first day, one of PracticeWeekStarts ("" follows the
	// browser's locale).
	PracticeHistoryMode string `json:"practiceHistoryMode"`
	PracticeTargetDays  int    `json:"practiceTargetDays"`
	PracticeWeekStart   string `json:"practiceWeekStart"`
	// BinderSidebarMode (migration 00048): the sidebar's Binders section
	// shows your pins then the rest by last opened, or only your pins; one
	// of BinderSidebarModes.
	BinderSidebarMode string `json:"binderSidebarMode"`
}

// BinderSidebarModes are the sidebar Binders section's choices.
var BinderSidebarModes = []string{"pinnedFirst", "onlyPinned"}

// PracticeHistoryModes are the dashboard week's modes: the last 7 days, or
// this week toward a target.
var PracticeHistoryModes = []string{"daily", "target"}

// PracticeWeekStarts are the week's first-day choices; "" follows the
// browser's locale.
var PracticeWeekStarts = []string{"", "sunday", "monday"}

// MetronomeShows are the metronome button's choices: the beat playing, the
// tempo, or the icon alone.
var MetronomeShows = []string{"beat", "tempo", "icon"}

// ClockModes are the Sheet Viewer clock's modes.
var ClockModes = []string{"clock", "stopwatch"}

// TurnGuardChoices are the double-turn guard's allowed values, in ms.
var TurnGuardChoices = []int{0, 250, 500, 750, 1000}

// GetUserSettings loads userID's settings row — always exists once the
// user does (seeded at account creation, same as practice_statuses).
func GetUserSettings(ctx context.Context, q Queryer, userID int64) (*UserSettings, error) {
	s := &UserSettings{}
	err := q.QueryRowContext(ctx, `
		SELECT show_books_in_sidebar, theme_preference, content_view_mode, dark_mode_scores,
			sheet_viewer_turn_guard_ms, sheet_viewer_clock_shown, sheet_viewer_clock_mode,
			sheet_viewer_clock_seconds, track_practice, sheet_viewer_notes_bar_default,
			sheet_viewer_ghost_marks, sheet_viewer_metronome_show, sheet_viewer_pages, sheet_viewer_turn,
			practice_history_mode, practice_target_days, practice_week_start, sheet_viewer_keep_awake,
			binder_sidebar_mode, learning_pace
		FROM user_settings WHERE user_id = ?`, userID,
	).Scan(&s.ShowBooksInSidebar, &s.ThemePreference, &s.ContentViewMode, &s.DarkModeScores, &s.TurnGuardMs,
		&s.ClockShown, &s.ClockMode, &s.ClockSeconds, &s.TrackPractice, &s.NotesBarDefault, &s.GhostMarks,
		&s.MetronomeShow, &s.SheetViewerPages, &s.SheetViewerTurn,
		&s.PracticeHistoryMode, &s.PracticeTargetDays, &s.PracticeWeekStart, &s.KeepAwake,
		&s.BinderSidebarMode, &s.LearningPace)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return s, nil
}

// UpdateUserSettings writes userID's full settings row (full-replace, same
// convention as every other settings-style write in this app).
func UpdateUserSettings(ctx context.Context, q Queryer, userID int64, s UserSettings) error {
	_, err := q.ExecContext(ctx, `
		UPDATE user_settings SET show_books_in_sidebar = ?, theme_preference = ?, content_view_mode = ?,
			dark_mode_scores = ?, sheet_viewer_turn_guard_ms = ?, sheet_viewer_clock_shown = ?,
			sheet_viewer_clock_mode = ?, sheet_viewer_clock_seconds = ?, track_practice = ?,
			sheet_viewer_notes_bar_default = ?, sheet_viewer_ghost_marks = ?, sheet_viewer_metronome_show = ?,
			sheet_viewer_pages = ?, sheet_viewer_turn = ?,
			practice_history_mode = ?, practice_target_days = ?, practice_week_start = ?,
			sheet_viewer_keep_awake = ?, binder_sidebar_mode = ?, learning_pace = ?
		WHERE user_id = ?`,
		s.ShowBooksInSidebar, s.ThemePreference, s.ContentViewMode, s.DarkModeScores, s.TurnGuardMs,
		s.ClockShown, s.ClockMode, s.ClockSeconds, s.TrackPractice, s.NotesBarDefault, s.GhostMarks,
		s.MetronomeShow, s.SheetViewerPages, s.SheetViewerTurn,
		s.PracticeHistoryMode, s.PracticeTargetDays, s.PracticeWeekStart, s.KeepAwake,
		s.BinderSidebarMode, s.LearningPace, userID,
	)
	return err
}

// SeedNewUserData creates a fresh user's practice_statuses (the same five
// defaults every existing account was seeded with) and user_settings row —
// called once at account creation (OIDC's first-login provisioning is the
// real caller; not exercised by none/singlepass, which never creates a
// second account).
func SeedNewUserData(ctx context.Context, q Queryer, userID int64) error {
	// sidebar_slot/icon_key (migration 00026) — same assignment the
	// migration's own backfill gives every existing account's rows, kept in
	// sync deliberately rather than shared: this is a one-time INSERT
	// literal, that migration is a one-time UPDATE, and there's no third
	// call site that would justify factoring the mapping out.
	defaults := []struct {
		name        string
		sidebarSlot *string
		iconKey     *string
	}{
		{"Want to Learn", ptr("want_to_learn"), ptr("want_to_learn")},
		{"Learning", ptr("practicing"), ptr("learning")},
		{"Stalled", ptr("practicing"), ptr("stalled")},
		{"Learned", ptr("learned"), ptr("learned")},
		{"Dropped", nil, ptr("dropped")},
	}
	for _, d := range defaults {
		if _, err := q.ExecContext(ctx,
			`INSERT INTO practice_statuses (owner_user_id, name, sidebar_slot, icon_key) VALUES (?, ?, ?, ?)`,
			userID, d.name, d.sidebarSlot, d.iconKey,
		); err != nil {
			return err
		}
	}
	_, err := q.ExecContext(ctx, `INSERT INTO user_settings (user_id) VALUES (?)`, userID)
	return err
}

func ptr(s string) *string { return &s }
