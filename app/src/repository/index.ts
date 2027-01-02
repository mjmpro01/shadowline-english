import { api, ApiError } from '../lib/api'
import type {
  Banner,
  Dub,
  Episode,
  Gloss,
  Playlist,
  PlaylistList,
  SectionPage,
  SectionRow,
  Profile,
  SearchResults,
  Take,
  Video,
  VocabStatus,
  VocabWord,
} from '../data/types'

/**
 * The app's data seam. Records live on the server now; this is the only module
 * that knows the shape of the API, and screens talk to the store rather than to
 * either.
 *
 * Writes are per record rather than per collection. The localStorage version
 * saved whole arrays — `saveVideos(videos[])` — which was fine for one browser
 * and would have had two devices overwriting each other's work.
 */
export interface Repository {
  me(): Promise<Profile | null>
  logout(): Promise<void>

  /** The library's top level, a page at a time: series with their counts and
   *  badges, and how many series there are in all. */
  playlistPage(offset: number, limit: number): Promise<PlaylistList>
  /** The shelves that have series on them, each with the start of its row. */
  sections(): Promise<SectionRow[]>
  /** One shelf, a page at a time. */
  section(slug: string, offset: number, limit: number): Promise<SectionPage>
  /** One series and its episodes, together: there is no moment worth rendering
   *  where the screen has the heading and not the list. */
  playlist(slug: string): Promise<PlaylistPage>
  /** One episode, its clips, and the series it is in — the last so the screen
   *  can offer the way back up by name without a second round trip. */
  episode(id: string): Promise<EpisodePage>
  /** One search across all three levels. */
  searchLibrary(query: string): Promise<SearchResults>

  /** The clips a screen already knows it wants. There is no endpoint for the
   *  whole library any more: it was 7.4MB at sign-in, most of it signed poster
   *  URLs for clips nobody was going to open. */
  clipsByIds(ids: string[]): Promise<Video[]>
  /** One clip, or null when it is not there any more. */
  clip(id: string): Promise<Video | null>
  /** Everything the server keeps about this learner, as a JSON file. */
  exportAccount(): Promise<Blob>
  /** Sets a new password; the current one has to be right. */
  changePassword(current: string, next: string): Promise<void>
  /** Deletes this account and everything in it, confirmed by its address. */
  deleteAccount(email: string): Promise<void>
  /** The announcements showing now on one screen, for this app language. */
  banners(placement: 'dashboard' | 'library', locale: string): Promise<Banner[]>
  /** What the dashboard offers; an admin picks these. */
  featuredClips(): Promise<Video[]>
  /** The server's public key for push, or null when reminders are off there. */
  pushKey(): Promise<string | null>
  subscribePush(sub: PushSubscriptionBody): Promise<void>
  unsubscribePush(endpoint: string): Promise<void>
  reminders(): Promise<Reminders>
  saveReminders(prefs: Omit<Reminders, 'subscribed' | 'promptDismissed'>): Promise<Reminders>
  /** Sends a reminder now; answers how many of the learner's browsers took it. */
  testReminder(): Promise<number>
  dismissReminderPrompt(): Promise<void>
  /** Where the learner left off, or null. */
  continueWatching(): Promise<Continue | null>
  /** Today's new words, drawn the first time they are asked for. */
  /** The learning path: stages, lessons, what is open and what comes next. */
  path(): Promise<LearningPath>
  setPathStart(stage: string): Promise<LearningPath>
  /** The placement test's material: a few words and lines of each stage. */
  placement(): Promise<Placement>
  /** A placement test taken: the stage it recommends. It does not set the start. */
  finishPlacement(scores: Record<string, number>): Promise<{ recommended: string }>
  pathLesson(id: string): Promise<PathLesson>
  finishPathLesson(id: string, score: number, wrong?: WrongAnswer[]): Promise<{ passed: boolean; stars: number; best: number; first: boolean; added: number }>
  pathExam(stage: string): Promise<PathExam>
  finishPathExam(stage: string, score: number, wrong?: WrongAnswer[]): Promise<{ passed: boolean; best: number; first: boolean; next: string }>
  dailyWords(): Promise<DailyWords>
  saveDailyPrefs(perDay: number, level: WordLevel): Promise<DailyPrefs>
  /** Puts the day's words in the vocabulary, scheduled by how the quiz went. */
  finishDailyWords(results: DailyResult[], wrong?: WrongAnswer[]): Promise<{ added: number; first: boolean }>
  /** "Từ vựng TOEIC": the topics, a topic's words, and the end of a set. */
  toeicTopics(): Promise<{ topics: ToeicTopicCard[]; setSize: number }>
  toeicTopic(topic: string): Promise<ToeicTopicWords>
  finishToeicWords(topic: string, results: DailyResult[]): Promise<{ added: number; first: boolean }>
  finishDailyDictation(right: number, total: number, missed?: string[]): Promise<{ first: boolean }>
  /** The day's review of the learner's mistakes: what is due, and words for wrong options. */
  mistakeReview(): Promise<MistakeReview>
  /** A review answered. */
  finishMistakeReview(results: { id: number; right: boolean }[]): Promise<MistakeReviewDone>
  /** The question bank's full tests, by level, with the learner's results. */
  bankTests(): Promise<{ tests: BankTestCard[]; pass: number }>
  /** One test to take, without its answers. */
  bankTest(id: string): Promise<BankTest>
  /** A test answered: marked on the server and kept. */
  finishBankTest(id: string, sheet: BankSheet): Promise<BankResult>
  /** One of the learner's attempts, to look back over. */
  bankAttempt(id: number): Promise<BankResult>
  /** The learner's mistakes, those to learn first. */
  mistakes(page: number): Promise<{ items: Mistake[]; more: boolean }>
  /** Sets a mistake aside as learned. */
  dismissMistake(id: number): Promise<void>
  /** A page of the blog's published articles in one language, newest first. */
  blogPosts(lang: BlogLang, page: number): Promise<BlogList>
  /** One published article, its body already rendered by the server. */
  blogPost(lang: BlogLang, slug: string): Promise<BlogPost>
  /** Episodes new to the learner, followed series first. */
  newEpisodes(): Promise<NewEpisodes>
  /** Counts an arrival at a part of the app (lib/features.ts). */
  openedFeature(feature: string): Promise<void>
  /** Records that the learner opened an episode: no longer new to them. */
  markSeen(episodeId: string): Promise<void>
  follow(slug: string): Promise<void>
  unfollow(slug: string): Promise<void>
  /** Today: points toward the goal, the streak, and what is left to do. */
  today(): Promise<Today>
  /** Chooses the daily goal, in points, and answers with today after it. */
  setGoal(points: DailyGoal): Promise<Today>
  /** Câu hỏi hôm nay: one bank question a day, at the learner's level. */
  todaysQuestion(): Promise<TodaysQuestion>
  /** Answers it, once: the answer and why come back. */
  answerTodaysQuestion(choice: number): Promise<TodaysQuestion>
  /** What to practise next — a clip never tried, or the one that went worst.
   *  A question about the whole library, so the server answers it. */
  nextUp(): Promise<Video | null>
  /** The counts and the tags the app used to work out by counting a library
   *  it had been sent. */
  librarySummary(): Promise<LibrarySummary>
  clipAudioURL(clipId: string): Promise<string | null>
  /** Null until the cutter has produced one, and for ever on an audio clip. */
  clipVideoURL(clipId: string): Promise<string | null>

  listTakes(): Promise<Take[]>
  createTake(clipId: string, audio: Blob): Promise<Take>
  getTake(takeId: string): Promise<Take>
  /** Throws away a recording and its audio. */
  deleteTake(takeId: string): Promise<void>
  takeAudioURL(takeId: string): Promise<string | null>
  /** Asks for the take to be muxed onto its clip, and reads how that is going. */
  requestDub(takeId: string): Promise<Dub>
  dub(takeId: string): Promise<Dub>

  /** Asks for a word to be looked up, and answers with the gloss if somebody
   *  already has. The line it was tapped in decides which sense gets written
   *  down, the first time anybody taps it. */
  lookUpWord(word: string, context: string): Promise<Gloss>
  /** Reads a lookup already asked for, for the wait after a `pending`. */
  wordGloss(word: string): Promise<Gloss>

  listVocab(): Promise<VocabWord[]>
  createVocabWord(word: NewVocabWord): Promise<VocabWord>
  updateVocabWord(id: string, patch: VocabPatch): Promise<VocabWord>
  deleteVocabWord(id: string): Promise<void>

  updateProfile(name: string): Promise<Profile>
  setNativeLanguage(language: string): Promise<Profile>
  uploadAvatar(avatar: Blob): Promise<Profile>

  leaderboard(): Promise<LeaderboardRow[]>
  /** This week's board; a week just ended has its medals given out first. */
  weeklyLeaderboard(): Promise<WeeklyBoard>
  /** The learner's weekly medals. */
  medals(): Promise<LearnerMedals>
  /** Where the learner stands on every achievement track. */
  achievements(): Promise<AchievementBoard>
  /** Achievements unlocked and not yet celebrated, oldest first. */
  newAchievements(): Promise<UnlockedAchievement[]>
  /** Records that these have been celebrated. */
  markAchievementsSeen(ids: string[]): Promise<void>

