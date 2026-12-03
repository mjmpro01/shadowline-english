package api

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/questions"
	"github.com/shadowline/server/internal/store"
)

// questionSources are where questions are gathered from: Server.QuestionSources
// in tests, the configured ones otherwise.
func (s *Server) questionSources() []questions.Source {
	if s.QuestionSources != nil {
		return s.QuestionSources
	}
	return questions.SourcesFrom(s.Cfg)
}

// topicJSON is a topic as the console sees it, with whether a published
// article answers it already.
type topicJSON struct {
	store.Topic
	Covered bool `json:"covered"`
}

const topicsPage = 50

func (s *Server) handleQuestionTopics(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	lang, state := q.Get("lang"), q.Get("state")
	if lang != "" && lang != "vi" && lang != "en" || state != "" && !store.TopicStates[state] {
		fail(w, http.StatusBadRequest, "lang is vi or en, state is new, pinned, skipped or used")
		return
	}
	page, _ := strconv.Atoi(q.Get("page"))
	page = max(page, 1)
	topics, more, err := s.Store.ListTopics(r.Context(), lang, state, topicsPage, (page-1)*topicsPage)
	if err != nil {
		s.failErr(w, err, "question topics")
		return
	}
	headlines, err := s.Store.PublishedHeadlines(r.Context())
	if err != nil {
		s.failErr(w, err, "published headlines")
		return
	}
	out := make([]topicJSON, 0, len(topics))
	for _, t := range topics {
		out = append(out, topicJSON{Topic: t, Covered: questions.Covered(t.Key, headlines)})
	}
	writeJSON(w, http.StatusOK, map[string]any{"topics": out, "more": more})
}

func (s *Server) handleSetTopicState(w http.ResponseWriter, r *http.Request) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	var body struct {
		State       string     `json:"state"`
		ArticlePair *uuid.UUID `json:"articlePair"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	t, err := s.Store.SetTopicState(r.Context(), id, body.State, body.ArticlePair)
	if err != nil {
		s.failArticle(w, err, "set a topic's state")
		return
	}
	writeJSON(w, http.StatusOK, t)
}

func (s *Server) handleManualQuestions(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Lang string `json:"lang"`
		Text string `json:"text"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if len(body.Text) > 50_000 {
		fail(w, http.StatusBadRequest, "at most 200 questions at a time")
		return
	}
	added, err := questions.AddManual(r.Context(), s.Store, body.Lang, body.Text, time.Now())
	if errors.Is(err, questions.ErrBusy) {
		failCode(w, http.StatusConflict, "questions.busy", err.Error())
		return
	}
	if errors.Is(err, questions.ErrTooMany) {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "add questions")
		return
	}
	writeJSON(w, http.StatusOK, map[string]int{"added": added})
}

// sourceJSON is a source as the console shows it: on or off, what to set to
// turn it on, and how its last run went.
type sourceJSON struct {
	Source     string             `json:"source"`
	Configured bool               `json:"configured"`
	Setting    string             `json:"setting"`
	LastRun    *store.QuestionRun `json:"lastRun"`
}

func (s *Server) handleQuestionSources(w http.ResponseWriter, r *http.Request) {
	runs, err := s.Store.LastQuestionRuns(r.Context())
	if err != nil {
		s.failErr(w, err, "question runs")
		return
	}
	var out []sourceJSON
	for _, src := range s.questionSources() {
		j := sourceJSON{Source: src.Name(), Configured: src.Configured(), Setting: questions.Setting[src.Name()]}
		if run, ok := runs[src.Name()]; ok {
			j.LastRun = &run
		}
		out = append(out, j)
	}
	j := sourceJSON{Source: questions.Manual, Configured: true}
	if run, ok := runs[questions.Manual]; ok {
		j.LastRun = &run
	}
	writeJSON(w, http.StatusOK, append(out, j))
}

// gatherTimeout keeps a gather asked for from the console inside the request's
// own minute.
const gatherTimeout = 50 * time.Second

func (s *Server) handleGatherQuestions(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), gatherTimeout)
	defer cancel()
	runs, err := questions.Gather(ctx, s.Store, s.questionSources(), time.Now())
	if errors.Is(err, questions.ErrBusy) {
		failCode(w, http.StatusConflict, "questions.busy", "questions are being gathered already")
		return
	}
	if err != nil {
		s.failErr(w, err, "gather questions")
		return
	}
	if runs == nil {
		runs = []store.QuestionRun{}
	}
	writeJSON(w, http.StatusOK, runs)
}
