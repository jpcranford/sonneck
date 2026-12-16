package handlers

import (
	"strings"

	"github.com/jpcranford/sonneck/internal/searchfold"
)

// The Books library's search, shared by its list, its count and its filter
// counts (listBooks, bookTextMatchClause). It matches as the People search
// does: book title, publisher and credited people's names are folded
// (search_fold — accents, case, curly apostrophes, "&" as "and"; the title
// through search_forms, so its numbers match in either spelling, "24
// Preludes" / "Twenty-Four Preludes"), and every word of the query must be
// found in one of them, in any order. bookFuzzyMatch is the last tier,
// used only when that finds nothing: typos, as piece search's last tier
// allows them (fuzzymatch). `col` qualifies the books table's columns ("b." in a query
// that joins other tables, "" for a bare FROM books).

func bookTextMatch(col, query string) (string, []any) {
	var parts []string
	var args []any
	for _, word := range searchfold.Words(query) {
		like := "%" + escapeLike(word) + "%"
		parts = append(parts, `(search_forms(`+col+`book_title) LIKE ? ESCAPE '\' OR search_fold(`+col+`publisher) LIKE ? ESCAPE '\'
			OR `+col+`id IN (SELECT book_id FROM book_composers bc JOIN people ppl ON ppl.id = bc.person_id WHERE search_fold(ppl.name) LIKE ? ESCAPE '\')
			OR `+col+`id IN (SELECT book_id FROM book_arrangers ba JOIN people ppl ON ppl.id = ba.person_id WHERE search_fold(ppl.name) LIKE ? ESCAPE '\'))`)
		args = append(args, like, like, like, like)
	}
	return strings.Join(parts, " AND "), args
}

func bookFuzzyMatch(col, query string) (string, []any) {
	folded := strings.Join(searchfold.Words(query), " ")
	if folded == "" {
		return "", nil
	}
	// The book's title, publisher and credited names as one text, so a
	// search of several words may find them across all of them.
	return `fuzzymatch(search_fold(COALESCE(` + col + `book_title, '') || ' ' || COALESCE(` + col + `publisher, '')
			|| ' ' || COALESCE((SELECT group_concat(ppl.name, ' ') FROM book_composers bc JOIN people ppl ON ppl.id = bc.person_id WHERE bc.book_id = ` + col + `id), '')
			|| ' ' || COALESCE((SELECT group_concat(ppl.name, ' ') FROM book_arrangers ba JOIN people ppl ON ppl.id = ba.person_id WHERE ba.book_id = ` + col + `id), '')), ?)`,
		[]any{folded}
}