  /** The learner's coins, today's, and where the latest came from. */
  wallet(): Promise<Wallet>
  /** The learner's fighter, the characters they own, and the roster. */
  arena(): Promise<ArenaState>
  /** Makes the fighter, as one of the free characters. */
  createFighter(name: string, character: string): Promise<ArenaState>
  renameFighter(name: string): Promise<ArenaState>
  /** Buys a character with coins; it is kept. */
  buyCharacter(id: string): Promise<ArenaState>
  /** Plays a character already owned. */
  selectCharacter(id: string): Promise<ArenaState>
  /** The tower's floors, the fighter's energy and level, and a duel under way. */
  tower(): Promise<Tower>
  /** The duel under way, or null. */
  duel(): Promise<Duel | null>
  startDuel(floor: number, voice: boolean): Promise<Duel>
  /** Goes on with a voice duel by choosing answers. */
  quietDuel(): Promise<Duel>
  /** One answer; a right one fires the skill or the ultimate by itself when ready. */
  answerDuel(duel: Duel, answer: string): Promise<{ turn: DuelTurn; duel: Duel }>
  fleeDuel(): Promise<void>
  /** Three rivals to fight: learners rated nearest, or sparring bots. */
  rivals(): Promise<Rival[]>
  arenaDaily(): Promise<ArenaDaily>
  /** The week's boss: its shared health, the damage board, fights left today. */
  worldBoss(): Promise<WorldBoss>
  startBossDuel(): Promise<Duel>
  claimQuest(quest: string): Promise<ArenaDaily>
  checkin(): Promise<{ reward: CheckinReward; daily: ArenaDaily }>
  startPvP(rival: string): Promise<Duel>
  /** This week's Arena board; a week just ended has its top three paid first. */
  arenaBoard(): Promise<ArenaBoard>

  /** A passage to write down, starting at one line of an episode: the lines
   *  after it to make half a minute to a minute and a half, cut into phrases. */
  dictation(clipId: string): Promise<Passage>
  /** Keeps how a dictation went; it comes back to be listened to tomorrow. */
  saveDictation(dictation: NewDictation): Promise<Dictation>
  /** The dictations due to be listened to again today, and the latest. */
  dictations(): Promise<DictationList>
  reviewDictation(id: string): Promise<void>

  /** The dialogues to learn, with how many lines of each this learner knows. */
  dialogues(): Promise<DialogueSummary[]>
  /** One dialogue, by id or slug, with this learner's readings of each line. */
  dialogue(ref: string): Promise<LearnerDialogue>
  /** Counts one reading aloud of a line: heard of total words, when the
   *  browser could listen; nothing heard of nothing when it could not. */
  readLine(dialogueId: string, line: number, heard: number, total: number): Promise<LinePasses>
  phrasebook(): Promise<PhrasebookEntry[]>
  addPhrase(phrase: PhraseInput): Promise<PhrasebookEntry>
  updatePhrase(id: string, phrase: PhraseInput): Promise<PhrasebookEntry>
  deletePhrase(id: string): Promise<void>

  /** The learner's role-plays with the tutor, the latest first. */
  roleplays(): Promise<Roleplay[]>
  roleplay(id: string): Promise<RoleplaySession>
  /** Opens a role-play, with the tutor's first line in its part. */
  startRoleplay(start: RoleplayStart): Promise<RoleplaySession>
  /** What the learner said, back said better when it could be, and the
   *  tutor's next line. */
  roleplayTurn(id: string, text: string): Promise<RoleplayReply>
  /** Ends a role-play with feedback on the whole of it. */
  endRoleplay(id: string): Promise<RoleplayFeedback>
  deleteRoleplay(id: string): Promise<void>

  /** The tasks to write to, and the learner's writings, the latest first. */
  writing(): Promise<{ tasks: WritingTask[]; writings: WritingSummary[] }>
  /** Has the tutor mark a writing, and keeps it. */
  markWriting(submission: WritingSubmission): Promise<Writing>
  writingById(id: string): Promise<Writing>
  deleteWriting(id: string): Promise<void>
  /** The tasks to answer out loud, and the learner's answers, the latest first. */
  speaking(): Promise<{ tasks: SpeakingTask[]; speakings: SpeakingSummary[] }>
  /** Sends a recording to be listened to; ask speakingById until it is heard. */
  createSpeaking(task: string, audio: Blob): Promise<Speaking>
  speakingById(id: string): Promise<Speaking>
  /** Marks an answer that has been heard. */
  markSpeaking(id: string, locale: string): Promise<Speaking>
  speakingAudio(id: string): Promise<string | null>
  deleteSpeaking(id: string): Promise<void>
  /** The seven parts, and how much of each has been practised. */
  games(): Promise<GamesState>
  /** Thám tử: the mysteries, and how the learner did at each. */
  cases(): Promise<CaseList>
  case(id: string): Promise<Case>
  /** A suspect's line and the clue against it; `misses` is the tries failed so far. */
  accuse(id: string, accusation: CaseAccusation & { misses: number }): Promise<CaseVerdict>
  /** Nhìn là hiểu: the lessons in pictures, and those done. */
  lookUnits(): Promise<LookList>
  lookUnit(id: string): Promise<LookUnit>
  /** A lesson done to its end: `slips` is the questions missed at first,
   *  `missed` the actions they were about. */
  finishLook(id: string, slips: number, missed: string[]): Promise<LookDone>
  /** Thoát khỏi phòng: the rooms, and how far the learner is in each. */
  rooms(): Promise<RoomList>
  room(id: string): Promise<EscapeRoom>
  openLock(id: string, lock: string, answer: string): Promise<RoomMove>
  /** The next hint for a lock; `have` is how many of its hints are shown. */
  hintLock(id: string, lock: string, have: number): Promise<EscapeRoom>
  /** The words of a new round of a game. */
  gameRound(game: string, level: string): Promise<GameRound>
  gameBoard(): Promise<GameBoard>
  /** Today's three quests in the games. */
  gameQuests(): Promise<GameQuests>
  claimGameQuest(quest: string): Promise<GameQuests>
  finishGame(game: GameName, play: { round: string; answers: { word: string; right: boolean }[] }): Promise<GameResult>
  toeicParts(): Promise<{ parts: ToeicPartCard[] }>
  /** The next set of a part to practise, without its answers. */
  toeicPart(part: string): Promise<BankPart>
  /** One item of a set answered: marked, and explained. */
  practiseToeic(item: string, answers: Record<string, number>): Promise<ToeicPracticed>
  /** The TOEIC target, the scores so far and how each kind of question goes. */
  toeicProgress(): Promise<ToeicProgress>
  setToeicGoal(goal: ToeicGoal): Promise<ToeicProgress>
  /** What to do today for the TOEIC, and the days around it. */
  toeicPlan(): Promise<ToeicPlan>
  /** The mock tests to sit, and the learner's own, the latest first. */
  mocks(): Promise<{ papers: MockPaper[]; mocks: MockSummary[] }>
  /** Starts a speaking test, or hands in a writing one with its texts by
   *  question number. */
  createMock(paper: string, texts?: Record<number, string>): Promise<Mock>
  mockById(id: string): Promise<Mock>
  answerMock(id: string, number: number, audio: Blob): Promise<void>
  /** Marks a test once all its recordings have been listened to. */
  markMock(id: string, locale: string): Promise<Mock>
  deleteMock(id: string): Promise<void>
}

export type RoleplayScenario = 'interview' | 'presentation' | 'dialogue' | 'lesson'

export interface RoleplayStart {
  scenario: RoleplayScenario
  /** The job, or what the talk is about. */
  topic?: string
  /** For a dialogue: its id or slug, and the side the learner plays. */
  dialogueId?: string
  /** For a lesson: the learning-path lesson whose conversation is played. */
  lessonId?: string
  side?: 'A' | 'B'
}

export interface Roleplay {
  id: string
  scenario: RoleplayScenario
  dialogueId: string | null
  /** The learning-path lesson played, for a lesson. */
  pathLesson: string | null
  title: string
  topic: string
  ownSide: '' | 'A' | 'B'
  createdAt: string
  updatedAt: string
  endedAt: string | null
}

export interface RoleplayTurn {
  role: 'user' | 'assistant'
  content: string
  /** On the learner's turns: how it would sound more natural, and why. */
  better: string
  why: string
}

export interface RoleplayReply {
  better: string
  why: string
  reply: string
}

export interface RoleplayFeedback {
  summary: string
  strengths: string[]
  fixes: { said: string; better: string; why: string }[]
  phrases: DialoguePhrase[]
}

export interface RoleplaySession extends Roleplay {
  turns: RoleplayTurn[]
  feedback: RoleplayFeedback | null
}

/** Luyện viết: an email to answer, an opinion to give, or a topic of one's own. */
export type WritingKind = 'email' | 'opinion' | 'free' | 'sentence'

/** One thing to write, as the server sets it. */
export interface WritingTask {
  id: string
  kind: WritingKind
  level: string
  title: string
  /** The message to answer, for an email task. */
  email?: string
  /** For one sentence about a photo (mock tests): the photo, what it shows in
   *  Vietnamese, and the two words to use. */
  image?: string
  scene?: string
  use?: string[]
  /** What the writing has to do. */
  prompt: string
  minWords: number
  maxWords: number
}

/** The tutor's marks on a writing: four criteria, each 0 to 5. */
export interface WritingFeedback {
  scores: { task: number; grammar: number; vocabulary: number; organisation: number }
  /** The CEFR level the writing shows; '' when the tutor gave none. */
  level: string
  summary: string
  strengths: string[]
  corrections: { original: string; corrected: string; why: string; vi: string }[]
  /** The whole text written again, as a model. */
  improved: string
  tips: string[]
}

/** One writing, as the history lists it. */
export interface WritingSummary {
  id: string
  task: string
  kind: WritingKind
  title: string
  words: number
  /** Out of 100. */
  score: number
  createdAt: string
}

export interface Writing extends WritingSummary {
  /** The task as it was set, with the email it answered. */
  prompt: string
  body: string
  feedback: WritingFeedback
}

