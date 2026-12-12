-- +goose Up
-- Adjust Note Size (the Sheet Viewer's Piece Preparation, step 3): how far
-- apart a page's staff lines are printed, as a share of the page's height.
-- Page 0 is the measurement for all pages; a page from 1 up is one measured
-- on its own. The piece's own setting, shared by every account. Checked by
-- the handler, not CHECK constraints.
CREATE TABLE piece_note_sizes (
    piece_id  INTEGER NOT NULL REFERENCES pieces(id) ON DELETE CASCADE,
    page      INTEGER NOT NULL,
    space     REAL    NOT NULL,
    PRIMARY KEY (piece_id, page)
);

-- +goose Down
DROP TABLE piece_note_sizes;
