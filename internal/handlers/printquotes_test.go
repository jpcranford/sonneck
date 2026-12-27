package handlers

import "testing"

func TestPrintQuotes(t *testing.T) {
	for in, want := range map[string]string{
		`The Reaper's Song`:                 `The Reaper’s Song`,
		`24 Pièces pour l'orgue`:            `24 Pièces pour l’orgue`,
		`"Jelly Roll" Morton`:               `“Jelly Roll” Morton`,
		`'Round Midnight`:                   `’Round Midnight`,
		`Rockin' 'Round the Christmas Tree`: `Rockin’ ’Round the Christmas Tree`,
		`Rock 'n' Roll`:                     `Rock ’n’ Roll`,
		`'Tain't What You Do`:               `’Tain’t What You Do`,
		`Theme from 'Howl's Moving Castle'`: `Theme from ‘Howl’s Moving Castle’`,
		`“'S Wonderful”, Musicians' Press`:  `“’S Wonderful”, Musicians’ Press`,
		`(the "Pathétique")`:                `(the “Pathétique”)`,
		`“Salut d’amour”`:                   `“Salut d’amour”`,
		``:                                  ``,
	} {
		if got := printQuotes(in); got != want {
			t.Errorf("printQuotes(%s) = %s, want %s", in, got, want)
		}
	}
}

func TestQuoteTitle(t *testing.T) {
	for in, want := range map[string]string{
		`Toccata`:                          `“Toccata”`,
		`"Minute" Waltz`:                   `“‘Minute’ Waltz”`,
		`Sonata No. 8 "Pathétique," II.`:   `“Sonata No. 8 ‘Pathétique,’ II.”`,
		`Life from “Howl’s Moving Castle”`: `“Life from ‘Howl’s Moving Castle’”`,
		`Life from "Howl's Moving Castle"`: `“Life from ‘Howl’s Moving Castle’”`,
		`'S Wonderful`:                     `“’S Wonderful”`,
	} {
		if got := printQuotes(quoteTitle(in)); got != want {
			t.Errorf("title %s = %s, want %s", in, got, want)
		}
	}
}
