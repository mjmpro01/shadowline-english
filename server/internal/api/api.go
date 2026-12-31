// Package api wires the HTTP surface: routing, JSON helpers and the handlers.
package api

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/config"
	"github.com/shadowline/server/internal/indexing"
	"github.com/shadowline/server/internal/keycloak"
	"github.com/shadowline/server/internal/notify"
	"github.com/shadowline/server/internal/questions"
	"github.com/shadowline/server/internal/remote"
	"github.com/shadowline/server/internal/storage"
	"github.com/shadowline/server/internal/store"
	"github.com/shadowline/server/internal/telemetry"
	"github.com/shadowline/server/internal/tutor"
	"github.com/shadowline/server/internal/writer"
)

type Server struct {
	Cfg      config.Config
	Store    *store.Store
	Storage  storage.Storage
	Sessions *auth.Manager
	Signer   *auth.Signer
	Provider auth.Provider
	// Keycloak is the email/password OIDC provider. Nil when unset.
	Keycloak auth.Provider
	// Users syncs every successful login into Keycloak's Admin API. Nil when
	// Keycloak is not configured.
	Users *keycloak.Admin
	// DialRemote connects to the file server videos are imported from; nil is
	// remote.Dial. Tests put a stand-in here.
	DialRemote func(context.Context, remote.Config) (remote.Remote, error)
	// PushSend delivers a study reminder to a browser; nil is Web Push with
	// the VAPID keys in Cfg. Tests put a stand-in here.
	PushSend notify.SendFunc
	// Tutor answers the learner's chat. Nil when TUTOR_API_KEY is unset, and
	// the app then leaves the chat out.
	Tutor *tutor.Client
	// QuestionSources are where the blog's questions are gathered from; nil
	// is the configured ones. Tests put stand-ins here.
	QuestionSources []questions.Source
	// Writer is the blog's writer agent, for the console to set up and run.
	// Nil, or nil Model, means no model: the console says so.
	Writer *writer.Writer
	// Indexing tells search engines about the blog; nil is the one the
	// configuration sets up. Tests put one with stand-ins here.
	Indexing *indexing.Indexer
	// SiteCheck asks the public site whether the blog is served there; nil
	// is a plain client. Tests put a stand-in here.
	SiteCheck *http.Client
	// TutorLimit caps questions per learner; every one is paid for.
	TutorLimit tutor.Limit
	// Voice reads the tutor's answers aloud with a cloud voice. Nil when
	// TUTOR_VOICE_API_KEY is unset, and the app then uses the browser's voice.
	Voice *tutor.Voice
	// VoiceLimit caps the characters the voice reads a day; it is paid by the
	// character.
	VoiceLimit store.SpeechAllowance
	// limits are the API's own allowances: password guesses, mails, new words.
	limits *limits
	Log    *slog.Logger
}

// requestTimeout is how long an ordinary request may take. A handler that has
// not answered in a minute is stuck, not busy.
const requestTimeout = 60 * time.Second

// transferTimeout is for the two requests that move a whole file: a recording
// going up, an object coming back down. How long those take is the size of the
// file and the speed of the line — half an hour covers a two-gigabyte upload on
// a slow connection, which is what maxSourceBytes lets an admin send.
const transferTimeout = 30 * time.Minute

