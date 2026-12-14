-- +goose Up
-- Search now indexes titles and book titles in every spelling of their
-- numbers ("Old Hundredth" also as "old 100th"). Emptying the derived
-- search index makes startup's row-count check rebuild it in the new form
-- (repo.SearchIndexNeedsRebuild / RebuildSearchIndex).
DELETE FROM pieces_fts;
DELETE FROM pieces_fts_trigram;

-- +goose Down
SELECT 1;
