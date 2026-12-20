-- +goose Up
-- Binders: a user's own collections of pieces. A manual binder holds the
-- pieces added to it; a smart binder also holds every piece its saved
-- search finds. saved_query is that search, stored exactly as the Library
-- sends it to GET /api/pieces (the text and the Filter Drawer's params,
-- e.g. "query=fake+book&sheetTypeId=3&excludeUserTagId=7"), so a binder
-- always matches what the Library would; NULL means manual. Sort is not
-- part of the search: every binder keeps the sort last used on its page.
-- pin_position orders the binders pinned to the sidebar (0 first, at most
-- 5, NULL when not pinned); last_opened_at orders the rest there.
CREATE TABLE binders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    saved_query TEXT,
    sort_field TEXT NOT NULL DEFAULT 'dateAdded',
    sort_dir TEXT NOT NULL DEFAULT 'desc' CHECK (sort_dir IN ('asc', 'desc')),
    pin_position INTEGER,
    last_opened_at DATETIME,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX binders_owner ON binders(owner_user_id);

-- One row per piece a binder treats specially: hidden = 0 is a piece
-- added individually (a manual binder's whole contents), hidden = 1 a piece
-- a smart binder's search finds but that was taken out of it. A binder
-- holds (its search's matches or its added pieces) less its hidden ones.
CREATE TABLE binder_pieces (
    binder_id INTEGER NOT NULL REFERENCES binders(id) ON DELETE CASCADE,
    piece_id INTEGER NOT NULL REFERENCES pieces(id) ON DELETE CASCADE,
    hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
    added_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (binder_id, piece_id)
);
CREATE INDEX binder_pieces_piece ON binder_pieces(piece_id);

-- The sidebar's Binders section: your pins then the rest by last opened
-- ('pinnedFirst', the default), or only your pins ('onlyPinned'); at most
-- 5 either way. Checked in Go (repo.BinderSidebarModes), not by a CHECK
-- constraint: SQLite can't drop a column that carries its own CHECK.
ALTER TABLE user_settings ADD COLUMN binder_sidebar_mode TEXT NOT NULL DEFAULT 'pinnedFirst';

-- +goose Down
ALTER TABLE user_settings DROP COLUMN binder_sidebar_mode;
DROP TABLE binder_pieces;
DROP TABLE binders;
