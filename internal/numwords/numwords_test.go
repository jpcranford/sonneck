package numwords

import "testing"

func TestToDigits(t *testing.T) {
	for in, want := range map[string]string{
		"Old Hundredth":                   "old 100th",
		"Psalm Twenty-Three":              "psalm 23",
		"The Twenty-third Psalm":          "the 23rd psalm",
		"one hundred and twenty-five":     "125",
		"Rock and Roll":                   "rock and roll",
		"Three and Four":                  "3 and 4",
		"Two Thousand Twelve":             "2012",
		"Symphony No. 5":                  "symphony no 5",
		"The Twelve Days of Christmas":    "the 12 days of christmas",
		"Second Rhapsody, First Movement": "2nd rhapsody 1st movement",
	} {
		if got := ToDigits(in); got != want {
			t.Errorf("ToDigits(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestToWords(t *testing.T) {
	for in, want := range map[string]string{
		"Old 100th":      "old one hundredth",
		"Psalm 23":       "psalm twenty three",
		"The 23rd Psalm": "the twenty third psalm",
		"11th hour":      "eleventh hour",
		"1812 Overture":  "one thousand eight hundred twelve overture",
		"BWV 10000":      "bwv 10000",
		"No. 2":          "no two",
	} {
		if got := ToWords(in); got != want {
			t.Errorf("ToWords(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestFormsFindEachOther(t *testing.T) {
	// Every word of one spelling, as typed, is among the other's indexed
	// forms — what search needs to match either way.
	pairs := [][2]string{
		{"Old Hundredth", "Old 100th"},
		{"Psalm 23", "Psalm Twenty-Three"},
		{"The 23rd Psalm", "The Twenty-Third Psalm"},
	}
	for _, p := range pairs {
		for _, dir := range [][2]string{{p[0], p[1]}, {p[1], p[0]}} {
			indexed := map[string]bool{}
			for _, w := range words(Forms(dir[0])) {
				indexed[w] = true
			}
			for _, w := range words(dir[1]) {
				if !indexed[w] {
					t.Errorf("%q indexed as %q lacks %q, so a search for %q misses it", dir[0], Forms(dir[0]), w, dir[1])
				}
			}
		}
	}
	if got := Forms("Ave Maria"); got != "Ave Maria" {
		t.Errorf("Forms with no numbers = %q, want it unchanged", got)
	}
}
