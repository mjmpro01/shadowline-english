// Package cafe is the orders of Quán cà phê: what a customer says, and the
// ticket it comes to.
package cafe

import (
	"fmt"
	"math/rand"
	"strings"

	"github.com/shadowline/server/internal/arena"
)

// Option is one thing to tap on a line of the ticket.
type Option struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Icon  string `json:"icon,omitempty"`
}

// Field is one line of the ticket.
type Field struct {
	ID      string   `json:"id"`
	Options []Option `json:"options"`
}

// Order is one customer's.
type Order struct {
	ID  string `json:"id"`
	Say string `json:"say"`
	// Ticket is the option that belongs on each of the menu's lines.
	Ticket map[string]string `json:"ticket"`
	Look   arena.Character   `json:"look"`
}

var (
	many = Field{"many", []Option{{"1", "1", ""}, {"2", "2", ""}, {"3", "3", ""}, {"4", "4", ""}, {"5", "5", ""}}}
	// What a beginner orders, and what everyone else does.
	simple = Field{"drink", []Option{{"coffee", "coffee", "☕"}, {"tea", "tea", "🍵"}, {"orange juice", "orange juice", "🍊"},
		{"lemonade", "lemonade", "🍋"}, {"milkshake", "milkshake", "🥤"}, {"hot chocolate", "hot chocolate", "🍫"}}}
	drinks = Field{"drink", []Option{{"latte", "latte", "☕"}, {"cappuccino", "cappuccino", "☕"}, {"mocha", "mocha", "☕"},
		{"iced coffee", "iced coffee", "🧊"}, {"black tea", "black tea", "🍵"}, {"hot chocolate", "hot chocolate", "🍫"}}}
	sizes = Field{"size", []Option{{"small", "small", ""}, {"medium", "medium", ""}, {"large", "large", ""}}}
	food  = Field{"food", []Option{{"none", "no food", ""}, {"sandwich", "sandwich", "🥪"}, {"muffin", "muffin", "🧁"},
		{"cookie", "cookie", "🍪"}, {"doughnut", "doughnut", "🍩"}}}
	milk = Field{"milk", []Option{{"regular milk", "regular milk", "🥛"}, {"oat milk", "oat milk", "🌾"}, {"soy milk", "soy milk", "🌱"}}}
	// Sugar is counted in spoons.
	sugar = Field{"sugar", []Option{{"0", "no sugar", ""}, {"1", "1 sugar", ""}, {"2", "2 sugars", ""}}}
	place = Field{"place", []Option{{"here", "for here", "🪑"}, {"away", "take away", "🛍️"}}}
)

// Menu is the lines of the ticket at each level.
var Menu = map[string][]Field{
	"A1": {many, simple, food},
	"A2": {many, sizes, simple, food},
	"B1": {drinks, sizes, milk, sugar, place},
	"B2": {drinks, sizes, milk, sugar, place},
}

var numbers = []string{"", "", "two", "three", "four", "five"}

func an(s string) string {
	if strings.ContainsRune("aeiou", rune(s[0])) {
		return "an " + s
	}
	return "a " + s
}

func upper(s string) string { return strings.ToUpper(s[:1]) + s[1:] }

func one(r *rand.Rand, from []string) string { return from[r.Intn(len(from))] }

// Round is n orders at a level.
func Round(level string, n int, r *rand.Rand) []Order {
	menu := Menu[level]
	if menu == nil {
		return nil
	}
	out := make([]Order, 0, n)
	said := map[string]bool{}
	who := r.Perm(len(arena.Characters))
	for len(out) < n {
		t := map[string]string{}
		for _, f := range menu {
			t[f.ID] = f.Options[r.Intn(len(f.Options))].ID
		}
		say := ""
		switch level {
		case "A1", "A2":
			say = counter(t, r)
		case "B1":
			say = regular(t, r)
		default:
			say = undecided(t, r)
		}
		if said[say] {
			continue
		}
		said[say] = true
		out = append(out, Order{ID: fmt.Sprintf("o%d", len(out)+1), Say: say, Ticket: t, Look: arena.Characters[who[len(out)%len(who)]]})
	}
	return out
}