/** Luyện nói: a text to read aloud, a photo to describe, a question to answer,
 *  one to answer from a page of information, an opinion to give. */
export type SpeakingKind = 'read' | 'photo' | 'answer' | 'info' | 'opinion'

/** One thing to say, as the server sets it. */
export interface SpeakingTask {
  id: string
  kind: SpeakingKind
  level: string
  title: string
  /** What to read aloud. */
  text?: string
  /** The photo to describe, and what it shows in Vietnamese. */
  image?: string
  scene?: string
  /** A question: who asks and about what, and which of the set's three it is. */
  set?: string
  number?: number
  situation?: string
  question?: string
  /** The page to answer from, and the seconds to read it before the first of
   *  its questions is shown. */
  info?: string
  look?: number
  /** Seconds to get ready, and to talk. */
  prep: number
  speak: number
}

/** pending: not listened to yet; heard: not marked yet. */
export type SpeakingStatus = 'pending' | 'heard' | 'marked' | 'failed'

/** One spoken answer, as the history lists it. */
export interface SpeakingSummary {
  id: string
  task: string
  kind: SpeakingKind
  title: string
  status: SpeakingStatus
  /** Out of 100, once marked. */
  score: number | null
  createdAt: string
}

/** Which words of a text read aloud were heard. */
export interface SpeakingWords {
  accuracy: number
  line: { text: string; heard: boolean }[]
}

export interface Speaking extends SpeakingSummary {
  prompt: string
  /** Why it failed: 'silent', 'unreadable', 'noTranscriber' or 'error'. */
  error: string
  seconds: number
  transcript: string
  words: SpeakingWords | null
  /** The tutor's marks; null for a text read aloud. */
  feedback: WritingFeedback | null
}

/** Thi thử Nói và Viết: one question of a paper, with one task or the other. */
export interface MockItem {
  number: number
  max: number
  speaking?: SpeakingTask
  writing?: WritingTask
}

/** Questions given together. `seconds` is for all of them; 0 in a speaking
 *  paper, where each question has its own clock. */
export interface MockSection {
  kind: SpeakingKind | WritingKind
  first: number
  last: number
  seconds: number
}

export interface MockPaper {
  id: string
  skill: 'speaking' | 'writing'
  number: number
  minutes: number
  sections: MockSection[]
  items: MockItem[]
}

export interface MockSummary {
  id: string
  paper: string
  skill: 'speaking' | 'writing'
  status: 'open' | 'marked'
  /** Our estimate, out of 200. */
  score: number | null
  createdAt: string
}

export interface MockMark {
  number: number
  score: number
  max: number
  kind: SpeakingKind | WritingKind
  /** blank and silent score nothing; failed is left out of the score. */
  missing?: 'blank' | 'silent' | 'failed'
  comment: string
  corrections: WritingFeedback['corrections']
  better: string
}

export interface Mock extends MockSummary {
  texts: Record<number, string>
  answers: {
    number: number
    id: string
    status: SpeakingStatus
    error: string
    seconds: number
    transcript: string
    words: SpeakingWords | null
  }[]
  report: { level: string; summary: string; strengths: string[]; tips: string[]; items: MockMark[] } | null
  /** The paper it was sat on; null when it is no longer offered. */
  test: MockPaper | null
}

export interface WritingSubmission {
  task: string
  /** The learner's own topic, for the task "free". */
  topic?: string
  text: string
  /** The language the explanations are written in. */
  locale: string
}

export interface DialogueLine {
  speaker: 'A' | 'B'
  /** Who they are in the scene: "Barista", "You". */
  name: string
  text: string
  /** What it means in Vietnamese. */
  vi: string
  /** The clip of the video this line is said in, for a video dialogue. */
  clipId?: string
}

export interface DialoguePhrase {
  phrase: string
  note: string
}

export type DialogueLevel = 'A1' | 'A2' | 'B1' | 'B2'

export interface DialogueSummary {
  id: string
  slug: string
  title: string
  /** In Vietnamese: where this is and who is talking. */
  situation: string
  topic: string
  level: DialogueLevel
  lines: number
  /** Lines read aloud the goal's number of times. */
  known: number
  /** Whether its lines are played from a video. */
  video?: boolean
}

export interface LinePasses {
  passes: number
  /** The most of the line the browser ever heard, 0 to 1. */
  best: number
}

export interface LearnerDialogue {
  id: string
  slug: string
  title: string
  situation: string
  topic: string
  level: DialogueLevel
  lines: DialogueLine[]
  phrases: DialoguePhrase[]
  /** One per line, in order. */
  passes: LinePasses[]
  /** How many readings make a line known. */
  goal: number
}

export interface PhraseInput {
  dialogueId?: string | null
  situation: string
  phrase: string
  note: string
}

export interface PhrasebookEntry {
  id: string
  /** Null when written by hand, or once the dialogue is gone. */
  dialogueId: string | null
  situation: string
  phrase: string
  note: string
  createdAt: string
  updatedAt: string
}

export interface Passage {
  episode: { id: string; title: string }
  clips: { id: string; title: string; durationSeconds: number; text: string }[]
  /** Seconds from the start of their clip's own sound. */
  chunks: { clipId: string; start: number; end: number; text: string }[]
  totalSeconds: number
}

export interface DictationErrors {
  missingEnding: number
  shortWord: number
  unknownWord: number
  sound: number
  linking: number
  other: number
}

/** A quiz answer got wrong: a word's meaning, or a line. */
export interface WrongAnswer {
  /** A word's meaning, a line's, or a bank question (its id). */
  kind: 'meaning' | 'line' | 'bank'
  item: string
}

/** What kind of review question a mistake makes. */
export type MistakeKind = 'meaning' | 'line' | 'spell' | 'say' | 'bank'

/** One of the learner's mistakes, to review until learned. */
export interface Mistake {
  id: number
  kind: MistakeKind
  item: string
  source: 'path' | 'exam' | 'daily' | 'duel' | 'dictation' | 'take' | 'test' | 'toeic' | 'writing' | 'speaking' | 'game'
  detail: {
    meaningVi?: string
    ipa?: string
    example?: string
    exampleVi?: string
    vi?: string
    clipId?: string
    /** A bank question: the sentence with its gap, the options, the right one, and why. */
    prompt?: string
    options?: string[]
    answer?: string
    explain?: string
  }
  misses: number
  streak: number
  dueAt: string
  lastWrongAt: string
  resolvedAt: string | null
}

export type BankLevel = 'A1' | 'A2' | 'B1' | 'B2'

/** A test's level, or TOEIC for the TOEIC mini tests. */
export type BankTestLevel = BankLevel | 'TOEIC'

/** A test in the list, with how the learner has done on it. */
/** A part of the test and how far the learner has practised it: `got` of
 *  `asked` questions right, as each was last answered. */
export interface ToeicPartCard {
  part: number
  listening: boolean
  items: number
  seen: number
  got: number
  asked: number
}

export interface ToeicPracticed {
  item: BankItem
  got: number
  asked: number
}

export type ToeicSkill = 'listening' | 'reading' | 'speaking' | 'writing'

/** What a learner is aiming at in the TOEIC; null where they have not said. */
export interface ToeicGoal {
  listeningReading: number | null
  speaking: number | null
  writing: number | null
  /** yyyy-mm-dd */
  examOn: string | null
  /** How long to study a day: 15, 30 or 60; null for the usual 30. */
  minutes: number | null
}

/** One thing to do in the TOEIC plan. */
export interface ToeicTask {
  kind: 'mistakes' | 'part' | 'words' | 'speaking' | 'writing' | 'test' | 'mockSpeaking' | 'mockWriting'
  /** 1 to 7. */
  part?: number
  topic?: ToeicTopic
  /** The id of a test, and whether it is a full one. */
  test?: string
  full?: boolean
  minutes: number
  /** How many make it done, and how many are done today. */
  need: number
}

export interface ToeicPlan {
  /** Today, yyyy-mm-dd, in Vietnam. */
  day: string
  goal: ToeicGoal
  daysLeft: number | null
  minutes: number
  tasks: (ToeicTask & { got: number; done: boolean })[]
  /** This week from Monday to today; nothing was planned on a day away. */
  week: { day: string; planned: number; done: number }[]
  /** The next days as they look now, up to the exam. */
  ahead: { day: string; tasks: ToeicTask[] }[]
}

/** One estimated score; a mini test's is rougher. */
export interface ToeicScore {
  skill: ToeicSkill
  score: number
  at: string
  mini: boolean
}

/** A kind of question over the last tests that asked it: `p1` to `p7` by right
 *  answers, a mock test's kinds by points. */
export interface ToeicPart {
  skill: ToeicSkill
  part: string
  got: number
  of: number
}

export interface ToeicProgress {
  goal: ToeicGoal
  daysLeft: number | null
  /** Oldest first. */
  scores: ToeicScore[]
  parts: ToeicPart[]
}

export interface BankTestCard {
  id: string
  level: BankTestLevel
  title: string
  minutes: number
  attempts: number
  /** The best whole test: a level test's percent, a TOEIC test's estimate. */
  best: number | null
  /** A full TOEIC test, of 200 questions; a mini test has none. */
  form?: 'full'
  /** A full TOEIC test's best Listening and best Reading, whole or alone. */
  bestListening?: number
  bestReading?: number
}

export interface BankQuestion {
  id: string
  kind: 'choice' | 'tf'
  q: string
  options: string[]
}

export interface BankLine {
  speaker: 'A' | 'B'
  name: string
  text: string
}

/** One of the two or three texts of a TOEIC part 7 set. */
export interface BankPassage {
  kind: string
  title: string
  text: string
}

