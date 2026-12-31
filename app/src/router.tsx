import { Navigate, createBrowserRouter, useLocation, useParams } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { RequireAuth } from './components/RequireAuth'
import { AchievementsScreen } from './screens/AchievementsScreen'
import { AnalysisScreen } from './screens/AnalysisScreen'
import { BlogPostScreen } from './screens/BlogPostScreen'
import { BlogScreen } from './screens/BlogScreen'
import { ArenaScreen } from './screens/ArenaScreen'
import { DailyDictationScreen } from './screens/DailyDictationScreen'
import { DailyWordsScreen } from './screens/DailyWordsScreen'
import { DashboardScreen } from './screens/DashboardScreen'
import { DuelScreen } from './screens/DuelScreen'
import { DialogueScreen } from './screens/DialogueScreen'
import { DialoguesScreen } from './screens/DialoguesScreen'
import { DictationEpisodeScreen } from './screens/DictationEpisodeScreen'
import { DictationHomeScreen } from './screens/DictationHomeScreen'
import { DictationScreen } from './screens/DictationScreen'
import { DubScreen } from './screens/DubScreen'
import { EpisodeScreen } from './screens/EpisodeScreen'
import { ExamScreen } from './screens/ExamScreen'
import { FlashcardsScreen } from './screens/FlashcardsScreen'
import { GuideScreen } from './screens/GuideScreen'
import { HomeScreen } from './screens/HomeScreen'
import { LessonScreen } from './screens/LessonScreen'
import { PlacementScreen } from './screens/PlacementScreen'
import { ReviewScreen } from './screens/ReviewScreen'
import { LibraryScreen } from './screens/LibraryScreen'
import { LegalScreen } from './screens/LegalScreen'
import { LoginScreen } from './screens/LoginScreen'
import { PathScreen } from './screens/PathScreen'
import { PhrasebookScreen } from './screens/PhrasebookScreen'
import { PracticeScreen } from './screens/PracticeScreen'
import { ProfileScreen } from './screens/ProfileScreen'
import { ProgressScreen } from './screens/ProgressScreen'
import { RoleplayScreen } from './screens/RoleplayScreen'
import { RoleplaysScreen } from './screens/RoleplaysScreen'
import { CaseScreen } from './screens/CaseScreen'
import { EscapeScreen } from './screens/EscapeScreen'
import { CasesScreen } from './screens/CasesScreen'
import { EscapesScreen } from './screens/EscapesScreen'
import { LookScreen } from './screens/LookScreen'
import { LooksScreen } from './screens/LooksScreen'
import { GameScreen } from './screens/GameScreen'
import { GamesScreen } from './screens/GamesScreen'
import { ToeicPartScreen } from './screens/ToeicPartScreen'
import { ToeicPartsScreen } from './screens/ToeicPartsScreen'
import { ToeicPlanScreen } from './screens/ToeicPlanScreen'
import { ToeicProgressScreen } from './screens/ToeicProgressScreen'
import { ToeicScreen } from './screens/ToeicScreen'
import { MocksScreen } from './screens/MocksScreen'
import { MockPaperScreen } from './screens/MockPaperScreen'
import { MockScreen } from './screens/MockScreen'
import { WritingScreen } from './screens/WritingScreen'
import { WritingTaskScreen } from './screens/WritingTaskScreen'
import { WritingResultScreen } from './screens/WritingResultScreen'
import { SpeakingScreen } from './screens/SpeakingScreen'
import { SpeakingTaskScreen } from './screens/SpeakingTaskScreen'
import { SpeakingResultScreen } from './screens/SpeakingResultScreen'
import { SeriesScreen } from './screens/SeriesScreen'
import { ShelfScreen } from './screens/ShelfScreen'
import { TrainScreen } from './screens/TrainScreen'
import { VocabularyScreen } from './screens/VocabularyScreen'
import { TestsScreen } from './screens/TestsScreen'
import { ToeicTopicScreen } from './screens/ToeicTopicScreen'
import { ToeicWordsScreen } from './screens/ToeicWordsScreen'
import { TestAttemptScreen, TestScreen } from './screens/TestScreen'