// counter is an order of drinks by number, with or without something to eat.
func counter(t map[string]string, r *rand.Rand) string {
	drink := t["drink"]
	if t["size"] != "" {
		drink = t["size"] + " " + drink
	}
	if t["many"] == "1" {
		drink = an(drink)
	} else {
		drink = numbers[t["many"][0]-'0'] + " " + drink + "s"
	}
	if t["food"] == "none" {
		return one(r, []string{
			"Hello! Can I have " + drink + ", please?",
			"I'd like " + drink + ", please. That's all.",
			upper(drink) + ", please. Nothing to eat, thanks.",
		})
	}
	eat := an(t["food"])
	return one(r, []string{
		"Hello! Can I have " + drink + " and " + eat + ", please?",
		"I'd like " + eat + " and " + drink + ", please.",
		upper(drink) + ", please. Oh, and " + eat + ".",
	})
}

// spoons is the sugar as it is said.
func spoons(n string) string {
	return map[string]string{"0": "no sugar", "1": "one sugar", "2": "two sugars"}[n]
}

// regular is a customer who knows what they want.
func regular(t map[string]string, r *rand.Rand) string {
	cup, white, sweet := t["size"]+" "+t["drink"], t["milk"], spoons(t["sugar"])
	where := map[string]string{"here": "to have here", "away": "to take away"}[t["place"]]
	return one(r, []string{
		fmt.Sprintf("Could I have %s with %s and %s, please? It's %s.", an(cup), white, sweet, where),
		fmt.Sprintf("I'd like %s %s, please. %s, and %s.", an(cup), where, upper(white), sweet),
		fmt.Sprintf("Hi! %s, please, with %s. Can you make it with %s? It's %s.", upper(an(cup)), sweet, white, where),
	})
}

// other is another of a field's options than the one on the ticket.
func other(f Field, not string, r *rand.Rand) string {
	for {
		if o := f.Options[r.Intn(len(f.Options))].ID; o != not {
			return o
		}
	}
}

// undecided is a customer who changes their mind about one thing, or says what
// they do not want: the last word is what counts.
func undecided(t map[string]string, r *rand.Rand) string {
	cup, white, sweet := t["size"]+" "+t["drink"], t["milk"], spoons(t["sugar"])
	where := map[string]string{"here": "I'll have it here.", "away": "I'll take it away."}[t["place"]]
	switch r.Intn(5) {
	case 0:
		return fmt.Sprintf("Could I get %s with %s, please? Actually, make that a %s one. %s, and %s",
			an(other(sizes, t["size"], r)+" "+t["drink"]), white, t["size"], upper(sweet), where)
	case 1:
		return fmt.Sprintf("I was going to have %s, but I think I'll go for %s instead. With %s and %s, please. %s",
			an(other(drinks, t["drink"], r)), an(cup), white, sweet, where)
	case 2:
		return fmt.Sprintf("%s, please, with %s. I normally have %s, but I'd rather try %s today. %s",
			upper(an(cup)), sweet, other(milk, t["milk"], r), white, where)
	case 3:
		return fmt.Sprintf("I'd like %s with %s. I usually take %s, but %s today, please. %s",
			an(cup), white, spoons(other(sugar, t["sugar"], r)), map[string]string{"0": "none", "1": "just one", "2": "make it two"}[t["sugar"]], where)
	default:
		change := "I was going to take it away, but it's raining, so I'll stay here after all."
		if t["place"] == "away" {
			change = "I was hoping to sit here, but I'm running late, so I'll have to take it with me."
		}
		return fmt.Sprintf("Can I have %s with %s and %s? %s", an(cup), white, sweet, change)
	}
}