/** A TOEIC item as it is asked. What is heard is not shown: a part 1 or 2
 *  item's options are only their letters, and a script's lines come only
 *  while its audio is being made, for the browser to read them aloud. */
export interface BankToeicItem {
  id: string
  type: 'p1' | 'p2' | 'listening' | 'gv' | 'p6' | 'reading'
  part: number
  title?: string
  kind?: string
  text?: string
  stem?: string
  image?: string
  scene?: string
  options?: string[]
  clipId?: string
  lines?: BankLine[]
  /** A part 7 set of several texts, in place of text. */
  texts?: BankPassage[]
  questions?: BankQuestion[]
}

/** One of a TOEIC test's seven parts. */
export interface BankPart {
  part: number
  listening: boolean
  items: BankToeicItem[]
}

/** A test to take: a level's four sections, or a TOEIC mini test's parts. */
export interface BankTest {
  id: string
  level: BankTestLevel
  title: string
  minutes: number
  /** A full TOEIC test, which can also be taken one half at a time. */
  form?: 'full'
  gv: { id: string; skill: 'grammar' | 'vocab'; tag: string; stem: string; options: string[] }[]
  reading: { id: string; title: string; kind?: string; text: string; questions: BankQuestion[] }
  /** Heard from its clip; read by the browser from its lines while the clip is being made. */
  listening: { id: string; title: string; clipId?: string; lines?: BankLine[]; questions: BankQuestion[] }
  speaking: { id: string; mode: 'read' | 'answer'; text: string; vi: string; keywords?: string[] }[]
  parts?: BankPart[]
}

export interface BankSpoken {
  heard: number
  total: number
}

export interface BankSheet {
  attemptKey: string
  startedAt?: string
  answers: Record<string, number>
  spoken: Record<string, BankSpoken>
  /** A full TOEIC test's half taken alone. */
  half?: ToeicHalf
}

/** A full TOEIC test's half: its Listening (parts 1–4) or Reading (5–7). */
export type ToeicHalf = 'listening' | 'reading'

export type BankSectionName = 'gv' | 'reading' | 'listening' | 'speaking'

export interface BankSection {
  /** A level test's section, or a TOEIC part: p1 to p7. */
  name: BankSectionName | `p${number}`
  right: number
  total: number
  percent: number
  counted: boolean
}

/** An item in full, as a finished test shows it: answers and why. */
export interface BankItem {
  id: string
  type: 'gv' | 'reading' | 'listening' | 'speaking' | 'p1' | 'p2' | 'p6'
  part?: number
  image?: string
  scene?: string
  skill?: string
  tag?: string
  stem?: string
  options?: string[]
  answer: number
  explain?: string
  title?: string
  kind?: string
  text?: string
  lines?: BankLine[]
  texts?: BankPassage[]
  questions?: (BankQuestion & { answer: number; explain: string })[]
  mode?: 'read' | 'answer'
  vi?: string
  model?: string
  keywords?: string[]
}

export interface BankToeicScore {
  listening: number
  reading: number
  listeningRight: number
  readingRight: number
  /** Questions in each half: 25 in a mini test, 100 in a full one. */
  out: number
  /** The half taken alone, which then has its own estimate and no total. */
  half?: ToeicHalf
}

export interface BankResult {
  attemptId: number
  testId: string
  level: BankTestLevel
  marked: {
    sections: BankSection[]
    total: number
    wrong: string[]
    tags: Record<string, number>
    /** A TOEIC mini test's estimated score; total is then their sum, 10 to 990. */
    score?: BankToeicScore
  }
  sheet: { answers: Record<string, number>; spoken: Record<string, BankSpoken> }
  items: BankItem[]
  first?: boolean
}

export interface MistakeReview {
  items: Mistake[]
  extras: { word: string; meaningVi: string }[]
  due: number
  open: number
  learnedWeek: number
}

export interface MistakeReviewDone {
  learned: number
  right: number
  total: number
  due: number
  first: boolean
}

export interface NewDictation {
  firstClipId: string
  clipIds: string[]
  total: number
  right: number
  errors: DictationErrors
  /** The words written wrong or left out, for the review. */
  missed?: string[]
}

export interface Dictation {
  id: string
  episodeId: string
  episodeTitle: string
  /** Null once the line it started at has been deleted. */
  firstClipId: string | null
  firstLine: string
  /** Where in the episode it starts, from 1; what is shown in place of the
   *  line, which would give the passage away. 0 once that line is deleted. */
  firstLineNumber: number
  total: number
  right: number
  errors: DictationErrors
  createdAt: string
  reviewOn: string
  reviewedAt: string | null
}

/** Daily goals a learner can choose, in points: a take is 2, a flashcard 1, a
 *  dictation 5, listening to one again 3, a dialogue line 1, a tutor turn 2. */
export const DAILY_GOALS = [10, 20, 40] as const
export type DailyGoal = (typeof DAILY_GOALS)[number]

/** The day's question from the bank. Its answer and why come once answered. */
export interface TodaysQuestion {
  day: string
  id: string
  level: string
  stem: string
  options: string[]
  /** The option chosen; null before answering. */
  chosen: number | null
  answer?: number
  explain?: string
  /** The answer counted: the day's first, and right. */
  first?: boolean
}

export interface Today {
  day: string
  goal: number
  goalChosen: boolean
  points: number
  reached: boolean
  /** The coins reaching the goal adds to the wallet. */
  goalCoins: number
  streak: {
    count: number
    best: number
    freezes: number
    /** Today already has learning in it. */
    today: boolean
    /** Alive, but it ends tonight unless something is learned today. */
    atRisk: boolean
  }
  nextClip: Video | null
  vocabDue: number
  /** The learner's mistakes due for review now. */
  mistakesDue: number
  dictationsDue: number
  firstDictation: Dictation | null
  /** Today's new words from the word bank: how many, and whether they are learned. */
  dailyWords: { count: number; finished: boolean }
  /** The learning path's next step, once a start is chosen. */
  path: { next: PathNext | null; doneToday: number } | null
  /** Reminders on, with a browser to send to. */
  remindersOn: boolean
  /** The learner said "later" to being asked to turn reminders on. */
  reminderPromptDismissed: boolean
}

/** What the learner wants to be reminded of, and when. */
export interface Reminders {
  enabled: boolean
  /** "HH:MM" in `tz`. */
  remindAt: string
  tz: string
  locale: 'vi' | 'en'
  streak: boolean
  newEpisodes: boolean
  /** The weekly race: a medal won, achievements unseen, a close Sunday. */
  competition: boolean
  promptDismissed: boolean
  /** A browser of theirs is subscribed. */
  subscribed: boolean
}

