package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
)

// The learning path, zero to hero: the map, a lesson, a stage's exam.

func (s *Server) pathRefusal(w http.ResponseWriter, err error, action string) {
	switch {
	case errors.Is(err, store.ErrPathLocked):
		failCode(w, http.StatusForbidden, "path.locked", err.Error())
	case errors.Is(err, store.ErrBadScore):
		failCode(w, http.StatusBadRequest, "path.badScore", err.Error())
	default:
		s.failErr(w, err, action)
	}
}

func (s *Server) handlePath(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	p, err := s.Store.PathOf(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "path")
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (s *Server) handlePathStart(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Stage string `json:"stage"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	p, err := s.Store.SetPathStart(r.Context(), u.ID, body.Stage)
	if err != nil {
		s.failErr(w, err, "path start")
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (s *Server) handlePathLesson(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	l, err := s.Store.LessonOf(r.Context(), u.ID, chi.URLParam(r, "id"), time.Now())
	if err != nil {
		s.pathRefusal(w, err, "path lesson")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		store.PathLessonContent
		// Talk: the lesson ends with a conversation with the tutor, when the
		// tutor is set up and the lesson is from A2 on.
		Talk bool `json:"talk"`
	}{l, s.Tutor != nil && lessonTalk(l.Stage)})
}

// lessonTalk says whether a stage's lessons offer a conversation with the
// tutor: from A2 on, once a learner can hold one.
func lessonTalk(stage string) bool {
	return stage != "zero" && stage != "a1"
}

func (s *Server) handleFinishPathLesson(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Score int                 `json:"score"`
		Wrong []store.WrongAnswer `json:"wrong"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	done, err := s.Store.FinishLesson(r.Context(), u.ID, chi.URLParam(r, "id"), body.Score, body.Wrong, time.Now())
	if err != nil {
		s.pathRefusal(w, err, "finish path lesson")
		return
	}
	if done.First {
		s.logActivity(r.Context(), u.ID, store.ActPathLesson)
	}
	writeJSON(w, http.StatusOK, done)
}

func (s *Server) handlePathExam(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	e, err := s.Store.ExamOf(r.Context(), u.ID, chi.URLParam(r, "stage"), time.Now())
	if err != nil {
		s.pathRefusal(w, err, "path exam")
		return
	}
	writeJSON(w, http.StatusOK, e)
}

func (s *Server) handleFinishPathExam(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Score int                 `json:"score"`
		Wrong []store.WrongAnswer `json:"wrong"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	done, err := s.Store.FinishExam(r.Context(), u.ID, chi.URLParam(r, "stage"), body.Score, body.Wrong, time.Now())
	if err != nil {
		s.pathRefusal(w, err, "finish path exam")
		return
	}
	if done.First {
		s.logActivity(r.Context(), u.ID, store.ActPathExam)
	}
	writeJSON(w, http.StatusOK, done)
}

// handlePlacement is the placement test's material: a few words and lines of
// each stage, for the app to make questions from.
func (s *Server) handlePlacement(w http.ResponseWriter, r *http.Request) {
	stages, err := s.Store.Placement(r.Context())
	if err != nil {
		s.failErr(w, err, "placement test")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"stages": stages, "pass": store.PlacementPass})
}

// handleFinishPlacement records a placement test and answers with the stage it
// recommends. Where the learner starts is theirs to confirm.
func (s *Server) handleFinishPlacement(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Scores map[string]int `json:"scores"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	stage, err := s.Store.SavePlacement(r.Context(), u.ID, body.Scores, time.Now())
	if errors.Is(err, store.ErrBadPlacement) {
		failCode(w, http.StatusBadRequest, "path.badScore", err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "save a placement test")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"recommended": stage})
}
