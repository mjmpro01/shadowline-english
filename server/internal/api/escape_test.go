package api_test

import (
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/shadowline/server/internal/escape"
	"github.com/shadowline/server/internal/store"
)

func TestARoomIsLeftLockByLock(t *testing.T) {
	h := newHarness(t)
	c := h.login("learner@example.com")
	list := func() store.RoomList {
		t.Helper()
		return expect[store.RoomList](t, c.do("GET", "/api/escape", "", nil), http.StatusOK)
	}
	open := func(room, lock, answer string) *http.Response {
		return c.json("POST", "/api/escape/"+room+"/open", map[string]string{"lock": lock, "answer": answer})
	}
	hint := func(room, lock string, have int) *http.Response {
		return c.json("POST", "/api/escape/"+room+"/hint", map[string]any{"lock": lock, "have": have})
	}
	if l := list(); len(l.Rooms) != len(escape.All) || l.Paid || l.Coins != 5 || l.Rooms[0].Stars != nil || l.Rooms[0].Locks != 3 {
		t.Fatalf("%+v", l)
	}

	// Inside: no answers, no Vietnamese, nothing that is behind a lock.
	res := c.do("GET", "/api/escape/classroom", "", nil)
	body, _ := io.ReadAll(res.Body)
	res.Body.Close()
	for _, secret := range []string{"1997", "ngăn kéo của", "Thứ Hai", "page 36:", "so tomorrow is", "Find that day"} {
		if strings.Contains(string(body), secret) {
			t.Errorf("%q is sent to someone still inside", secret)
		}
	}

	// A lock not reached yet, and a thing without one.
	for _, lock := range []string{"board", "note", "nothing"} {
		expectStatus(t, open("classroom", lock, "46"), http.StatusBadRequest)
	}
	got := expect[store.RoomMove](t, open("classroom", "drawer", "Friday"), http.StatusOK)
	if got.Right || got.Room.Misses != 1 || got.Room.Opened != 0 {
		t.Fatalf("a wrong answer: %+v", got)
	}
	// A hint asked for twice is one.
	expectStatus(t, hint("classroom", "drawer", 0), http.StatusOK)
	if r := expect[store.RoomView](t, hint("classroom", "drawer", 0), http.StatusOK); r.Hints != 1 {
		t.Fatalf("%d hints", r.Hints)
	}
	seen := len(got.Room.Things)
	for range 2 {
		got = expect[store.RoomMove](t, open("classroom", "drawer", "wednesday"), http.StatusOK)
		if !got.Right || got.Room.Opened != 1 || len(got.Room.Things) != seen+1 || got.Coins != 0 {
			t.Fatalf("opened: %+v", got)
		}
	}
	expectStatus(t, open("classroom", "cupboard", "46"), http.StatusOK)
	got = expect[store.RoomMove](t, open("classroom", "door", "1997"), http.StatusOK)
	if !got.Right || got.Coins != 5 || *got.Room.Stars != 2 || got.Room.Things[0].Text[0].Vi == "" || got.Room.Next != "kitchen" {
		t.Fatalf("out: %+v", got)
	}
	// The door again pays and changes nothing.
	got = expect[store.RoomMove](t, open("classroom", "door", "0000"), http.StatusOK)
	if got.Coins != 0 || got.Room.Misses != 1 || *got.Room.Stars != 2 {
		t.Fatalf("the door again: %+v", got)
	}

	// The second hint tells the answer, and there is no third. A second room in
	// a day pays nothing.
	expectStatus(t, hint("kitchen", "fridge", 0), http.StatusOK)
	r := expect[store.RoomView](t, hint("kitchen", "fridge", 1), http.StatusOK)
	for _, x := range r.Things {
		if x.ID == "fridge" && (len(x.Lock.Hints) != 2 || !strings.Contains(x.Lock.Hints[1].En, "MILK")) {
			t.Fatalf("%+v", x.Lock)
		}
	}
	if r = expect[store.RoomView](t, hint("kitchen", "fridge", 2), http.StatusOK); r.Hints != 2 {
		t.Fatalf("%d hints", r.Hints)
	}
	for _, a := range [][2]string{{"fridge", "milk"}, {"shelf", "the teapot"}, {"door", "654"}} {
		got = expect[store.RoomMove](t, open("kitchen", a[0], a[1]), http.StatusOK)
	}
	if got.Coins != 0 || got.Room.Stars == nil {
		t.Fatalf("the second of the day: %+v", got)
	}
	if n := h.count(t, `select count(*) from learning_events where kind = 'game'`); n != 1 {
		t.Fatalf("%d games logged", n)
	}
	if l := list(); !l.Paid || *l.Rooms[1].Stars != 2 {
		t.Fatalf("%+v", l)
	}
	expectStatus(t, c.do("GET", "/api/escape/cellar", "", nil), http.StatusNotFound)
}