export interface PushSubscriptionBody {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export interface DictationList {
  due: Dictation[]
  recent: Dictation[]
}

export interface LibrarySummary {
  clips: number
  series: number
  categories: string[]
}

export interface PlaylistPage {
  playlist: Playlist
  episodes: Episode[]
  /** Whether the learner follows this series: by practising in it, or by
   *  pressing Follow. */
  following: boolean
}

/** Where the learner left off: an episode they were practising, how far
 *  through it they are, and the next clip in it. */
export type BlogLang = 'vi' | 'en'

export type WordLevel = 'A1' | 'A2' | 'B1' | 'B2'

/** The learning path, zero to hero. */
export interface PathText {
  vi: string
  en: string
}

export interface PathLessonItem {
  id: string
  title: PathText
  topic: string
  done: boolean
  stars: number
  locked: boolean
}

export type PathStageState = 'done' | 'skipped' | 'current' | 'open' | 'locked'

export interface PathStage {
  id: string
  level: string
  title: PathText
  about: PathText
  state: PathStageState
  lessons: PathLessonItem[]
  exam: { open: boolean; best: number; passed: boolean }
}

export interface PathNext {
  kind: 'lesson' | 'exam'
  stage: string
  lesson?: string
  title: PathText
  topic?: string
  position?: number
}

export interface LearningPath {
  /** The stage chosen to start from; '' until chosen. */
  start: string
  stages: PathStage[]
  next: PathNext | null
  level: string
  done: number
  total: number
  doneToday: number
}

export interface PathLine {
  speaker: string
  en: string
  vi: string
}

/** A grammar or vocabulary question from the bank, as the path asks it:
 *  the stem with its gap, four options, the right one and why. */
export interface PathBank {
  id: string
  tag: string
  stem: string
  options: string[]
  answer: string
  explain: string
}

export interface PathLesson {
  id: string
  title: PathText
  topic: string
  /** The bank's grammar tags the lesson teaches. */
  tags?: string[]
  /** Its grammar questions from the bank; none before A1. */
  bank: PathBank[]
  tip: string
  dialogue: { title: string; lines: PathLine[] }
  /** The dialogue's lines to write down, by index. */
  dictation: number[]
  stage: string
  position: number
  count: number
  entries: (BankWord & { inline: boolean })[]
  done: boolean
  stars: number
  best: number
  nextLesson: string
  /** The lesson ends with a conversation with the tutor (A2 on, when the
   *  tutor is set up). */
  talk: boolean
}

/** One stage's material for the placement test. */
export interface PlacementStage {
  id: string
  level: string
  title: PathText
  entries: (BankWord & { inline: boolean })[]
  lines: PathLine[]
  bank: PathBank[]
}

export interface Placement {
  stages: PlacementStage[]
  pass: number
}

export interface PathExam {
  stage: string
  title: PathText
  entries: (BankWord & { inline: boolean })[]
  lines: PathLine[]
  bank: PathBank[]
  best: number
  passed: boolean
  next: string
}
export const WORD_LEVELS: WordLevel[] = ['A1', 'A2', 'B1', 'B2']
export const DAILY_WORD_COUNTS = [5, 10, 20] as const

/** A word of the standard word bank. */
export interface BankWord {
  word: string
  pos: string
  level: WordLevel
  topic: string
  rank: number
  meaningVi: string
  example: string
  exampleVi: string
  ipa: string
  /** The clip that reads the example aloud, once the server has made it. */
  clipId?: string | null
}

export type GameName = 'catch' | 'build' | 'match' | 'hunt' | 'cafe' | 'ear'

/** One line of a café's ticket, and what can be tapped on it. */
export interface MenuField {
  id: string
  options: { id: string; label: string; icon?: string }[]
}

/** A customer's order, for Quán cà phê. */
export interface CafeOrder {
  id: string
  say: string
  /** The option that belongs on each line of the menu. */
  ticket: Record<string, string>
  look: CharacterLook
}

/** A word said, and the ones it could be, for Tai thính. */
export interface EarQuestion {
  id: string
  word: string
  options: { word: string; ipa: string; meaningVi: string }[]
  /** What tells them apart, in Vietnamese. */
  why: string
}

/** A sentence with one wrong word, for Săn lỗi sai. */
export interface HuntLine {
  id: string
  words: string[]
  /** The place of the wrong word, and what belongs there. */
  at: number
  right: string
  why: string
}

/** What the games' page shows. */
/** A sentence of a mystery; its Vietnamese comes once the case is closed. */
export interface CaseText {
  en: string
  vi?: string
}

export interface CaseCard {
  id: string
  level: WordLevel
  stage: string
  title: CaseText
  /** One to three; 0 closed unsolved; null while open. */
  stars: number | null
}

export interface CaseList {
  cases: CaseCard[]
  paid: boolean
  coins: number
}

/** A suspect, one of their lines and a clue, each by its place. */
export interface CaseAccusation {
  suspect: number
  line: number
  clue: number
}

export interface Case extends CaseCard {
  scene: CaseText[]
  suspects: { character: string; name: string; role: CaseText; lines: CaseText[]; look: CharacterLook }[]
  clues: CaseText[]
  words: { word: string; meaningVi: string }[]
  misses: number
  tries: number
  /** The suspect to look at, told before the last try. */
  liar: number | null
  answer: CaseAccusation | null
  why: CaseText | null
  /** Another case still open, or "". */
  next: string
}

export interface CaseVerdict {
  right: boolean
  /** The right suspect, whatever the line and the clue. */
  liar: boolean
  coins: number
  case: Case
}

export interface RoomCard {
  id: string
  level: WordLevel
  icon: string
  title: CaseText
  opened: number
  locks: number
  /** One to three; null while inside. */
  stars: number | null
}

export interface RoomList {
  rooms: RoomCard[]
  paid: boolean
  coins: number
}

/** Something in a room to look at, perhaps with a lock on it. */
export interface RoomThing {
  id: string
  icon: string
  name: CaseText
  text: CaseText[]
  lock?: {
    kind: 'digits' | 'word' | 'pick'
    ask: CaseText
    /** How many digits or letters. */
    length: number
    options?: string[]
    open: boolean
    hints: CaseText[]
    /** Once it is open. */
    answer?: string
    why?: CaseText
  }
}

/** Somebody doing something, drawn by LookScene. */
export interface LookPicture {
  who: 'man' | 'woman' | 'boy' | 'girl'
  verb: string
  /** One of the verb's objects, "" where it has only one thing to say. */
  object: string
}

export interface LookVerb {
  id: string
  base: string
  ing: string
  vi: string
  /** What it is done to, as said after the verb: {poss} is his or her, {to}
   *  the other person. */
  objects: Record<string, string>
}

export interface LookLine {
  picture: LookPicture
  text: string
  ask?: { q: string; right: LookPicture; wrong: LookPicture }
}

export interface LookCard {
  id: string
  level: string
  title: CaseText
  cover: LookPicture
  words: string[]
  stars: number | null
}

export interface LookList {
  units: LookCard[]
  paid: boolean
  coins: number
}

export interface LookUnit {
  id: string
  level: string
  title: CaseText
  cover: LookPicture
  verbs: LookVerb[]
  story: LookLine[]
  /** Actions of the lessons done before it. */
  known: LookVerb[]
}

export interface LookDone {
  stars: number
  coins: number
  /** The lesson to go on to, or "". */
  next: string
}

export interface EscapeRoom extends RoomCard {
  scene: CaseText[]
  words: { word: string; meaningVi: string }[]
  /** What the learner has got to so far. */
  things: RoomThing[]
  misses: number
  hints: number
  maxHints: number
  /** Another room not left yet, or "". */
  next: string
}

export interface RoomMove {
  right: boolean
  coins: number
  room: EscapeRoom
}

export interface GamesState {
  level: WordLevel
  best: { game: GameName; level: WordLevel; score: number; plays: number }[]
  /** The games that have given their coins today. */
  paid: GameName[]
  coins: number
}

export interface GameRound {
  id: string
  words: BankWord[]
  /** A hunt's sentences, in place of words. */
  lines?: HuntLine[]
  /** The café's orders, and the lines of its ticket. */
  orders?: CafeOrder[]
  menu?: MenuField[]
  /** Words to tell apart by ear. */
  sounds?: EarQuestion[]
}

/** A game's name for right answers in it, or something across the games. */
export type GameQuestKind = GameName | 'run' | 'games' | 'case' | 'room' | 'look'

export interface GameQuests {
  quests: { kind: GameQuestKind; target: number; progress: number; done: boolean; claimed: boolean; coins: number }[]
  chest: { ready: boolean; claimed: boolean; coins: number }
}

export interface GameBoardRow {
  rank: number
  userId: string
  name: string
  points: number
  /** How many of the games the points are from. */
  games: number
  isYou: boolean
}

/** The games' weekly board: the best play of the week in each game, added up. */
export interface GameBoard {
  week: string
  daysLeft: number
  rows: GameBoardRow[]
  /** The viewer, when below the rows shown. */
  you: GameBoardRow | null
  lastWeek: GameBoardRow[]
  /** What a score is worth at each level, in hundredths. */
  weights: Record<WordLevel, number>
}

export interface GameResult {
  /** What the play is worth on the week's board. */
  points: number
  score: number
  best: number
  /** A best beaten: not a first play's. */
  record: boolean
  coins: number
}

export interface DailyPrefs {
  perDay: number
  level: WordLevel
  /** False until the learner has chosen; the screen asks first. */
  chosen: boolean
}

/** "Từ mới hôm nay": the day's words, and others for the quiz's wrong answers. */
export interface DailyWords extends DailyPrefs {
  day: string
  finished: boolean
  words: BankWord[]
  extras: DailyExtra[]
  /** Words of the bank this learner has not been given yet. */
  left: number
  /** A question from the question bank about one of the day's words, if any. */
  bank?: PathBank[]
}

export interface DailyResult {
  word: string
  known: boolean
  right: boolean
}

/** Another word, for a wrong answer in a quiz. */
export interface DailyExtra {
  word: string
  meaningVi: string
}

/** The TOEIC word list's topics, in the order they are shown. */
export const TOEIC_TOPICS = [
  'office',
  'meetings',
  'hiring',
  'finance',
  'marketing',
  'shopping',
  'shipping',
  'manufacturing',
  'travel',
  'dining',
  'property',
  'technology',
  'photos',
  'general',
] as const
export type ToeicTopic = (typeof TOEIC_TOPICS)[number]

/** A TOEIC topic and how far the learner has come with it. */
export interface ToeicTopicCard {
  topic: ToeicTopic
  total: number
  /** Its words in the learner's notebook. */
  started: number
  known: number
  /** Of those, due for review now. */
  due: number
}

/** Where a learner is with a word: not in the notebook, learning, known. */
export type ToeicWordStatus = 'new' | 'learning' | 'known'

/** A TOEIC topic's words, and the next set to learn. */
export interface ToeicTopicWords extends ToeicTopicCard {
  words: (BankWord & { status: ToeicWordStatus })[]
  /** The next new words, at most a set. */
  next: BankWord[]
  extras: DailyExtra[]
  /** A set was finished today: its points have been counted. */
  finishedToday: boolean
}

/** A published article in the blog's list. */
export interface BlogCard {
  id: string
  lang: BlogLang
  slug: string
  title: string
  description: string
  topic: string
  publishedAt: string | null
  /** The drawn cover for what it is about: /ui/blog-<cover>.webp. */
  cover: string
}

export interface BlogList {
  posts: BlogCard[]
  more: boolean
}

/** One article to read: `html` is the server's own rendering of its Markdown,
 *  with no raw HTML from the writer in it, the same the public site shows. */
export interface BlogPost extends BlogCard {
  html: string
  faq: { q: string; a: string }[]
  /** The other language of the article, when it is published too. */
  other: { lang: BlogLang; slug: string } | null
  /** Its address on the public site. */
  url: string
}

export interface Continue {
  episode: Episode
  playlist: Playlist | null
  total: number
  practised: number
  next: Video
}

/** An episode new to the learner, with the series it is in. */
export interface NewEpisode extends Episode {
  playlistSlug: string
  playlistTitle: string
  followed: boolean
  publishedAt: string
  /** Published after the last day the learner came. */
  sinceLastVisit: boolean
  /** The episode a series' loose clips hang in: its title means nothing. */
  standalone: boolean
}

export interface NewEpisodes {
  episodes: NewEpisode[]
  /** How many episodes are new in each series, by its id. */
  series: Record<string, number>
}

export interface EpisodePage {
  episode: Episode
  /** Null for an episode an admin has moved out of every series; the screen
   *  drops the breadcrumb rather than inventing one. */
  playlist: Playlist | null
  clips: Video[]
}

export interface NewVocabWord {
  word: string
  ipa: string
  meaning: string
  videoId: string | null
}

export interface VocabPatch {
  status?: VocabStatus
  /** Records that the card came up in memory practice. */
  reviewed?: boolean
}

export interface WeeklyMedals {
  gold: number
  silver: number
  bronze: number
}

/** This week's board, by practice points, Monday to Sunday on Vietnam's clock. */
export interface WeeklyBoard {
  week: string
  endsAt: string
  /** Days until it ends, today counted: 1 on a Sunday. */
  daysLeft: number
  rows: { rank: number; userId: string; name: string; points: number; isYou: boolean; medals: WeeklyMedals }[]
  /** The learner, when they are on the board below the rows shown. */
  you: { rank: number; points: number } | null
  /** Last week's podium. */
  lastWeek: { place: number; name: string; points: number; isYou: boolean }[]
}

export interface LearnerMedals extends WeeklyMedals {
  recent: { week: string; place: number }[]
}

export interface Wallet {
  coins: number
  /** Coins earned today. */
  today: number
  recent: { kind: string; item: string; amount: number; at: string }[]
}

export type Tier = 'common' | 'rare' | 'epic' | 'legendary'
export type SkillKind = 'crit' | 'combo' | 'drain' | 'heal' | 'stun' | 'focus'

export interface FighterStats {
  atk: number
  def: number
  hp: number
  /** Seconds added to the time to answer. */
  time: number
  /** Extra rage for each right answer. */
  rage: number
}

/** What a fighter is drawn from: one of the Arena's characters. */
export interface CharacterLook {
  id: string
  female: boolean
  /** The stand-in's two colours, until the character's art arrives. */
  palette: [string, string]
  weapon: { name: { en: string; vi: string }; kind: string }
}

/** One of the characters a learner can play. */
export interface Character extends CharacterLook {
  name: { en: string; vi: string }
  tier: Tier
  /** In coins; 0 for the two a fighter can start as. */
  price: number
  skill: { kind: SkillKind; name: { en: string; vi: string } }
}

export interface Fighter {
  name: string
  /** The character played now. */
  character: string
  level: number
  xp: number
}

export interface ArenaState {
  coins: number
  /** What the learner earns a day lately, to say how far a character is. */
  coinsPerDay: number
  fighter: Fighter | null
  stats: FighterStats
  owned: string[]
  /** Every character, with what it adds to the fighter's stats. */
  roster: (Character & { owned: boolean; bonus: FighterStats })[]
}

/** One floor's fighter: one of the characters a learner can play. */
export interface Opponent {
  floor: number
  /** 1 for floors 1–15, 2 for the floors above the clouds. */
  chapter?: number
  id: string
  name: { en: string; vi: string }
  boss: boolean
  character: Character
  /** Drawn as the learner's own character. */
  mirror?: boolean
  atk: number
  def: number
  hp: number
  coins: number
  xp: number
  /** A shadow's level and rating; a sparring bot is one from the tower. */
  level?: number
  rating?: number
  bot?: boolean
}

export interface Rival {
  id: string
  name: string
  character: Character
  level: number
  rating: number
  bot: boolean
}

export interface ArenaBoard {
  week: string
  daysLeft: number
  rows: { rank: number; userId: string; name: string; character: string; points: number; wins: number; rating: number; isYou: boolean }[]
  you: { rank: number; points: number; wins: number; rating: number } | null
  lastWeek: { place: number; name: string; points: number; isYou: boolean }[]
  prizes: number[]
}

export interface Tower {
  floors: (Opponent & { locked: boolean; cleared: boolean })[]
  energy: number
  energyMax: number
  /** When the next unit of energy comes back; null when full. */
  nextEnergy: string | null
  /** Minutes until then, rounded up; 0 when full. */
  nextEnergyIn: number
  level: number
  xp: number
  xpNext: number
  activeDuel: number | null
  rating: number
  pvpWins: number
  pvpLosses: number
}

export type QuestionKind = 'meaning' | 'listen' | 'scramble' | 'ipa' | 'cloze' | 'grammar' | 'say'

export interface DuelQuestion {
  kind: QuestionKind
  prompt: string
  say?: string
  /** How a word to say aloud is pronounced. */
  ipa?: string
  hint?: string
  options: string[]
}

export interface Duel {
  /** Its questions are said aloud. */
  voice: boolean
  id: number
  floor: number
  opponent: Opponent
  state: 'active' | 'won' | 'lost' | 'fled'
  hp: number
  hpMax: number
  oppHp: number
  oppMax: number
  rage: number
  combo: number
  turn: number
  question: DuelQuestion | null
  /** This turn is the opponent's big attack: answer to block it. */
  block: boolean
  seconds: number
  deadline: string
  right: number
  wrong: number
  coins: number
  xp: number
  /** A boss's first-clear bonus, paid besides `coins`. */
  bonus: number
  levelUp: boolean
  firstClear: boolean
  words: string[]
  kind: 'tower' | 'pvp' | 'boss'
  /** A fight with the week's boss: the damage this fight did, and the
   *  health left in the pool every learner shares. */
  bossDamage?: number
  bossHp?: number
  bossHpMax?: number
  /** What a duel against a shadow did to the learner's rating. */
  ratingDelta: number
  /** The learner's skill this duel; hits a stun still shrugs off; questions
   *  after this one a focus skill still lengthens. */
  skill: SkillKind | ''
  shield: number
  focus: number
  /** The once-a-duel finishing move: ready to arm now, or spent. */
  ultimateReady: boolean
  ultimateUsed: boolean
}

/** The week's boss, which every learner fights together. */
export interface BossHitter {
  rank: number
  name: string
  damage: number
  isYou: boolean
}

export interface WorldBoss {
  week: string
  endsAt: string
  character: Character
  hpMax: number
  hp: number
  defeated: boolean
  myDamage: number
  fightsToday: number
  fightsLeft: number
  activeDuel: number | null
  board: BossHitter[]
  /** The learner's own row when they are outside the top ten. */
  you: BossHitter | null
  lastWeek: { character: Character; defeated: boolean; coins: number } | null
}

export type DuelMove = 'light' | 'heavy' | 'special' | 'ultimate' | 'block' | 'hit'

/** The Arena's day: three quests, a chest for all three, and the check-in. */
export type QuestKind = 'win_duels' | 'right_answers' | 'use_special' | 'fight_shadow' | 'clear_new_floor' | 'fast_answers'

export interface DailyQuest {
  kind: QuestKind
  target: number
  progress: number
  done: boolean
  claimed: boolean
  coins: number
  energy: number
}

export interface CheckinReward {
  day: number
  coins: number
  fillEnergy: boolean
}

export interface ArenaDaily {
  day: string
  quests: DailyQuest[]
  chest: { ready: boolean; claimed: boolean; coins: number }
  checkin: { streak: number; claimedToday: boolean; next: number; round: CheckinReward[] }
  /** Rewards waiting to be taken. */
  unclaimed: number
}

export interface DuelTurn {
  /** The words of a line said aloud, each heard or not. */
  said?: { word: string; heard: boolean }[]
  move: DuelMove
  dealt: number
  taken: number
  rage: number
  combo: number
  right: boolean
  late: boolean
  answer: string
  /** The word asked about; for a grammar question, the sentence filled in. */
  entry: { word: string; ipa: string; meaning: string }
  /** Why a grammar question's answer is right, in Vietnamese. */
  explain?: string
  /** What a skill did besides the hit. */
  skill?: SkillKind
  healed?: number
  shield: number
  /** A hit taken for nothing: the opponent was stunned. */
  shielded?: boolean
  focus?: number
  /** A right answer the opponent still hit back: it came late. */
  countered?: boolean
  /** The share of the time left when the answer came, 0–100. */
  speed: number
  /** An ultimate armed for a wrong answer: spent for nothing. */
  wasted?: boolean
}

/** A milestone reached: "takes.50" is the takes track's target of 50. */
export interface UnlockedAchievement {
  id: string
  track: string
  target: number
  /** Arena gold it paid: 0 for a learner who does not play. */
  gold: number
}

export interface AchievementTier {
  id: string
  target: number
  gold: number
  unlockedAt: string | null
}

/** One ladder of milestones and how far up it the learner is. */
export interface AchievementTrack {
  track: string
  count: number
  tiers: AchievementTier[]
}

export interface AchievementBoard {
  tracks: AchievementTrack[]
  unlocked: number
  total: number
}

export interface LeaderboardRow {
  userId: string
  name: string
  avg: number
  takes: number
  clips: number
  isYou: boolean
}

/** The server answers `{ url }` for audio, with null for a clip that has none. */
interface SignedURL {
  url: string | null
}

class ApiRepository implements Repository {
  async me() {
    const { user } = await api.get<{ user: Profile | null }>('/auth/me')
    return user
  }

