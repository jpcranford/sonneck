-- +goose Up
-- Practice History. The days a user practiced anything at all, kept apart
-- from the pieces: piece_practice_days (migration 00033) goes with its
-- piece, but the day stays practiced. day is the user's local calendar day
-- ('YYYY-MM-DD'). piece_deleted = 1 once a piece practiced that day has been
-- deleted, so unmarking the day's remaining pieces doesn't unmark the day.
CREATE TABLE practice_days (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    piece_deleted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, day)
);

-- Every day practiced so far.
INSERT INTO practice_days (user_id, day)
SELECT DISTINCT user_id, day FROM piece_practice_days WHERE practiced = 1;

-- The weekly target as it was set over time, so a past week is judged
-- against the target of its own time. A row per change, on the user's local
-- day; the change applies to the whole week holding that day. The first
-- change also stores the target before it, dated '0001-01-01'. No rows: the
-- target has never changed, and user_settings.practice_target_days applies
-- to every week.
CREATE TABLE practice_target_changes (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    target_days INTEGER NOT NULL,
    PRIMARY KEY (user_id, day)
);

-- +goose Down
DROP TABLE practice_target_changes;
DROP TABLE practice_days;
