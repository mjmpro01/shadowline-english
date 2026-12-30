package ear

import (
	"math/rand"
	"os"
	"strings"
	"testing"
)

// Words said two ways, or like another word: not to be asked by ear.
var unfair = " live read lead tear wind close use bow row wound minute present record desert "

func TestTheWordsOfASetSoundDifferent(t *testing.T) {
	raw, err := os.ReadFile("../db/data/glosses.tsv")
	if err != nil {
		t.Fatal(err)
	}
	said := map[string]string{}
	for _, row := range strings.Split(string(raw), "\n") {
		if f := strings.Split(row, "\t"); len(f) > 1 {
			said[f[0]] = f[1]
		}
	}
	bare := strings.NewReplacer("ˈ", "", "ˌ", "")
	// Where the dictionary has another way to say it, or marks it oddly.
	ours := " correct thirteen thirty fourteen sixteen cost "
	for id, s := range Sets {
		if len(s.Words) < 2 || len(s.Words) > 3 || s.Why == "" {
			t.Errorf("%s: %+v", id, s)
		}
		if n := len(s.Words); strings.HasPrefix(s.Level, "A") && n != 2 || strings.HasPrefix(s.Level, "B") && n != 3 {
			t.Errorf("%s: %d words at %s", id, n, s.Level)
		}
		sounds := map[string]bool{}
		for _, w := range s.Words {
			if sounds[w.IPA] || w.IPA == "" || w.MeaningVi == "" || strings.Contains(unfair, " "+w.Word+" ") {
				t.Errorf("%s: %+v", id, w)
			}
			sounds[w.IPA] = true
			if g := said[w.Word]; g != "" && bare.Replace(g) != bare.Replace(w.IPA) && !strings.Contains(ours, " "+w.Word+" ") {
				t.Errorf("%s is /%s/ here and /%s/ in the dictionary", w.Word, w.IPA, g)
			}
		}
	}
}

func TestARoundAsksEveryQuestionOnce(t *testing.T) {
	r := rand.New(rand.NewSource(1))
	for _, level := range []string{"A1", "A2", "B1", "B2"} {
		for range 20 {
			round := Round(level, 40, []string{"ship-sheep:ship"}, r)
			if len(round) != 40 || round[0].Word != "ship" {
				t.Fatalf("%s: %d questions, %+v first", level, len(round), round[0])
			}
			seen := map[string]bool{}
			for _, q := range round {
				if found, ok := Find(q.ID); !ok || seen[q.ID] || found.Word != q.Word || len(q.Options) != len(found.Options) {
					t.Fatalf("%s: %+v", level, q)
				}
				seen[q.ID] = true
			}
		}
	}
	for _, id := range []string{"", "ship-sheep", "ship-sheep:cat", "nothing:ship"} {
		if _, ok := Find(id); ok {
			t.Errorf("%q is a question", id)
		}
	}
}