  logout() {
    return api.send<void>('POST', '/auth/logout', {})
  }

  playlistPage(offset: number, limit: number) {
    return api.get<PlaylistList>(`/api/playlists?offset=${offset}&limit=${limit}`)
  }

  sections() {
    return api.get<SectionRow[]>('/api/library/sections')
  }

  section(slug: string, offset: number, limit: number) {
    return api.get<SectionPage>(
      `/api/library/sections/${encodeURIComponent(slug)}?offset=${offset}&limit=${limit}`,
    )
  }

  playlist(slug: string) {
    return api.get<PlaylistPage>(`/api/playlists/${encodeURIComponent(slug)}`)
  }

  episode(id: string) {
    return api.get<EpisodePage>(`/api/episodes/${id}`)
  }

  searchLibrary(query: string) {
    return api.get<SearchResults>(`/api/library/search?q=${encodeURIComponent(query)}`)
  }

  clipsByIds(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([])
    return api.get<Video[]>(`/api/clips?ids=${ids.join(',')}`)
  }

  async clip(id: string) {
    try {
      return await api.get<Video>(`/api/clips/${id}`)
    } catch (err) {
      // Gone is an answer, not a failure: a clip an admin deleted while
      // somebody had it open.
      if (err instanceof ApiError && err.status === 404) return null
      throw err
    }
  }

