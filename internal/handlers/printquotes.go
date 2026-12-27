package handlers

import (
	"strings"
	"unicode"
)

// printQuotes sets s's straight quotation marks and apostrophes in the forms
// print uses: “ ” and ’. For text the app composes from what was typed (a
// citation), never for showing a typed value itself. Curly ones already
// there are left alone.
//
// A straight ' is an apostrophe unless it opens a quoted phrase: it starts a
// word, and a later one ends a word before the next double quote. So
// "'Round Midnight" and "Rockin' 'Round" get apostrophes, and 'n' (Rock 'n'
// Roll) gets two.
func printQuotes(s string) string {
	r := []rune(s)
	for i, c := range r {
		switch c {
		case '"':
			r[i] = '”'
			if opensQuote(r, i) {
				r[i] = '“'
			}
		case '\'':
			r[i] = '’'
			if end := closingSingleQuote(r, i); opensQuote(r, i) && end > 0 && !strings.EqualFold(string(r[i+1:end]), "n") {
				r[i] = '‘'
			}
		}
	}
	return string(r)
}

// quoteTitle puts a title in double quotes; any double quotes inside it, of
// either form, become single ones (the standard nested-quote convention).
func quoteTitle(title string) string {
	r := []rune(title)
	for i, c := range r {
		switch c {
		case '“':
			r[i] = '‘'
		case '”':
			r[i] = '’'
		case '"':
			r[i] = '’'
			if opensQuote(r, i) {
				r[i] = '‘'
			}
		}
	}
	return "“" + string(r) + "”"
}

// opensQuote reports whether a quote at i stands where a phrase would open:
// at the start, or after a space, a bracket, a dash or another opening quote.
func opensQuote(r []rune, i int) bool {
	return i == 0 || unicode.IsSpace(r[i-1]) || strings.ContainsRune("([—–-/“‘", r[i-1])
}

// closingSingleQuote is the place of the next straight ' after i that ends a
// word, or 0 if a double quote or the end of the text comes first.
func closingSingleQuote(r []rune, i int) int {
	for j := i + 1; j < len(r); j++ {
		if strings.ContainsRune(`"“”`, r[j]) {
			return 0
		}
		if r[j] == '\'' && !unicode.IsSpace(r[j-1]) && (j+1 == len(r) || !unicode.IsLetter(r[j+1]) && !unicode.IsDigit(r[j+1])) {
			return j
		}
	}
	return 0
}