export const router = createBrowserRouter([
  { path: '/login', element: <LoginScreen /> },
  // Public, outside RequireAuth: Google's consent screen links to both.
  { path: '/privacy', element: <LegalScreen kind="privacy" /> },
  { path: '/terms', element: <LegalScreen kind="terms" /> },
  // The home page is public — Google's OAuth verification requires one that
  // explains the app without a login. A signed-in visitor is sent on to the
  // dashboard from inside it.
  { path: '/', element: <HomeScreen /> },
  {
    // Pathless: everything below needs an account, and shares the shell.
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { path: 'dashboard', element: <DashboardScreen /> },
      { path: 'path', element: <PathScreen /> },
      { path: 'path/placement', element: <PlacementScreen /> },
      { path: 'review', element: <ReviewScreen /> },
      { path: 'tests', element: <TestsScreen /> },
      { path: 'tests/attempts/:id', element: <TestAttemptScreen /> },
      { path: 'tests/:id', element: <TestScreen /> },
      { path: 'path/lesson/:id', element: <LessonScreen /> },
      { path: 'path/exam/:stage', element: <ExamScreen /> },
      { path: 'library', element: <LibraryScreen /> },
      // The library is a tree: a series, an episode, a clip. Before the
      // :videoId route in the file for readability; each wins on its own
      // anyway, having a static segment where that one has a parameter.
      { path: 'library/s/:slug', element: <SeriesScreen /> },
      { path: 'library/shelf/:slug', element: <ShelfScreen /> },
      { path: 'library/e/:episodeId', element: <EpisodeScreen /> },
      // Where a dictation first lived, before it had a tab of its own.
      { path: 'library/e/:episodeId/dictation/:clipId', element: <ToDictation /> },
      { path: 'library/:videoId', element: <AnalysisScreen /> },
      { path: 'library/:videoId/practice', element: <PracticeScreen /> },
      { path: 'library/:videoId/dub', element: <DubScreen /> },
      { path: 'dictation', element: <DictationHomeScreen /> },
      { path: 'dictation/e/:episodeId', element: <DictationEpisodeScreen /> },
      { path: 'dictation/e/:episodeId/:clipId', element: <DictationScreen /> },
      { path: 'train', element: <TrainScreen /> },
      { path: 'dialogues', element: <DialoguesScreen /> },
      // Under dialogues, so the menu stays lit on the plank it is reached from.
      { path: 'dialogues/phrasebook', element: <PhrasebookScreen /> },
      { path: 'dialogues/roleplay', element: <RoleplaysScreen /> },
      { path: 'dialogues/roleplay/:id', element: <RoleplayScreen /> },
      { path: 'dialogues/:ref', element: <DialogueScreen /> },
      { path: 'toeic', element: <ToeicScreen /> },
      { path: 'games', element: <GamesScreen /> },
      { path: 'games/detective', element: <CasesScreen /> },
      { path: 'games/detective/:id', element: <CaseScreen /> },
      { path: 'games/look', element: <LooksScreen /> },
      { path: 'games/look/:id', element: <LookScreen /> },
      { path: 'games/escape', element: <EscapesScreen /> },
      { path: 'games/escape/:id', element: <EscapeScreen /> },
      { path: 'games/:game', element: <GameScreen /> },
      { path: 'toeic/practice', element: <ToeicPartsScreen /> },
      { path: 'toeic/practice/:part', element: <ToeicPartScreen /> },
      { path: 'toeic/plan', element: <ToeicPlanScreen /> },
      { path: 'toeic/progress', element: <ToeicProgressScreen /> },
      { path: 'mocks', element: <MocksScreen /> },
      { path: 'mocks/new/:paper', element: <MockPaperScreen /> },
      { path: 'mocks/:id', element: <MockScreen /> },
      { path: 'writing', element: <WritingScreen /> },
      { path: 'writing/new/:task', element: <WritingTaskScreen /> },
      { path: 'writing/:id', element: <WritingResultScreen /> },
      { path: 'speaking', element: <SpeakingScreen /> },
      { path: 'speaking/new/:task', element: <SpeakingTaskScreen /> },
      { path: 'speaking/:id', element: <SpeakingResultScreen /> },
      { path: 'arena', element: <ArenaScreen /> },
      { path: 'arena/duel', element: <DuelScreen /> },
      { path: 'vocabulary', element: <VocabularyScreen /> },
      { path: 'vocabulary/practice', element: <FlashcardsScreen /> },
      { path: 'vocabulary/today', element: <DailyWordsScreen /> },
      { path: 'vocabulary/today/dictation', element: <DailyDictationScreen /> },
      { path: 'vocabulary/toeic', element: <ToeicWordsScreen /> },
      { path: 'vocabulary/toeic/:topic', element: <ToeicTopicScreen /> },
      { path: 'progress', element: <ProgressScreen /> },
      { path: 'guide', element: <GuideScreen /> },
      { path: 'blog', element: <BlogScreen /> },
      { path: 'blog/:lang/:slug', element: <BlogPostScreen /> },
      { path: 'profile', element: <ProfileScreen /> },
      { path: 'achievements', element: <AchievementsScreen /> },
      { path: '*', element: <Navigate to="/library" replace /> },
    ],
  },
])

function ToDictation() {
  const { episodeId, clipId } = useParams()
  const { search } = useLocation()
  return <Navigate to={`/dictation/e/${episodeId ?? ''}/${clipId ?? ''}${search}`} replace />
}