func (s *Server) Routes() http.Handler {
	if s.limits == nil {
		s.limits = newLimits()
	}
	r := chi.NewRouter()
	r.Use(middleware.RequestID, clientIP, middleware.Recoverer, securityHeaders)
	r.Use(s.cors)
	r.Use(s.Sessions.Middleware)

	// Not a deadline on the whole router any more. It was, and it cut off every
	// upload that took longer than a minute: the handler raises the write
	// deadline for a big file, but the request context is what actually decides,
	// and that one expired on schedule with a 500 and "context deadline
	// exceeded" in the log. A file going up, or an object coming back down, is
	// slow because of its size and the line it is on. Neither is a stuck
	// handler, which is the only thing this timeout is for.
	quick := func(r chi.Router) { r.Use(middleware.Timeout(requestTimeout)) }
	transfer := func(r chi.Router) { r.Use(middleware.Timeout(transferTimeout)) }

	r.Group(func(r chi.Router) {
		quick(r)
		r.Get("/healthz", s.handleHealth)
		r.Handle("/metrics", telemetry.MetricsHandler())
		s.blogRoutes(r)

		if s.Cfg.AuthFake {
			// Test-only, and absent entirely from a normal deployment.
			r.Post("/test/reset", s.handleTestReset)
			r.Post("/test/transcript", s.handleTestTranscript)
			r.Post("/test/transcript/fail", s.handleTestTranscriptFail)
			r.Post("/test/indexnow", s.handleTestIndexNow)
		}
	})

	r.Route("/auth", func(r chi.Router) {
		quick(r)
		r.Get("/google/start", s.handleAuthStart)
		r.Get("/google/callback", s.handleAuthCallback)
		r.Get("/keycloak/start", s.handleKeycloakStart)
		r.Get("/keycloak/callback", s.handleKeycloakCallback)
		r.Get("/keycloak/forgot", s.handleKeycloakForgot)
		r.Post("/login", s.handlePasswordLogin)
		r.Post("/register", s.handlePasswordRegister)
		r.Post("/forgot", s.handlePasswordForgot)
		r.Get("/me", s.handleMe)
		r.Post("/logout", s.handleLogout)
	})

	// Disk storage serves its objects here. With S3 the browser goes straight to
	// the presigned URL and never touches this route.
	// A wildcard, not `{key}`: object keys have slashes in them, and a single
	// path segment never matched one.
	r.Group(func(r chi.Router) {
		transfer(r)
		r.Get("/files/{bucket}/*", s.handleFile)
	})

	r.Route("/api", func(r chi.Router) {
		r.Use(s.requireUser)

		// The one request that carries a whole recording, on the long deadline.
		// Its own group, because a deadline set further down can only shorten
		// the one above it: this route cannot sit under the minute and then ask
		// for half an hour.
		r.Group(func(r chi.Router) {
			transfer(r)
			r.Use(s.requireAdmin)
			r.Put("/admin/uploads/{id}/file", s.handleUploadFile)
		})

		// The tutor's answer streams for as long as the model takes to write it.
		r.Group(func(r chi.Router) {
			r.Use(middleware.Timeout(streamTimeout))
			r.With(s.used("tutor")).Post("/tutor/chat", s.handleTutorChat)
			// A sentence read aloud: a few seconds at most, but more than a
			// quick route's deadline when the provider is slow.
			r.Post("/tutor/speech", s.handleTutorSpeech)
			// A drafted dialogue is a long answer, waited for whole.
			r.With(s.requireAdmin).Post("/admin/dialogues/draft", s.handleDraftDialogue)
			// Each turn of a role-play waits for the tutor's whole answer.
			r.Post("/roleplays", s.handleStartRoleplay)
			r.With(s.used("roleplay")).Post("/roleplays/{id}/turns", s.handleRoleplayTurn)
			r.Post("/roleplays/{id}/end", s.handleEndRoleplay)
			// A writing waits for the tutor's whole marks.
			r.With(s.used("writing")).Post("/writing", s.handleMarkWriting)
			r.Post("/speaking/{id}/mark", s.handleMarkSpeaking)
			r.With(s.used("mocks")).Post("/mocks/{id}/mark", s.handleMarkMock)
		})

		r.Group(func(r chi.Router) {
			quick(r)

			r.Get("/tutor", s.handleTutorStatus)
			r.Get("/tutor/conversations", s.handleTutorConversations)
			r.Get("/tutor/conversations/{id}", s.handleTutorConversation)
			r.Delete("/tutor/conversations/{id}", s.handleDeleteTutorConversation)
			r.Get("/banners", s.handleLiveBanners)
			r.Get("/account/export", s.handleExportAccount)
			r.Post("/account/password", s.handleChangePassword)
			r.Delete("/account", s.handleDeleteAccount)
			r.Get("/playlists", s.handleListPlaylists)
			r.Get("/playlists/{slug}", s.handleGetPlaylist)
			r.Get("/episodes/{id}", s.handleGetEpisode)
			r.Get("/library/search", s.handleSearch)
			r.Get("/library/sections", s.handleSections)
			r.Get("/library/sections/{slug}", s.handleSection)

			r.Get("/library/summary", s.handleLibrarySummary)

			r.Get("/clips", s.handleListClips)
			r.Get("/clips/featured", s.handleFeaturedClips)
			r.Get("/clips/next-up", s.handleNextUp)
			r.Get("/clips/{id}", s.handleGetClip)
			r.Get("/clips/{id}/audio", s.handleClipAudio)
			r.Get("/clips/{id}/video", s.handleClipVideo)
			r.Get("/dictation/{id}", s.handleDictationPassage)
			r.Get("/dictations", s.handleListDictations)
			r.With(s.used("dictation")).Post("/dictations", s.handleSaveDictation)
			r.With(s.used("dictation")).Post("/dictations/{id}/review", s.handleReviewDictation)
			r.Get("/dialogues", s.handleListDialogues)
			r.Get("/dialogues/{id}", s.handleDialogue)
			r.With(s.used("dialogues")).Post("/dialogues/{id}/pass", s.handleDialoguePass)
			r.Get("/phrasebook", s.handlePhrasebook)
			r.With(s.used("phrasebook")).Post("/phrasebook", s.handleAddPhrase)
			r.Patch("/phrasebook/{id}", s.handleUpdatePhrase)
			r.Delete("/phrasebook/{id}", s.handleDeletePhrase)
			r.Get("/roleplays", s.handleRoleplays)
			r.Get("/roleplays/{id}", s.handleRoleplay)
			r.Delete("/roleplays/{id}", s.handleDeleteRoleplay)
			r.Get("/writing", s.handleWriting)
			r.Get("/writing/{id}", s.handleGetWriting)
			r.Delete("/writing/{id}", s.handleDeleteWriting)
			r.Get("/speaking", s.handleSpeaking)
			r.With(s.used("speaking")).Post("/speaking", s.handleCreateSpeaking)
			r.Get("/speaking/{id}", s.handleGetSpeaking)
			r.Get("/speaking/{id}/audio", s.handleSpeakingAudio)
			r.Delete("/speaking/{id}", s.handleDeleteSpeaking)
			r.Get("/games", s.handleGames)
			r.Get("/cases", s.handleCases)
			r.Get("/cases/{id}", s.handleCase)
			r.With(s.used("game_detective")).Post("/cases/{id}/accuse", s.handleAccuse)
			r.Get("/look", s.handleLookUnits)
			r.Get("/look/{id}", s.handleLookUnit)
			r.With(s.used("game_look")).Post("/look/{id}/finish", s.handleFinishLook)
			r.Get("/escape", s.handleRooms)
			r.Get("/escape/{id}", s.handleRoom)
			r.With(s.used("game_escape")).Post("/escape/{id}/open", s.handleOpenLock)
			r.Post("/escape/{id}/hint", s.handleHintLock)
			r.Get("/games/board", s.handleGameBoard)
			r.Get("/games/quests", s.handleGameQuests)
			r.With(s.used("game_quests")).Post("/games/quests/claim", s.handleClaimGameQuest)
			r.Get("/games/{game}/round", s.handleGameRound)
			r.With(s.usedGame).Post("/games/{game}", s.handleFinishGame)
			r.Get("/toeic/practice", s.handleToeicParts)
			r.With(s.used("toeic_practice")).Post("/toeic/practice", s.handleAnswerToeicPart)
			r.Get("/toeic/practice/{part}", s.handleToeicPart)
			r.Get("/toeic/progress", s.handleToeicProgress)
			r.Put("/toeic/goal", s.handleSetToeicGoal)
			r.Get("/toeic/plan", s.handleToeicPlan)
			r.Get("/mocks", s.handleMocks)
			r.Post("/mocks", s.handleCreateMock)
			r.Get("/mocks/{id}", s.handleGetMock)
			r.Post("/mocks/{id}/answers", s.handleAnswerMock)
			r.Delete("/mocks/{id}", s.handleDeleteMock)

			r.Get("/takes", s.handleListTakes)
			r.With(s.used("shadowing")).Post("/takes", s.handleCreateTake)
			r.Get("/takes/{id}", s.handleGetTake)
			r.Get("/takes/{id}/audio", s.handleTakeAudio)
			r.With(s.used("dub")).Post("/takes/{id}/dub", s.handleRequestDub)
			r.Get("/takes/{id}/dub", s.handleTakeDub)
			r.Delete("/takes/{id}", s.handleDeleteTake)

			r.With(s.used("lookup")).Post("/words/{word}", s.handleLookupWord)
			r.Get("/words/{word}", s.handleGetWord)

			r.Get("/wordbank/summary", s.handleWordbankSummary)
			r.Get("/daily-words", s.handleDailyWords)
			r.Put("/daily-words/prefs", s.handleDailyPrefs)
			r.With(s.used("daily_words")).Post("/daily-words/finish", s.handleFinishDailyWords)
			r.With(s.used("daily_dictation")).Post("/daily-words/dictation", s.handleDailyDictation)
			r.Get("/toeic-words", s.handleToeicTopics)
			r.Get("/toeic-words/{topic}", s.handleToeicTopic)
			r.With(s.used("toeic_words")).Post("/toeic-words/{topic}/finish", s.handleFinishToeicWords)
			r.Get("/mistakes/review", s.handleMistakeReview)
			r.With(s.used("review")).Post("/mistakes/review", s.handleFinishMistakeReview)
			r.Get("/mistakes", s.handleMistakes)
			r.Delete("/mistakes/{id}", s.handleDismissMistake)
			r.Get("/bank/tests", s.handleBankTests)
			r.Get("/bank/tests/{id}", s.handleBankTest)
			r.With(s.used("tests")).Post("/bank/tests/{id}/finish", s.handleFinishBankTest)
			r.Get("/bank/attempts/{id}", s.handleBankAttempt)
			r.Get("/path", s.handlePath)
			r.Put("/path/start", s.handlePathStart)
			r.Get("/path/placement", s.handlePlacement)
			r.With(s.used("path")).Post("/path/placement", s.handleFinishPlacement)
			r.Get("/path/lessons/{id}", s.handlePathLesson)
			r.With(s.used("path")).Post("/path/lessons/{id}/finish", s.handleFinishPathLesson)
			r.Get("/path/exams/{stage}", s.handlePathExam)
			r.With(s.used("path")).Post("/path/exams/{stage}/finish", s.handleFinishPathExam)

			r.Get("/vocab", s.handleListVocab)
			r.With(s.used("vocabulary")).Post("/vocab", s.handleCreateVocab)
			r.Patch("/vocab/{id}", s.handleUpdateVocab)
			r.Delete("/vocab/{id}", s.handleDeleteVocab)

			r.Get("/blog", s.handleBlogList)
			r.Get("/blog/{lang}/{slug}", s.handleBlogPost)

			r.Post("/opened", s.handleOpened)
			r.Get("/today", s.handleToday)
			r.Get("/today/question", s.handleTodaysQuestion)
			r.With(s.used("daily_question")).Post("/today/question", s.handleAnswerTodaysQuestion)
			r.Get("/push/key", s.handlePushKey)
			r.With(s.used("reminders")).Post("/push/subscribe", s.handleSubscribe)
			r.Delete("/push/subscribe", s.handleUnsubscribe)
			r.Post("/push/test", s.handlePushTest)
			r.Post("/push/opened", s.handlePushOpened)
			r.Get("/reminders", s.handleReminders)
			r.Put("/reminders", s.handleSaveReminders)
			r.Post("/reminders/prompt-dismissed", s.handleDismissReminderPrompt)
			r.Get("/continue", s.handleContinue)
			r.Get("/new", s.handleNewEpisodes)
			r.Post("/episodes/{id}/seen", s.handleEpisodeSeen)
			r.With(s.used("follow")).Put("/playlists/{slug}/follow", s.handleFollow(true))
			r.Delete("/playlists/{slug}/follow", s.handleFollow(false))
			r.Put("/goal", s.handleSetGoal)

			r.Get("/profile", s.handleGetProfile)
			r.Patch("/profile", s.handleUpdateProfile)
			r.Put("/profile/avatar", s.handleUploadAvatar)

			r.Get("/leaderboard", s.handleLeaderboard)
			r.Get("/leaderboard/week", s.handleWeeklyLeaderboard)
			r.Get("/medals", s.handleMedals)
			r.Get("/achievements", s.handleAchievements)
			r.Get("/achievements/new", s.handleNewAchievements)
			r.Post("/achievements/seen", s.handleAchievementsSeen)

			r.Get("/wallet", s.handleWallet)
			r.Get("/arena", s.handleArena)
			r.Post("/arena/fighter", s.handleCreateFighter)
			r.Put("/arena/fighter", s.handleRenameFighter)
			r.Post("/arena/characters/buy", s.handleCharacter(true))
			r.Post("/arena/characters/select", s.handleCharacter(false))
			r.Get("/arena/tower", s.handleTower)
			r.Get("/arena/duel", s.handleDuel)
			r.With(s.used("arena_tower")).Post("/arena/duel/start", s.handleDuelStart)
			r.Post("/arena/duel/answer", s.handleDuelAnswer)
			r.Post("/arena/duel/quiet", s.handleDuelQuiet)
			r.Post("/arena/duel/flee", s.handleDuelFlee)
			r.Get("/arena/rivals", s.handleRivals)
			r.Get("/arena/daily", s.handleArenaDaily)
			r.Get("/arena/boss", s.handleWorldBoss)
			r.With(s.used("arena_boss")).Post("/arena/boss/start", s.handleStartBossDuel)
			r.With(s.used("arena_daily")).Post("/arena/quests/claim", s.handleClaimQuest)
			r.With(s.used("arena_daily")).Post("/arena/checkin", s.handleCheckin)
			r.With(s.used("arena_pvp")).Post("/arena/pvp/start", s.handlePvPStart)
			r.Get("/arena/board", s.handleArenaBoard)

			if s.Cfg.AuthFake {
				// For the browser tests: coins, due dictations and learning
				// for the signed-in learner. Absent from a normal deployment.
				r.Post("/test/coins", s.handleTestCoins)
				r.Get("/test/arena/duel/answer", s.handleTestDuelAnswer)
				r.Post("/test/arena/energy", s.handleTestEnergy)
				r.Post("/test/arena/duel/hp", s.handleTestDuelHP)
				r.Post("/test/arena/duel/grammar", s.handleTestDuelGrammar)
				r.Post("/test/arena/floor", s.handleTestFloor)
				r.Post("/test/dictations/due", s.handleTestDictationsDue)
				r.Post("/test/activity", s.handleTestActivity)
				r.Get("/test/bank/{id}/key", s.handleTestBankKey)
			}

			r.Group(func(r chi.Router) {
				r.Use(s.requireAdmin)
				r.Get("/admin/clips", s.handleStudioClips)
				r.Get("/admin/clips/next-number", s.handleNextClipNumber)
				r.Get("/admin/uploads", s.handleListUploads)
				r.Post("/admin/uploads", s.handleCreateUpload)
				r.Get("/admin/uploads/{id}", s.handleGetUpload)
				r.Post("/admin/uploads/{id}/retry", s.handleRetryUpload)
				r.Post("/admin/uploads/{id}/autocut", s.handleAutocutUpload)
				r.Get("/admin/uploads/{id}/transcript", s.handleSourceTranscript)
				r.Get("/admin/services", s.handleServices)
				r.Get("/admin/growth", s.handleGrowth)
				r.Get("/admin/features", s.handleFeatures)
				r.Get("/admin/tutor/usage", s.handleTutorUsage)
				r.Get("/admin/users", s.handleListAccounts)
				r.Patch("/admin/users/{id}", s.handleUpdateAccount)
				r.Get("/admin/banners", s.handleAllBanners)
				r.Post("/admin/banners", s.handleCreateBanner)
				r.Put("/admin/banners/{id}", s.handleUpdateBanner)
				r.Delete("/admin/banners/{id}", s.handleDeleteBanner)
				r.Put("/admin/banners/{id}/image", s.handleBannerImage)
				r.Delete("/admin/banners/{id}/image", s.handleRemoveBannerImage)
				r.Get("/admin/import/settings", s.handleImportSettings)
				r.Put("/admin/import/settings", s.handleSaveImportSettings)
				r.Post("/admin/import/test", s.handleTestImport)
				r.Get("/admin/dialogues", s.handleAllDialogues)
				r.Post("/admin/dialogues", s.handleCreateDialogue)
				r.Put("/admin/dialogues/{id}", s.handleUpdateDialogue)
				r.Delete("/admin/dialogues/{id}", s.handleDeleteDialogue)
				r.Post("/admin/clips", s.handleCreateClips)
				r.Put("/admin/clips/{id}/audio", s.handleUploadClipAudio)
				r.Patch("/admin/clips/{id}", s.handleUpdateClip)
				r.Patch("/admin/playlists/{id}", s.handleUpdatePlaylist)
				r.Patch("/admin/episodes/{id}", s.handleUpdateEpisode)
				r.Delete("/admin/playlists/{id}", s.handleDeletePlaylist)
				r.Put("/admin/playlists/{id}/cover", s.handlePlaylistCover)
				r.Delete("/admin/playlists/{id}/cover", s.handleRemovePlaylistCover)
				r.Get("/admin/sections", s.handleAdminSections)
				r.Post("/admin/sections", s.handleCreateSection)
				r.Patch("/admin/sections/{id}", s.handleUpdateSection)
				r.Delete("/admin/sections/{id}", s.handleDeleteSection)
				r.Put("/admin/sections/{id}/series", s.handleSetSectionSeries)
				r.Delete("/admin/episodes/{id}", s.handleDeleteEpisode)
				r.Delete("/admin/clips/{id}", s.handleDeleteClip)
				r.Get("/admin/articles", s.handleAllArticles)
				r.Get("/admin/articles/site", s.handleBlogSite)
				r.Post("/admin/articles", s.handleCreateArticle)
				r.Post("/admin/articles/preview", s.handlePreviewArticle)
				r.Put("/admin/articles/{id}", s.handleUpdateArticle)
				r.Post("/admin/articles/{id}/publish", s.handlePublishArticle)
				r.Post("/admin/articles/{id}/unpublish", s.handleUnpublishArticle)
				r.Delete("/admin/articles/{id}", s.handleDeleteArticle)
				r.Get("/admin/questions/topics", s.handleQuestionTopics)
				r.Patch("/admin/questions/topics/{id}", s.handleSetTopicState)
				r.Post("/admin/questions/manual", s.handleManualQuestions)
				r.Get("/admin/questions/sources", s.handleQuestionSources)
				r.Post("/admin/questions/gather", s.handleGatherQuestions)
				r.Get("/admin/writer", s.handleWriterStatus)
				r.Put("/admin/writer/settings", s.handleWriterSettings)
				r.Post("/admin/writer/run", s.handleWriterRun)
				r.Get("/admin/indexing", s.handleIndexing)
				r.Post("/admin/indexing/submit", s.handleIndexingSubmit)
				r.Post("/admin/indexing/inspect", s.handleIndexingInspect)
			})
		})
	})

	return r
}

