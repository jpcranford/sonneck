// Package searchfold puts text into one comparable form for the plain-text
// searches that don't go through FTS5 (the People library's), so a name
// matches however its accents, case, apostrophes or "&" were typed:
// "Dvorak" finds "Dvořák", "Boely" finds "Boëly", "o'brien" finds
// "O’Brien", "Rodgers and Hammerstein" finds "Rodgers & Hammerstein". FTS5's
// unicode61 tokenizer already folds accents and case for piece search.
package searchfold

import (
	"strings"
	"unicode"

	"golang.org/x/text/runes"
	"golang.org/x/text/transform"
	"golang.org/x/text/unicode/norm"
)

// Letters that don't decompose into a base letter plus a mark, spelled the
// way an English keyboard would type them.
var letters = strings.NewReplacer(
	"ø", "o", "æ", "ae", "œ", "oe", "ß", "ss", "ł", "l", "đ", "d", "ð", "d", "þ", "th", "ı", "i",
	"’", "'", "‘", "'", "ʼ", "'", "“", `"`, "”", `"`,
	"&", "and",
)

// Fold lowercases s, drops its accents and other combining marks, spells
// out the few letters that have no base letter, straightens curly quotes
// and apostrophes, and writes "&" as "and".
func Fold(s string) string {
	t := transform.Chain(norm.NFD, runes.Remove(runes.In(unicode.Mn)), norm.NFC)
	out, _, err := transform.String(t, strings.ToLower(s))
	if err != nil {
		out = strings.ToLower(s)
	}
	return letters.Replace(out)
}

// Words splits a search into the words each to be found, folded: at spaces
// and at hyphens, so "twenty-four" finds a title indexed as "twenty four"
// and "saint saens" still finds "Saint-Saëns" (whose folded name keeps its
// hyphen, which a word never crosses).
func Words(query string) []string {
	return strings.Fields(strings.ReplaceAll(Fold(query), "-", " "))
}
