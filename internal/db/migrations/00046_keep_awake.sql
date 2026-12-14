-- +goose Up
-- User Settings › Sheet Viewer › Keep the screen awake: while the viewer is
-- open, the device's display doesn't dim or sleep. On by default.
ALTER TABLE user_settings ADD COLUMN sheet_viewer_keep_awake INTEGER NOT NULL DEFAULT 1;

-- +goose Down
ALTER TABLE user_settings DROP COLUMN sheet_viewer_keep_awake;
