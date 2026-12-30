package cafe

import (
	"math/rand"
	"strings"
	"testing"
)

func TestAnOrderSaysWhatIsOnItsTicket(t *testing.T) {
	r := rand.New(rand.NewSource(1))
	for level, menu := range Menu {
		for range 40 {
			ids := map[string]bool{}
			for _, o := range Round(level, 14, r) {
				if ids[o.ID] || o.Look.ID == "" || len(o.Ticket) != len(menu) {
					t.Fatalf("%s: %+v", level, o)
				}
				ids[o.ID] = true
				say := strings.ToLower(o.Say)
				// Every thing asked for by name is said, and nothing twice over.
				for _, f := range []string{"drink", "size", "milk"} {
					if want := o.Ticket[f]; want != "" && !strings.Contains(say, want) {
						t.Errorf("%s: %q does not say the %s %s", level, o.Say, f, want)
					}
				}
				if f := o.Ticket["food"]; f != "" && f != "none" && !strings.Contains(say, "a "+f) {
					t.Errorf("%s: %q does not say %s", level, o.Say, f)
				}
				if strings.Contains(say, "  ") || strings.Contains(say, "a iced") || strings.Contains(say, "a orange") || strings.Contains(say, "%!") || len(strings.Fields(say)) > 45 {
					t.Errorf("%s: %q", level, o.Say)
				}
				if level[0] == 'A' && strings.Contains(say, "s and a") == (o.Ticket["many"] == "1") && strings.Contains(say, "can i have") && o.Ticket["food"] != "none" {
					t.Errorf("%s: %q for %s", level, o.Say, o.Ticket["many"])
				}
			}
		}
	}
}
