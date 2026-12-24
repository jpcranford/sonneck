-- +goose Up
-- Even Out Pages (the Sheet Viewer's Piece Preparation, step 3, which was
-- Adjust Note Size): how far a crooked page is rotated to sit level, in
-- degrees, clockwise when positive. A page that isn't rotated has no row.
-- The piece's own setting, shared by every account, beside its note sizes
-- (piece_note_sizes). Checked by the handler, not CHECK constraints.
CREATE TABLE piece_page_rotations (
    piece_id  INTEGER NOT NULL REFERENCES pieces(id) ON DELETE CASCADE,
    page      INTEGER NOT NULL,
    degrees   REAL    NOT NULL,
    PRIMARY KEY (piece_id, page)
);

-- +goose Down
DROP TABLE piece_page_rotations;