  featuredClips() {
    return api.get<Video[]>('/api/clips/featured')
  }

  todaysQuestion() {
    return api.get<TodaysQuestion>('/api/today/question')
  }

  answerTodaysQuestion(choice: number) {
    return api.send<TodaysQuestion>('POST', '/api/today/question', { choice })
  }

  today() {
    return api.get<Today>('/api/today')
  }

  async pushKey() {
    try {
      const { publicKey } = await api.get<{ publicKey: string }>('/api/push/key')
      return publicKey
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null
      throw err
    }
  }

  subscribePush(sub: PushSubscriptionBody) {
    return api.send<void>('POST', '/api/push/subscribe', sub)
  }

  unsubscribePush(endpoint: string) {
    return api.send<void>('DELETE', '/api/push/subscribe', { endpoint })
  }

  reminders() {
    return api.get<Reminders>('/api/reminders')
  }

  saveReminders(prefs: Omit<Reminders, 'subscribed' | 'promptDismissed'>) {
    return api.send<Reminders>('PUT', '/api/reminders', prefs)
  }

  async testReminder() {
    const { delivered } = await api.send<{ delivered: number }>('POST', '/api/push/test', {})
    return delivered
  }

  dismissReminderPrompt() {
    return api.send<void>('POST', '/api/reminders/prompt-dismissed', {})
  }

  path() {
    return api.get<LearningPath>('/api/path')
  }

  setPathStart(stage: string) {
    return api.send<LearningPath>('PUT', '/api/path/start', { stage })
  }

  placement() {
    return api.get<Placement>('/api/path/placement')
  }

  finishPlacement(scores: Record<string, number>) {
    return api.send<{ recommended: string }>('POST', '/api/path/placement', { scores })
  }

  pathLesson(id: string) {
    return api.get<PathLesson>(`/api/path/lessons/${encodeURIComponent(id)}`)
  }

  finishPathLesson(id: string, score: number, wrong: WrongAnswer[] = []) {
    return api.send<{ passed: boolean; stars: number; best: number; first: boolean; added: number }>(
      'POST',
      `/api/path/lessons/${encodeURIComponent(id)}/finish`,
      { score, wrong },
    )
  }

  pathExam(stage: string) {
    return api.get<PathExam>(`/api/path/exams/${encodeURIComponent(stage)}`)
  }

  finishPathExam(stage: string, score: number, wrong: WrongAnswer[] = []) {
    return api.send<{ passed: boolean; best: number; first: boolean; next: string }>(
      'POST',
      `/api/path/exams/${encodeURIComponent(stage)}/finish`,
      { score, wrong },
    )
  }

  dailyWords() {
    return api.get<DailyWords>('/api/daily-words')
  }

  saveDailyPrefs(perDay: number, level: WordLevel) {
    return api.send<DailyPrefs>('PUT', '/api/daily-words/prefs', { perDay, level })
  }

  finishDailyWords(results: DailyResult[], wrong: WrongAnswer[] = []) {
    return api.send<{ added: number; first: boolean }>('POST', '/api/daily-words/finish', { results, wrong })
  }

  finishDailyDictation(right: number, total: number, missed: string[] = []) {
    return api.send<{ first: boolean }>('POST', '/api/daily-words/dictation', { right, total, missed })
  }

  toeicTopics() {
    return api.get<{ topics: ToeicTopicCard[]; setSize: number }>('/api/toeic-words')
  }

  toeicTopic(topic: string) {
    return api.get<ToeicTopicWords>(`/api/toeic-words/${encodeURIComponent(topic)}`)
  }

  finishToeicWords(topic: string, results: DailyResult[]) {
    return api.send<{ added: number; first: boolean }>(
      'POST',
      `/api/toeic-words/${encodeURIComponent(topic)}/finish`,
      { results },
    )
  }

  mistakeReview() {
    return api.get<MistakeReview>('/api/mistakes/review')
  }

  finishMistakeReview(results: { id: number; right: boolean }[]) {
    return api.send<MistakeReviewDone>('POST', '/api/mistakes/review', { results })
  }

  bankTests() {
    return api.get<{ tests: BankTestCard[]; pass: number }>('/api/bank/tests')
  }

  bankTest(id: string) {
    return api.get<BankTest>(`/api/bank/tests/${encodeURIComponent(id)}`)
  }

  finishBankTest(id: string, sheet: BankSheet) {
    return api.send<BankResult>('POST', `/api/bank/tests/${encodeURIComponent(id)}/finish`, sheet)
  }

  bankAttempt(id: number) {
    return api.get<BankResult>(`/api/bank/attempts/${id}`)
  }

  mistakes(page: number) {
    return api.get<{ items: Mistake[]; more: boolean }>(`/api/mistakes?page=${page}`)
  }

  async dismissMistake(id: number) {
    await api.send<void>('DELETE', `/api/mistakes/${id}`, {})
  }

  blogPosts(lang: BlogLang, page: number) {
    return api.get<BlogList>(`/api/blog?lang=${lang}&page=${page}`)
  }

  blogPost(lang: BlogLang, slug: string) {
    return api.get<BlogPost>(`/api/blog/${lang}/${encodeURIComponent(slug)}`)
  }

  async continueWatching() {
    const { continue: cont } = await api.get<{ continue: Continue | null }>('/api/continue')
    return cont
  }

  newEpisodes() {
    return api.get<NewEpisodes>('/api/new')
  }

  openedFeature(feature: string) {
    return api.send<void>('POST', '/api/opened', { feature })
  }

  markSeen(episodeId: string) {
    return api.send<void>('POST', `/api/episodes/${episodeId}/seen`, {})
  }

  follow(slug: string) {
    return api.send<void>('PUT', `/api/playlists/${encodeURIComponent(slug)}/follow`, {})
  }

  unfollow(slug: string) {
    return api.send<void>('DELETE', `/api/playlists/${encodeURIComponent(slug)}/follow`, {})
  }

  setGoal(points: DailyGoal) {
    return api.send<Today>('PUT', '/api/goal', { dailyPoints: points })
  }

  exportAccount() {
    return api.file('/api/account/export')
  }

  changePassword(current: string, next: string) {
    return api.send<void>('POST', '/api/account/password', { current, next })
  }

  deleteAccount(email: string) {
    return api.send<void>('DELETE', '/api/account', { email })
  }

  banners(placement: 'dashboard' | 'library', locale: string) {
    const params = new URLSearchParams({ placement, locale })
    return api.get<Banner[]>(`/api/banners?${params.toString()}`)
  }

  async nextUp() {
    const { clip } = await api.get<{ clip: Video | null }>('/api/clips/next-up')
    return clip
  }

  librarySummary() {
    return api.get<LibrarySummary>('/api/library/summary')
  }

  async clipAudioURL(clipId: string) {
    const { url } = await api.get<SignedURL>(`/api/clips/${clipId}/audio`)
    return url
  }

  async clipVideoURL(clipId: string) {
    const { url } = await api.get<SignedURL>(`/api/clips/${clipId}/video`)
    return url
  }

  listTakes() {
    return api.get<Take[]>('/api/takes')
  }

  createTake(clipId: string, audio: Blob) {
    return api.upload<Take>('POST', `/api/takes?clipId=${encodeURIComponent(clipId)}`, audio)
  }

  getTake(takeId: string) {
    return api.get<Take>(`/api/takes/${takeId}`)
  }

  deleteTake(takeId: string) {
    return api.del(`/api/takes/${takeId}`)
  }

  async takeAudioURL(takeId: string) {
    const { url } = await api.get<SignedURL>(`/api/takes/${takeId}/audio`)
    return url
  }


  requestDub(takeId: string) {
    return api.send<Dub>('POST', `/api/takes/${takeId}/dub`, {})
  }

  dub(takeId: string) {
    return api.get<Dub>(`/api/takes/${takeId}/dub`)
  }

  lookUpWord(word: string, context: string) {
    return api.send<Gloss>('POST', `/api/words/${encodeURIComponent(word)}`, { context })
  }

  wordGloss(word: string) {
    return api.get<Gloss>(`/api/words/${encodeURIComponent(word)}`)
  }

  listVocab() {
    return api.get<VocabWord[]>('/api/vocab')
  }

  createVocabWord(word: NewVocabWord) {
    return api.send<VocabWord>('POST', '/api/vocab', word)
  }

  updateVocabWord(id: string, patch: VocabPatch) {
    return api.send<VocabWord>('PATCH', `/api/vocab/${id}`, patch)
  }

  deleteVocabWord(id: string) {
    return api.del(`/api/vocab/${id}`)
  }

  updateProfile(name: string) {
    return api.send<Profile>('PATCH', '/api/profile', { name })
  }

  setNativeLanguage(language: string) {
    return api.send<Profile>('PATCH', '/api/profile', { nativeLanguage: language })
  }

  uploadAvatar(avatar: Blob) {
    return api.upload<Profile>('PUT', '/api/profile/avatar', avatar)
  }

  leaderboard() {
    return api.get<LeaderboardRow[]>('/api/leaderboard')
  }

  weeklyLeaderboard() {
    return api.get<WeeklyBoard>('/api/leaderboard/week')
  }

  medals() {
    return api.get<LearnerMedals>('/api/medals')
  }

