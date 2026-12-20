-- +goose Up
-- Whole books added to a binder by hand. A book here counts for every piece
-- whose source book it is, now and later, on top of a smart binder's search
-- matches; pieces hidden from the binder (binder_pieces.hidden) stay out.
-- Deleting the binder or the book removes the row.
CREATE TABLE binder_books (
    binder_id INTEGER NOT NULL REFERENCES binders(id) ON DELETE CASCADE,
    book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (binder_id, book_id)
);
CREATE INDEX idx_binder_books_book ON binder_books(book_id);

-- +goose Down
DROP INDEX IF EXISTS idx_binder_books_book;
DROP TABLE IF EXISTS binder_books;
