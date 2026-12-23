-- +goose Up
-- User Settings › Sheet Viewer › Move pieces to Learning: how much practice
-- moves a piece with no status, or Want to Learn, to Learning by itself.
-- 'off', 'quick', 'steady' or 'patient' (repo.LearningPaces), checked by the
-- handler, not a CHECK constraint (a column with one can't be dropped in
-- place). 'steady' is the rule from before the setting.
ALTER TABLE user_settings ADD COLUMN learning_pace TEXT NOT NULL DEFAULT 'steady';

-- +goose Down
ALTER TABLE user_settings DROP COLUMN learning_pace;