// securityHeaders goes on every answer: JSON is never to be sniffed into
// something a browser runs, and nothing the API serves belongs in a frame.
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		next.ServeHTTP(w, r)
	})
}

// cors allows exactly the app origin, with credentials, because the session is
// a cookie. A wildcard would not be allowed to carry one anyway.
func (s *Server) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && origin == s.Cfg.AppOrigin {
			h := w.Header()
			h.Set("Access-Control-Allow-Origin", origin)
			h.Set("Access-Control-Allow-Credentials", "true")
			h.Set("Access-Control-Allow-Headers", "Content-Type")
			h.Set("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS")
			// A refusal says how long to wait; across origins the app can only
			// read that if it is listed here.
			h.Set("Access-Control-Expose-Headers", "Retry-After")
			h.Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) requireUser(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, ok := auth.UserFrom(r.Context()); !ok {
			failCode(w, http.StatusUnauthorized, "signIn", "sign in first")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// requireAdmin re-checks on the server what the client's RequireAdmin route only
// hides. The client flag is a convenience; this is the rule.
func (s *Server) requireAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u, ok := auth.UserFrom(r.Context())
		if !ok || !u.IsAdmin {
			fail(w, http.StatusForbidden, "admins only")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	if err := s.Store.Pool().Ping(r.Context()); err != nil {
		fail(w, http.StatusServiceUnavailable, "database unreachable")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok"})
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if body != nil {
		_ = json.NewEncoder(w).Encode(body)
	}
}

func fail(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

// failCode is fail with a stable code beside the sentence, for the errors a
// learner can meet. The sentence is English and for whoever reads the response;
// the code is what the app looks up to say it in the learner's own language, so
// rewording a message here does not silently undo a translation there.
func failCode(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]string{"error": message, "code": code})
}

// failErr maps the few error kinds handlers share; anything else is a 500 with
// the detail kept server-side.
func (s *Server) failErr(w http.ResponseWriter, err error, action string) {
	if errors.Is(err, store.ErrNotFound) || errors.Is(err, storage.ErrNotFound) {
		fail(w, http.StatusNotFound, "not found")
		return
	}
	if errors.Is(err, errUnsupportedMedia) {
		fail(w, http.StatusUnsupportedMediaType, err.Error())
		return
	}
	// A cancelled context means the browser navigated away mid-request. Nothing
	// is wrong, and logging it as an error buries the ones that are — the test
	// run alone produced a screenful.
	if errors.Is(err, context.Canceled) {
		return
	}
	s.Log.Error(action, "error", err)
	failCode(w, http.StatusInternalServerError, "server", "something went wrong")
}

func decodeJSON(r *http.Request, into any) error {
	if ct := r.Header.Get("Content-Type"); ct != "" && !strings.HasPrefix(ct, "application/json") {
		return errors.New("expected application/json")
	}
	dec := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 1<<20))
	dec.DisallowUnknownFields()
	return dec.Decode(into)
}
