// Package numwords turns spelled-out numbers into digits and digits into
// words, so search treats "Old Hundredth" and "Old 100th", or "Psalm
// Twenty-Three" and "Psalm 23", as the same (repo.ResyncSearchIndex indexes
// each title in all its forms). Cardinals and ordinals both: "twenty-third"
// and "23rd". Output is for a search index only — lowercase words joined by
// single spaces, not text for display.
package numwords

import (
	"regexp"
	"strconv"
	"strings"
)

var units = []string{"zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
	"ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"}
var tens = []string{"", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"}

// Irregular ordinals; every other one adds "th" ("-y" becomes "-ieth").
var ordinalOf = map[string]string{
	"one": "first", "two": "second", "three": "third", "five": "fifth",
	"eight": "eighth", "nine": "ninth", "twelve": "twelfth",
}

// cardinal and ordinal number words, by value: "twenty" → 20, "twentieth"
// → 20 (ordinal).
var (
	wordValue    = map[string]int{}
	ordinalValue = map[string]int{}
)

func ordinal(w string) string {
	if o, ok := ordinalOf[w]; ok {
		return o
	}
	if strings.HasSuffix(w, "y") {
		return strings.TrimSuffix(w, "y") + "ieth"
	}
	return w + "th"
}

func init() {
	for i, w := range units {
		wordValue[w] = i
		ordinalValue[ordinal(w)] = i
	}
	for i, w := range tens {
		if w != "" {
			wordValue[w] = i * 10
			ordinalValue[ordinal(w)] = i * 10
		}
	}
	wordValue["hundred"], ordinalValue["hundredth"] = 100, 100
	wordValue["thousand"], ordinalValue["thousandth"] = 1000, 1000
}

var wordRe = regexp.MustCompile(`[\p{L}\p{N}]+`)
var digitsRe = regexp.MustCompile(`^(\d+)(st|nd|rd|th)?$`)

// Largest number written out as words: covers psalm, hymn and opus
// numbers, and years, without spelling out catalogue numbers.
const maxSpelled = 9999

func words(s string) []string { return wordRe.FindAllString(strings.ToLower(s), -1) }

// ToDigits is s with every spelled-out number as digits: "old hundredth"
// → "old 100th", "twenty five" → "25", "one hundred and twenty-third" →
// "123rd". A lone "and" is left alone.
func ToDigits(s string) string {
	in := words(s)
	var out []string
	for i := 0; i < len(in); {
		value, n, ord := parseNumber(in[i:])
		if n == 0 {
			out = append(out, in[i])
			i++
			continue
		}
		d := strconv.Itoa(value)
		if ord {
			d += suffix(value)
		}
		out = append(out, d)
		i += n
	}
	return strings.Join(out, " ")
}

// parseNumber reads one spelled-out number from the start of ws: its
// value, how many words it took (0 when ws doesn't start with one), and
// whether it ended in an ordinal.
func parseNumber(ws []string) (value, n int, ord bool) {
	total, current, taken := 0, 0, 0
	for i, w := range ws {
		v, isCard := wordValue[w]
		ov, isOrd := ordinalValue[w]
		if w == "and" {
			// Only inside a number, after its hundreds or thousands ("one
			// hundred and five"); "three and four" stays two numbers.
			if taken == 0 || i+1 >= len(ws) || (ws[i-1] != "hundred" && ws[i-1] != "thousand") {
				break
			}
			_, c := wordValue[ws[i+1]]
			_, o := ordinalValue[ws[i+1]]
			if !c && !o {
				break
			}
			continue
		}
		if !isCard && !isOrd {
			break
		}
		if isOrd {
			v = ov
		}
		switch {
		case v == 100:
			if current == 0 {
				current = 1
			}
			current *= 100
		case v == 1000:
			if current == 0 {
				current = 1
			}
			total += current * 1000
			current = 0
		default:
			current += v
		}
		taken = i + 1
		if isOrd {
			return total + current, taken, true
		}
	}
	return total + current, taken, false
}

func suffix(n int) string {
	if n%100 >= 11 && n%100 <= 13 {
		return "th"
	}
	switch n % 10 {
	case 1:
		return "st"
	case 2:
		return "nd"
	case 3:
		return "rd"
	}
	return "th"
}

// ToWords is s with every number in digits (up to 9999, "100th" too)
// spelled out: "old 100th" → "old one hundredth", "psalm 23" → "psalm
// twenty three".
func ToWords(s string) string {
	in := words(s)
	out := make([]string, 0, len(in))
	for _, w := range in {
		m := digitsRe.FindStringSubmatch(w)
		if m == nil {
			out = append(out, w)
			continue
		}
		v, err := strconv.Atoi(m[1])
		if err != nil || v > maxSpelled {
			out = append(out, w)
			continue
		}
		sp := spell(v)
		if m[2] != "" {
			sp[len(sp)-1] = ordinal(sp[len(sp)-1])
		}
		out = append(out, sp...)
	}
	return strings.Join(out, " ")
}

func spell(n int) []string {
	if n < 20 {
		return []string{units[n]}
	}
	var out []string
	if n >= 1000 {
		out = append(out, spell(n/1000)...)
		out = append(out, "thousand")
		if n %= 1000; n == 0 {
			return out
		}
	}
	if n >= 100 {
		out = append(out, units[n/100], "hundred")
		if n %= 100; n == 0 {
			return out
		}
	}
	if n < 20 {
		return append(out, units[n])
	}
	out = append(out, tens[n/10])
	if n%10 != 0 {
		out = append(out, units[n%10])
	}
	return out
}

// Forms is s followed by its other spellings, each only when it differs:
// the text to index so a search in either form finds it.
func Forms(s string) string {
	base := strings.Join(words(s), " ")
	parts := []string{s}
	for _, alt := range []string{ToDigits(s), ToWords(s)} {
		if alt != base && alt != "" {
			parts = append(parts, alt)
		}
	}
	return strings.Join(parts, " ")
}
