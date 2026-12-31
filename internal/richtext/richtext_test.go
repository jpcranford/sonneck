package richtext

import (
	"os"
	"regexp"
	"strconv"
	"testing"
)

// The web app and the PDFs each have their own copy of the shortcode list.
func TestShortcodesMatchFrontend(t *testing.T) {
	src, err := os.ReadFile("../../frontend/src/lib/musicEmoji.ts")
	if err != nil {
		t.Fatalf("reading the frontend list: %v", err)
	}
	entry := regexp.MustCompile(`(?m)^  '?([^\s':]+)'?: '\\u([0-9A-F]{4})',$`)
	frontend := map[string]rune{}
	for _, m := range entry.FindAllStringSubmatch(string(src), -1) {
		cp, err := strconv.ParseInt(m[2], 16, 32)
		if err != nil {
			t.Fatal(err)
		}
		frontend[m[1]] = rune(cp)
	}
	if len(frontend) == 0 {
		t.Fatal("found no shortcodes in musicEmoji.ts: has its layout changed?")
	}
	for code, r := range frontend {
		if Shortcodes[code] != r {
			t.Errorf(":%s: is U+%04X on the web, U+%04X here", code, r, Shortcodes[code])
		}
	}
	for code := range Shortcodes {
		if _, ok := frontend[code]; !ok {
			t.Errorf(":%s: is here but not on the web", code)
		}
	}
}

func TestParse_Notes(t *testing.T) {
	words := func(s string) []Word { return Parse(s, false)[0].Words }

	got := words("Feel it at :q.: = 104")
	if got[3].Text != string(rune(0xF8D1)) || !got[3].Symbol {
		t.Errorf("dotted quarter = %+v, want its symbol", got[3])
	}
	// A time typed into a note isn't a sixteenth.
	for _, s := range []string{"1:16:05", "0:32:10"} {
		if w := words(s); len(w) != 1 || w[0].Text != s || w[0].Symbol {
			t.Errorf("%q = %+v, want it left alone", s, w)
		}
	}
}
