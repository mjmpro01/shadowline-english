package api_test

import (
	"net/http"
	"testing"
)

func TestTheWordBankSummaryCountsLevelsAndTopics(t *testing.T) {
	h := newHarness(t)
	expectStatus(t, h.anonymous().do("GET", "/api/wordbank/summary", "", nil), http.StatusUnauthorized)
	got := expect[struct {
		Total  int            `json:"total"`
		Levels map[string]int `json:"levels"`
		Topics map[string]int `json:"topics"`
	}](t, h.login("learner@example.com").do("GET", "/api/wordbank/summary", "", nil), http.StatusOK)
	if got.Total < 2800 {
		t.Fatalf("total %d", got.Total)
	}
	sum := 0
	for _, l := range []string{"A1", "A2", "B1", "B2"} {
		if got.Levels[l] == 0 {
			t.Errorf("no %s words", l)
		}
		sum += got.Levels[l]
	}
	topics := 0
	for _, n := range got.Topics {
		topics += n
	}
	if sum != got.Total || topics != got.Total || got.Topics["food"] == 0 {
		t.Errorf("levels add to %d, topics to %d, total %d", sum, topics, got.Total)
	}
}
