package handlers

import (
	"database/sql"
	"net/http"
	"slices"
	"time"

	"github.com/jpcranford/sonneck/internal/api"
	"github.com/jpcranford/sonneck/internal/models"
	"github.com/jpcranford/sonneck/internal/repo"
)

// handleGetUserSettings/handleUpdateUserSettings back User Settings'
// Appearance/Library cards — the three admin-screen-visible structured
// preferences (show/hide Books in sidebar, theme, pagination mode) that
// migration 00025's user_settings table and
// repo.GetUserSettings/UpdateUserSettings have carried, with no HTTP
// surface until now. Read/write is `read`-permission only, not
// admin-gated — this is the calling user's own data, same scoping as
// Tags/Practice Status above.
//
// Decoding straight into repo.UserSettings (rather than a separate
// api.UpdateUserSettingsRequest DTO) — its JSON tags already match the wire
// shape this endpoint needs exactly, and unlike PieceWriteRequest's many
// optional fields, there's no partial-update case to represent here: the
// frontend always PATCHes the complete three-field object (read current
// values, flip one, send all three back), matching
// UpdateUserSettings' own full-replace convention.

func (s *Server) handleGetUserSettings(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionRead)
	if !ok {
		return
	}
	settings, err := repo.GetUserSettings(r.Context(), s.DB, user.ID)
	if err != nil {
		s.writeError(w, err)
		return
	}
	api.WriteData(w, http.StatusOK, settings)
}

func (s *Server) handleUpdateUserSettings(w http.ResponseWriter, r *http.Request) {
	user, ok := s.requirePermission(w, r, models.PermissionRead)
	if !ok {
		return
	}
	// Start from the stored row, so a field the request leaves out keeps its
	// value instead of resetting (an older client that doesn't know a newer
	// setting, say).
	current, err := repo.GetUserSettings(r.Context(), s.DB, user.ID)
	if err != nil {
		s.writeError(w, err)
		return
	}
	req := *current
	if err := decodeJSON(r, &req); err != nil {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "invalid request body: "+err.Error())
		return
	}
	// Checked explicitly rather than left to user_settings' own CHECK
	// constraint — a raw constraint violation would surface as an opaque
	// 500 (writeError has no special case for it, unlike ErrDuplicateName),
	// not a clean 400.
	switch req.ThemePreference {
	case "light", "dark", "system":
	default:
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "themePreference must be one of light, dark, system")
		return
	}
	switch req.ContentViewMode {
	case "paginated", "infinite":
	default:
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "contentViewMode must be one of paginated, infinite")
		return
	}
	if !slices.Contains(repo.TurnGuardChoices, req.TurnGuardMs) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "turnGuardMs must be one of 0, 250, 500, 750, 1000")
		return
	}

	if !slices.Contains(repo.ClockModes, req.ClockMode) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "clockMode must be one of clock, stopwatch")
		return
	}
	if !slices.Contains(repo.LayoutPages, req.SheetViewerPages) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "sheetViewerPages must be auto or one")
		return
	}
	if !slices.Contains(repo.LayoutTurns, req.SheetViewerTurn) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "sheetViewerTurn must be spread or slide")
		return
	}
	if !slices.Contains(repo.MetronomeShows, req.MetronomeShow) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "metronomeShow must be one of beat, tempo, icon")
		return
	}
	if !slices.Contains(repo.PracticeHistoryModes, req.PracticeHistoryMode) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "practiceHistoryMode must be daily or target")
		return
	}
	if req.PracticeTargetDays < 1 || req.PracticeTargetDays > 7 {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "practiceTargetDays must be 1 to 7")
		return
	}
	if !slices.Contains(repo.PracticeWeekStarts, req.PracticeWeekStart) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "practiceWeekStart must be sunday, monday or empty")
		return
	}

	if !slices.Contains(repo.LearningPaces, req.LearningPace) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "learningPace must be one of off, quick, steady, patient")
		return
	}
	if !slices.Contains(repo.BinderSidebarModes, req.BinderSidebarMode) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "binderSidebarMode must be pinnedFirst or onlyPinned")
		return
	}

	// A changed weekly target is also kept with its day, for Practice History
	// (repo.RecordTargetChange). ?day= is the caller's local day; an older
	// client that doesn't send it gets the server's.
	day := r.URL.Query().Get("day")
	if day == "" {
		day = time.Now().Format("2006-01-02")
	} else if !validDay(day) {
		api.WriteError(w, http.StatusBadRequest, api.CodeValidationError, "day must be YYYY-MM-DD")
		return
	}
	err = s.withTx(r.Context(), func(tx *sql.Tx) error {
		if req.PracticeTargetDays != current.PracticeTargetDays {
			if err := repo.RecordTargetChange(r.Context(), tx, user.ID, day,
				current.PracticeTargetDays, req.PracticeTargetDays); err != nil {
				return err
			}
		}
		return repo.UpdateUserSettings(r.Context(), tx, user.ID, req)
	})
	if err != nil {
		s.writeError(w, err)
		return
	}
	api.WriteData(w, http.StatusOK, req)
}
