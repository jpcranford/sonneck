package searchfold

import "testing"

func TestFold(t *testing.T) {
	for in, want := range map[string]string{
		"Dvořák":                          "dvorak",
		"Antonín Dvořák":                  "antonin dvorak",
		"Alexandre Pierre François Boëly": "alexandre pierre francois boely",
		"Saint-Saëns":                     "saint-saens",
		"Ørjan Matre":                     "orjan matre",
		"Witold Lutosławski":              "witold lutoslawski",
		"O’Brien":                         "o'brien",
		"Rodgers & Hammerstein":           "rodgers and hammerstein",
		"Schütz":                          "schutz",
		"Strauß":                          "strauss",
	} {
		if got := Fold(in); got != want {
			t.Errorf("Fold(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestWords(t *testing.T) {
	got := Words("  Twenty-Four  Préludes ")
	if len(got) != 3 || got[0] != "twenty" || got[1] != "four" || got[2] != "preludes" {
		t.Errorf("Words = %q", got)
	}
}