  achievements() {
    return api.get<AchievementBoard>('/api/achievements')
  }

  newAchievements() {
    return api.get<UnlockedAchievement[]>('/api/achievements/new')
  }

  markAchievementsSeen(ids: string[]) {
    return api.send<void>('POST', '/api/achievements/seen', { ids })
  }

  wallet() {
    return api.get<Wallet>('/api/wallet')
  }

  arena() {
    return api.get<ArenaState>('/api/arena')
  }

  createFighter(name: string, character: string) {
    return api.send<ArenaState>('POST', '/api/arena/fighter', { name, character })
  }

  renameFighter(name: string) {
    return api.send<ArenaState>('PUT', '/api/arena/fighter', { name })
  }

  buyCharacter(id: string) {
    return api.send<ArenaState>('POST', '/api/arena/characters/buy', { character: id })
  }

  selectCharacter(id: string) {
    return api.send<ArenaState>('POST', '/api/arena/characters/select', { character: id })
  }

  tower() {
    return api.get<Tower>('/api/arena/tower')
  }

  async duel() {
    const { duel } = await api.get<{ duel: Duel | null }>('/api/arena/duel')
    return duel
  }

  async quietDuel() {
    const { duel } = await api.send<{ duel: Duel }>('POST', '/api/arena/duel/quiet', {})
    return duel
  }

  async startDuel(floor: number, voice: boolean) {
    const { duel } = await api.send<{ duel: Duel }>('POST', '/api/arena/duel/start', { floor, voice })
    return duel
  }

  answerDuel(duel: Duel, answer: string) {
    return api.send<{ turn: DuelTurn; duel: Duel }>('POST', '/api/arena/duel/answer', {
      id: duel.id,
      turn: duel.turn,
      answer,
    })
  }

  fleeDuel() {
    return api.send<void>('POST', '/api/arena/duel/flee', {})
  }

  rivals() {
    return api.get<Rival[]>('/api/arena/rivals')
  }

  arenaDaily() {
    return api.get<ArenaDaily>('/api/arena/daily')
  }

  worldBoss() {
    return api.get<WorldBoss>('/api/arena/boss')
  }

  async startBossDuel() {
    const { duel } = await api.send<{ duel: Duel }>('POST', '/api/arena/boss/start', {})
    return duel
  }

  claimQuest(quest: string) {
    return api.send<ArenaDaily>('POST', '/api/arena/quests/claim', { quest })
  }

  checkin() {
    return api.send<{ reward: CheckinReward; daily: ArenaDaily }>('POST', '/api/arena/checkin', {})
  }

  async startPvP(rival: string) {
    const { duel } = await api.send<{ duel: Duel }>('POST', '/api/arena/pvp/start', { rival })
    return duel
  }

  arenaBoard() {
    return api.get<ArenaBoard>('/api/arena/board')
  }

  dictation(clipId: string) {
    return api.get<Passage>(`/api/dictation/${clipId}`)
  }

  saveDictation(dictation: NewDictation) {
    return api.send<Dictation>('POST', '/api/dictations', dictation)
  }

  dictations() {
    return api.get<DictationList>('/api/dictations')
  }

  reviewDictation(id: string) {
    return api.send<void>('POST', `/api/dictations/${id}/review`, {})
  }

  dialogues() {
    return api.get<DialogueSummary[]>('/api/dialogues')
  }

  dialogue(ref: string) {
    return api.get<LearnerDialogue>(`/api/dialogues/${encodeURIComponent(ref)}`)
  }

  readLine(dialogueId: string, line: number, heard: number, total: number) {
    return api.send<LinePasses>('POST', `/api/dialogues/${dialogueId}/pass`, { line, heard, total })
  }

  phrasebook() {
    return api.get<PhrasebookEntry[]>('/api/phrasebook')
  }

  addPhrase(phrase: PhraseInput) {
    return api.send<PhrasebookEntry>('POST', '/api/phrasebook', phrase)
  }

  updatePhrase(id: string, phrase: PhraseInput) {
    return api.send<PhrasebookEntry>('PATCH', `/api/phrasebook/${id}`, phrase)
  }

  deletePhrase(id: string) {
    return api.del(`/api/phrasebook/${id}`)
  }

  roleplays() {
    return api.get<Roleplay[]>('/api/roleplays')
  }

  roleplay(id: string) {
    return api.get<RoleplaySession>(`/api/roleplays/${id}`)
  }

  startRoleplay(start: RoleplayStart) {
    return api.send<RoleplaySession>('POST', '/api/roleplays', start)
  }

  roleplayTurn(id: string, text: string) {
    return api.send<RoleplayReply>('POST', `/api/roleplays/${id}/turns`, { text })
  }

  endRoleplay(id: string) {
    return api.send<RoleplayFeedback>('POST', `/api/roleplays/${id}/end`, {})
  }

  deleteRoleplay(id: string) {
    return api.del(`/api/roleplays/${id}`)
  }

  writing() {
    return api.get<{ tasks: WritingTask[]; writings: WritingSummary[] }>('/api/writing')
  }

  markWriting(submission: WritingSubmission) {
    return api.send<Writing>('POST', '/api/writing', submission)
  }

  writingById(id: string) {
    return api.get<Writing>(`/api/writing/${id}`)
  }

  deleteWriting(id: string) {
    return api.del(`/api/writing/${id}`)
  }

  speaking() {
    return api.get<{ tasks: SpeakingTask[]; speakings: SpeakingSummary[] }>('/api/speaking')
  }

  createSpeaking(task: string, audio: Blob) {
    return api.upload<Speaking>('POST', `/api/speaking?task=${encodeURIComponent(task)}`, audio)
  }

  speakingById(id: string) {
    return api.get<Speaking>(`/api/speaking/${id}`)
  }

  markSpeaking(id: string, locale: string) {
    return api.send<Speaking>('POST', `/api/speaking/${id}/mark`, { locale })
  }

  async speakingAudio(id: string) {
    const { url } = await api.get<SignedURL>(`/api/speaking/${id}/audio`)
    return url
  }

  deleteSpeaking(id: string) {
    return api.del(`/api/speaking/${id}`)
  }

  cases() {
    return api.get<CaseList>('/api/cases')
  }

  case(id: string) {
    return api.get<Case>(`/api/cases/${encodeURIComponent(id)}`)
  }

  accuse(id: string, accusation: CaseAccusation & { misses: number }) {
    return api.send<CaseVerdict>('POST', `/api/cases/${encodeURIComponent(id)}/accuse`, accusation)
  }

  lookUnits() {
    return api.get<LookList>('/api/look')
  }

  lookUnit(id: string) {
    return api.get<LookUnit>(`/api/look/${encodeURIComponent(id)}`)
  }

  finishLook(id: string, slips: number, missed: string[]) {
    return api.send<LookDone>('POST', `/api/look/${encodeURIComponent(id)}/finish`, { slips, missed })
  }

  rooms() {
    return api.get<RoomList>('/api/escape')
  }

  room(id: string) {
    return api.get<EscapeRoom>(`/api/escape/${encodeURIComponent(id)}`)
  }

  openLock(id: string, lock: string, answer: string) {
    return api.send<RoomMove>('POST', `/api/escape/${encodeURIComponent(id)}/open`, { lock, answer })
  }

  hintLock(id: string, lock: string, have: number) {
    return api.send<EscapeRoom>('POST', `/api/escape/${encodeURIComponent(id)}/hint`, { lock, have })
  }

  games() {
    return api.get<GamesState>('/api/games')
  }

  gameQuests() {
    return api.get<GameQuests>('/api/games/quests')
  }

  claimGameQuest(quest: string) {
    return api.send<GameQuests>('POST', '/api/games/quests/claim', { quest })
  }

  gameRound(game: string, level: string) {
    return api.get<GameRound>(`/api/games/${encodeURIComponent(game)}/round?level=${encodeURIComponent(level)}`)
  }

  gameBoard() {
    return api.get<GameBoard>('/api/games/board')
  }

  finishGame(game: GameName, play: { round: string; answers: { word: string; right: boolean }[] }) {
    return api.send<GameResult>('POST', `/api/games/${game}`, play)
  }

  toeicParts() {
    return api.get<{ parts: ToeicPartCard[] }>('/api/toeic/practice')
  }

  toeicPart(part: string) {
    return api.get<BankPart>(`/api/toeic/practice/${encodeURIComponent(part)}`)
  }

  practiseToeic(item: string, answers: Record<string, number>) {
    return api.send<ToeicPracticed>('POST', '/api/toeic/practice', { item, answers })
  }

  toeicProgress() {
    return api.get<ToeicProgress>('/api/toeic/progress')
  }

  toeicPlan() {
    return api.get<ToeicPlan>('/api/toeic/plan')
  }

  setToeicGoal(goal: ToeicGoal) {
    return api.send<ToeicProgress>('PUT', '/api/toeic/goal', goal)
  }

  mocks() {
    return api.get<{ papers: MockPaper[]; mocks: MockSummary[] }>('/api/mocks')
  }

  createMock(paper: string, texts?: Record<number, string>) {
    return api.send<Mock>('POST', '/api/mocks', { paper, texts })
  }

  mockById(id: string) {
    return api.get<Mock>(`/api/mocks/${id}`)
  }

  async answerMock(id: string, number: number, audio: Blob) {
    await api.upload<void>('POST', `/api/mocks/${id}/answers?number=${number}`, audio)
  }

  markMock(id: string, locale: string) {
    return api.send<Mock>('POST', `/api/mocks/${id}/mark`, { locale })
  }

  deleteMock(id: string) {
    return api.del(`/api/mocks/${id}`)
  }
}

export const repository: Repository = new ApiRepository()
