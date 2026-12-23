package repo

import "testing"

// Each pace against days before the one just marked (0): the edges of its
// span, and what "back to back" and "not all in one week" leave out.
func TestLearningPaceMet(t *testing.T) {
	for _, c := range []struct {
		pace string
		ago  []int
		want bool
	}{
		{"off", []int{0, 3, 8, 9, 15, 22}, false},

		{"quick", []int{0}, false},
		{"quick", []int{0, 1}, false},     // back to back
		{"quick", []int{0, 1, 2}, true},   // three running: first and last aren't
		{"quick", []int{0, 2}, true},      //
		{"quick", []int{0, 7}, true},      // Monday, then the next Monday
		{"quick", []int{0, 13}, true},     // the last day of two weeks
		{"quick", []int{0, 14}, false},    // a day past it
		{"quick", []int{0, 1, 14}, false}, //

		{"steady", []int{0, 7}, false},
		{"steady", []int{0, 1, 6}, false}, // all in one week
		{"steady", []int{0, 1, 7}, true},
		{"steady", []int{0, 26, 27}, true},

		{"patient", []int{0, 2, 7, 9, 14}, false},      // five days
		{"patient", []int{0, 1, 2, 7, 8, 13}, false},   // two weeks
		{"patient", []int{0, 1, 2, 3, 7, 14}, true},    //
		{"patient", []int{0, 1, 2, 3, 13, 27}, true},   // weeks 1, 2 and 4
		{"patient", []int{0, 1, 2, 3, 4, 5, 6}, false}, // seven days, one week
	} {
		if got := learningPaceMet(c.pace, c.ago); got != c.want {
			t.Errorf("%s with days %v ago: %v, want %v", c.pace, c.ago, got, c.want)
		}
	}
}
