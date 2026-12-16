import { useCallback, useEffect, useRef, useState } from 'react'
import { useClip } from '../lib/useClip'
import { CaptionLine } from '../components/CaptionLine'
import { heardCount, heardIn } from '../lib/words'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useT } from '../i18n'
import { ClipPlayer } from '../components/ClipPlayer'
import { DubExport } from '../components/DubExport'
import { DubInline } from '../components/DubInline'
import { SegmentedControl } from '../components/SegmentedControl'
import { ScoringPopup, type ScoringStage } from '../components/ScoringPopup'
import { Celebrate } from '../components/Celebrate'
import type { Mood } from '../components/Mascot'
import { ClipFace } from '../components/ClipFace'
import { Icon } from '../components/Icon'
import { ScoreBadge } from '../components/ScoreBadge'
import { LoadFailure, Loading } from '../components/LoadState'
import { NoSuchClip } from '../components/NoSuchClip'
import { MAX_CLIP_SECONDS, type Take } from '../data/types'
import { colorFor, pointsToNextTier as nextTierIn, scoreLabelKey } from '../lib/score'
import {
  GUIDE_VIEW,
  PLAYHEAD_RED,
  SOURCE_PURPLE,
  SOURCE_PURPLE_FILL,
  YOU_CYAN,
  YOU_CYAN_FILL,
  envelopePath,
  guideX,
} from '../lib/practiceGuide'
import { urlOf, useClipAudio, useClipVideo, useTakeAudio } from '../lib/useAudioUrl'
import { useClipPitch } from '../lib/useClipPitch'
import { useDub } from '../lib/useDub'
import { SOURCE_LABEL, useGloss } from '../lib/useGloss'
import { useRecorder } from '../lib/useRecorder'
import { usePlayhead } from '../lib/usePlayhead'
import { normalizeWord } from '../lib/text'
import { useApp } from '../store/context'
import { useRemote } from '../lib/remote'
import { nextClipAfter } from '../lib/clips'
import { nextDailyClip } from '../lib/dailyQuiz'
import { repository } from '../repository'
import { explain, takeProblem } from '../lib/errors'
import { meaningShown, setMeaningShown } from '../lib/meaning'

const POPUP_LABEL = {
  added: 'practice.added',
  removed: 'practice.removed',
} as const

/** The word tapped and what tapping it did. What it *means* is not in here:
 *  that is looked up separately and arrives when it arrives. */
interface Popup {
  word: string
  /** The line it was tapped in, kept so the lookup can pick the sense that
   *  sentence uses. Held here rather than read live, so moving to the next line
   *  does not re-ask for the word still on screen. */
  context: string
  statusLabel: string
}

/** Practice, started afresh for each clip: going on to the next clip changes
 *  only the address, and without the key the last clip's take, levels and
 *  line would stay on screen over the new one. */
export function PracticeScreen() {
  const { videoId } = useParams()
  return <Practice key={videoId} />
}

function Practice() {
  const { videoId } = useParams()
  const navigate = useNavigate()
  const t = useT()
  const { data, state, addTake, toggleVocabWord, ensureClips } = useApp()

  const [lineIndex, setLineIndex] = useState(0)
  // An upright (9:16) clip gets an upright frame; Practice is remounted per
  // clip, so this starts again for each.
  const [portrait, setPortrait] = useState(false)
  const [showMeaning, setShowMeaning] = useState(meaningShown)
  const [take, setTake] = useState<Take | null>(null)
  const [popup, setPopup] = useState<Popup | null>(null)
  const [analysing, setAnalysing] = useState(false)
  // Which step of scoring the take just recorded is at, for the popup that
  // says so; null when nothing is being scored. Hiding the popup puts the
  // small line under the wave back instead, so there is always one sign.
  const [scoringStage, setScoringStage] = useState<ScoringStage | null>(null)
  const [scoringHidden, setScoringHidden] = useState(false)
  // A take that has just landed in gold, for the hero to cheer. Only ever set
  // from a recording made on this screen, so reopening an old take never
  // throws confetti at anybody.
  const [cheer, setCheer] = useState<{ message: string; mood: Mood } | null>(null)
  const endCheer = useCallback(() => setCheer(null), [])
  const sourcePlayer = useRef<HTMLMediaElement | null>(null)
  // Also held as state, for the playhead to follow the element it is given.
  const [sourceElement, setSourceElement] = useState<HTMLMediaElement | null>(null)
  // Stable, so the element is not detached and reattached every render.
  const attachSource = useCallback((element: HTMLMediaElement | null) => {
    sourcePlayer.current = element
    setSourceElement(element)
  }, [])
  // The take with the clip's picture, played in the clip's own frame once there
  // is one: the learner hears themselves against the line straight away
  // instead of leaving for Dub Review. Its audio is held here too, so the
  // playhead on the wave follows whichever of the two is playing.
  const [view, setView] = useState<'original' | 'dub'>('original')
  const [dubElement, setDubElement] = useState<HTMLMediaElement | null>(null)
  // Where the clip is while it plays, so the strip under it shows which part
  // of the purple wave is being heard.
  const clipTime = usePlayhead(view === 'dub' ? dubElement : sourceElement)
  // Bumped whenever the screen stops caring about the take being scored — a new
  // recording, a reset, the next line. Scoring is a poll that runs for seconds,
  // so without this the take that finishes last wins rather than the take the
  // learner is actually looking at: pressing Record mid-scoring used to put the
  // abandoned take's score on screen underneath the new recording's waveform.
  const attempt = useRef(0)

  const { clip: video, loading: clipLoading } = useClip(videoId)
  // The episode this clip is in, for the clip that comes after it.
  const episode = useRemote(video?.episodeId ?? '', (id) => (id ? repository.episode(id) : Promise.resolve(null)))
  const nextClip =
    video && episode.state === 'ready' && episode.value ? nextClipAfter(episode.value.clips, video.id) : null
  // Shadowing the day's example sentences ("?daily=1"): next goes to the next
  // sentence of the day, and after the last back to the day's words.
  const [params] = useSearchParams()
  const daily = params.get('daily') === '1'
  const dailyDay = useRemote(daily ? 'daily' : '', (key) => (key ? repository.dailyWords() : Promise.resolve(null)))
  const dailyReady = daily && dailyDay.state === 'ready' && !!dailyDay.value
  const nextDaily = dailyReady && video ? nextDailyClip(dailyDay.value?.words ?? [], video.id) : null
  // Asked for now, so the next clip opens without a wait.
  useEffect(() => {
    if (nextClip) void ensureClips([nextClip.id])
    if (nextDaily) void ensureClips([nextDaily])
  }, [nextClip, nextDaily, ensureClips])
  // Match the clip's own length so a one-second line does not wait out a song.
  // Floor at half a second so a zero/missing duration still stops itself.
  const recordLimit = Math.min(
    Math.max(video?.durationSeconds || MAX_CLIP_SECONDS, 0.5),
    MAX_CLIP_SECONDS,
  )

  const recorder = useRecorder({
    maxSeconds: recordLimit,
    onComplete: async (recording) => {
      // A null recording means the microphone gave us nothing; there is no take
      // to store, and sending an empty body would only queue a job that fails.
      if (!video || !recording) return
      const mine = attempt.current
      setAnalysing(true)
      setScoringStage('upload')
      setScoringHidden(false)
      try {
        const scored = await addTake(video.id, recording, () => {
          if (attempt.current === mine) setScoringStage('measure')
        })
        // Stored either way — it is the learner's recording and it is theirs to
        // keep — but only shown while it is still the one on screen.
        if (attempt.current === mine) {
          setTake(scored)
          // Straight to the dub, so the take can be heard against the picture
          // the moment it is in.
          if (scored.hasAudio) setView('dub')
          if (scored.score !== null && scored.score >= 75) {
            setCheer(
              scored.score >= 90
                ? { message: t('practice.cheerTop'), mood: 'jump' }
                : { message: t('practice.cheerGold'), mood: 'cheer' },
            )
          }
        }
      } finally {
        if (attempt.current === mine) {
          setAnalysing(false)
          setScoringStage(null)
        }
      }
    },
  })

  const sourceAudio = useClipAudio(video?.id ?? null, Boolean(video?.audioPending))
  const sourceUrl = urlOf(sourceAudio)
  const sourceVideoUrl = urlOf(useClipVideo(video?.id ?? null, Boolean(video?.videoPending)))
  const clipPitch = useClipPitch(sourceUrl)
  const dubState = useDub(take?.hasAudio ? take.id : null)
  const takeUrl = urlOf(useTakeAudio(take?.hasAudio ? take.id : null))
  const showingDub = view === 'dub' && !!take?.hasAudio
  /** Either form of the clip counts as having something to play. */
  const playable = sourceVideoUrl ?? sourceUrl
  const line = video?.captions[Math.min(lineIndex, (video?.captions.length ?? 1) - 1)]

  // Before the early returns, because it is a hook. No popup means no word and
  // no lookup.
  const { gloss, refused: glossRefused } = useGloss(popup?.word ?? null, popup?.context ?? '')

  // Which words of this line the transcriber heard in the take just recorded.
  // Undefined until there is a scored take, and for a deployment with no model.
  const checked = take?.analysis?.words
  const heard = heardIn(checked, video?.captions ?? [], lineIndex)

  // The clip list arrives from the server, so "not found yet" and "not found"
  // are different answers. Redirecting on the first would throw anyone opening
  // a link to a clip straight back to the library.
  // The clip arrives on its own now rather than with everything else, so
  // waiting for it is a state of this screen and not of the whole app.
  if (state === 'loading' || clipLoading) return <Loading />
  if (state === 'error') return <LoadFailure />
  if (!video || !line) return <NoSuchClip />

  const recording = recorder.status === 'recording' || recorder.status === 'requesting'
  const guideReady = clipPitch.status === 'ready'
  const guideDuration =
    (guideReady ? video.durationSeconds || clipPitch.duration : recordLimit) || recordLimit
  const sourceWave = guideReady ? envelopePath(clipPitch.envelope, guideDuration) : ''
  // Live levels span 0..elapsed — not the full clip — or the cyan blob stretches
  // across empty time and looks like a second purple wave. Kept once the take
  // stops, on the same axis as the clip's, so the two can be compared: it used
  // to vanish the moment recording ended, leaving nothing to compare against.
  // A new take, a reset and the next line all clear the levels.
  const youWave =
    recorder.levels.length > 1 && recorder.elapsed > 0.05
      ? envelopePath(recorder.levels, guideDuration, recorder.elapsed)
      : ''
  // The line runs with the take while recording, and with the clip while it
  // plays, so either can be followed along the purple wave.
  const headX =
    recording && recorder.status === 'recording'
      ? guideX(recorder.elapsed, guideDuration)
      : clipTime !== null
        ? guideX(clipTime, guideDuration)
        : null

  const tapWord = async (raw: string) => {
    const result = await toggleVocabWord(raw, video.id)
    setPopup({ word: result.word, context: line.text, statusLabel: t(POPUP_LABEL[result.status]) })
  }

  const toggleRecord = async () => {
    if (recording) {
      await recorder.stop()
      return
    }
    attempt.current += 1
    setTake(null)
    setView('original')
    setAnalysing(false)
    setScoringStage(null)
    await recorder.start()
  }

  const resetMic = () => {
    attempt.current += 1
    recorder.reset()
    setTake(null)
    setView('original')
    setAnalysing(false)
    setScoringStage(null)
  }

  const nextLine = () => {
    setLineIndex((i) => Math.min(i + 1, video.captions.length - 1))
    resetMic()
    setPopup(null)
  }
  // What "next" is from here: another line of this clip, the next clip of the
  // episode, or, after the last one, back to the episode's list.
  const moreLines = lineIndex < video.captions.length - 1
  const episodeDone = !moreLines && !nextClip && episode.state === 'ready' && !!episode.value
  const dailyDone = !moreLines && !nextDaily && dailyReady
  const goNext = () => {
    if (moreLines) nextLine()
    else if (nextDaily) navigate(`/library/${nextDaily}/practice?daily=1`)
    else if (dailyDone) navigate('/vocabulary/today')
    else if (nextClip) navigate(`/library/${nextClip.id}/practice`)
    else if (episodeDone && video.episodeId) navigate(`/library/e/${video.episodeId}`)
  }

  return (
    <div className="stack gap-4" style={{ maxWidth: 820 }}>
      {cheer && <Celebrate message={cheer.message} mood={cheer.mood} onDone={endCheer} />}
      <div className="row between wrap gap-2">
        <h1 style={{ margin: 0, fontSize: 32 }}>{video.title}</h1>
        <div className="tag tag-neutral mono">
          {t('practice.lineOf', Math.min(lineIndex + 1, video.captions.length), video.captions.length)}
        </div>
      </div>

      <div className="practice-grid">
        <div className="stack gap-3">
          {/* The frame the design left for the picture. It held a play icon
              and nothing else until clips had video; the player used to be
              bolted on beside the buttons instead, which left the screen with
              two video areas and a picture in the wrong one. */}
          {take?.hasAudio && (
            <SegmentedControl
              name="practice-view"
              value={showingDub ? 'dub' : 'original'}
              onChange={(next) => {
                if (next === 'dub') sourcePlayer.current?.pause()
                else dubElement?.pause()
                setView(next)
              }}
              className="practice-view-switch"
              options={[
                {
                  value: 'dub',
                  label: (
                    <>
                      <Icon name="mic" size={14} />
                      {t('practice.viewDub')}
                    </>
                  ),
                },
                {
                  value: 'original',
                  label: (
                    <>
                      <Icon name="volume" size={14} />
                      {t('practice.viewOriginal')}
                    </>
                  ),
                },
              ]}
            />
          )}
          <div
            className="practice-video"
            data-view={showingDub ? 'dub' : 'original'}
            data-portrait={portrait || undefined}
          >
            {/* Kept mounted under the dub, so "Watch clip again" always has
                the original to play, and switching back keeps its place. */}
            <div className="practice-original" hidden={showingDub}>
              <ClipPlayer
                attach={attachSource}
                videoUrl={sourceVideoUrl}
                audioUrl={sourceUrl}
                onShape={setPortrait}
              />
            </div>
            {showingDub && <DubInline videoUrl={sourceVideoUrl} takeUrl={takeUrl} attach={setDubElement} />}
            {/* The same tint the library card gives this clip, so it looks like
                itself wherever it turns up rather than becoming an anonymous
                brown box the moment it is opened. No line on it: the line is
                directly below with every word tappable, and that copy is the
                useful one. */}
            {!sourceVideoUrl && !showingDub && (
              <ClipFace id={video.id} posterUrl="" line="" categories={video.categories} />
            )}
          </div>

          <div data-tour="caption" style={{ fontSize: 16, fontStyle: 'italic', textAlign: 'center' }}>
            “
            <CaptionLine
              text={line.text}
              heard={heard}
              isAdded={(word) => data.vocab.some((v) => v.word === normalizeWord(word))}
              onTap={(word) => void tapWord(word)}
            />
            ”
          </div>
          {/* What the transcriber made of the take, when there is one. Two
              counts rather than a percentage: "7 of 9" is a thing to go and
              fix, and "78%" is a grade. */}
          {checked && (
            <div
              className="card-meta"
              style={{ fontSize: 14, textAlign: 'center' }}
              data-testid="words-heard"
            >
              {t('practice.wordsHeard', heardCount(checked).heard, heardCount(checked).total)}
            </div>
          )}
          <div style={{ fontSize: 13, textAlign: 'center', color: 'var(--color-text-muted)' }}>
            {t('practice.tapWord')}
          </div>
          <div className="mono" style={{ fontSize: 14, textAlign: 'center', color: 'var(--color-text-muted)' }}>
            {line.ipa}
          </div>
          {line.vi && (
            <div className="practice-meaning">
              <button
                type="button"
                className="btn btn-ghost practice-meaning-toggle"
                aria-pressed={showMeaning}
                onClick={() => {
                  setShowMeaning(!showMeaning)
                  setMeaningShown(!showMeaning)
                }}
              >
                <Icon name="eye" size={14} />
                {showMeaning ? t('practice.hideMeaning') : t('practice.showMeaning')}
              </button>
              {showMeaning && (
                <div className="practice-meaning-text" lang="vi" data-testid="line-meaning">
                  {line.vi}
                </div>
              )}
            </div>
          )}

          {popup && (
            <div className="card elev-md" style={{ position: 'relative', alignSelf: 'center', width: 'min(280px, 100%)' }}>
              <button
                type="button"
                className="btn btn-icon btn-ghost"
                style={{ position: 'absolute', top: 6, right: 6, width: 26, height: 26 }}
                onClick={() => setPopup(null)}
                aria-label={t('practice.close')}
              >
                <Icon name="x" size={14} />
              </button>
              <div className="card-title">{popup.word}</div>
              <div className="mono" style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>
                {gloss?.ipa}
              </div>
              {/* Three answers, and the popup says which: the definition, the
                  wait for one nobody has ever asked for, and the admission
                  that none is coming. Saying nothing would read as a blank. */}
              <div className="card-body" style={{ opacity: gloss?.meaning ? 1 : 0.6 }}>
                {gloss?.meaning ||
                  (gloss === null && glossRefused
                    ? explain(glossRefused, t, t('practice.noDefinition'))
                    : gloss === null || gloss.status === 'pending'
                      ? t('practice.lookingUp')
                      : t('practice.noDefinition'))}
              </div>
              {/* Merriam-Webster's free tier requires their name wherever their
                  definitions appear. Credited whoever wrote it, though: a
                  learner should know whether they are reading a lexicographer
                  or a model. */}
              {gloss?.source && (
                <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>
                  {SOURCE_LABEL[gloss.source] ?? gloss.source}
                </div>
              )}
              <span className="tag tag-accent-2" style={{ alignSelf: 'flex-start' }}>
                {popup.statusLabel}
              </span>
            </div>
          )}

          <div className="wave-frame wave-frame-guide" data-tour="wave" data-recorded={!!take} data-recording={recording}>
            {guideReady ? (
              <svg
                width="100%"
                viewBox={`0 0 ${GUIDE_VIEW.W} ${GUIDE_VIEW.H}`}
                style={{ display: 'block' }}
                aria-label={t('practice.pitchGuide')}
              >
                <line
                  x1={GUIDE_VIEW.PAD_L}
                  y1={GUIDE_VIEW.midY}
                  x2={GUIDE_VIEW.W - GUIDE_VIEW.PAD_R}
                  y2={GUIDE_VIEW.midY}
                  stroke="var(--color-divider)"
                  strokeWidth="1"
                  opacity="0.6"
                />
                {/* Source amplitude only — peaks = where to push. A pitch line
                    on top of this filled the strip with two purple shapes. */}
                {sourceWave && <path d={sourceWave} fill={SOURCE_PURPLE_FILL} stroke="none" />}
                {youWave && <path data-testid="guide-you" d={youWave} fill={YOU_CYAN_FILL} stroke="none" />}
                {headX !== null && (
                  <line
                    data-testid="guide-playhead"
                    x1={headX}
                    y1={GUIDE_VIEW.PAD_T}
                    x2={headX}
                    y2={GUIDE_VIEW.H - GUIDE_VIEW.PAD_B}
                    stroke={PLAYHEAD_RED}
                    strokeWidth="2"
                  />
                )}
              </svg>
            ) : (
              <div className="card-meta" style={{ padding: '20px 0', textAlign: 'center' }}>
                {clipPitch.status === 'loading'
                  ? t('practice.pitchLoading')
                  : sourceUrl
                    ? t('practice.pitchUnavailable')
                    : t('practice.noOriginal')}
              </div>
            )}
          </div>
          {guideReady && (
            <div className="row gap-4" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
              <div className="row gap-2">
                <div style={{ width: 14, height: 8, borderRadius: 2, background: SOURCE_PURPLE }} />
                <span style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>{t('practice.pitchSource')}</span>
              </div>
              <div className="row gap-2">
                <div style={{ width: 14, height: 8, borderRadius: 2, background: YOU_CYAN }} />
                <span style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>{t('practice.pitchYou')}</span>
              </div>
            </div>
          )}
          {/* Quiet, and under the strip it explains: the one part of this
              screen a first-timer cannot read off the buttons. */}
          <Link className="practice-howto" to="/guide#practice">
            <Icon name="circle-help" size={14} />
            {t('practice.howTo')}
          </Link>

          {recording && (
            <div className="row gap-2" style={{ justifyContent: 'center', fontSize: 14 }}>
              <span className="rec-dot" />
              {recorder.status === 'requesting' ? (
                t('practice.waitingMic')
              ) : (
                <>
                  {t('practice.recording')}
                  <span className="mono" style={{ color: 'var(--color-text-muted)' }}>
                    {t('practice.secondsLeft', Math.max(0, recordLimit - recorder.elapsed).toFixed(1))}
                  </span>
                </>
              )}
            </div>
          )}
          {recorder.status === 'denied' && (
            <div style={{ fontSize: 14, textAlign: 'center', color: 'var(--score-attention)' }}>
              {t('practice.micBlocked')}
            </div>
          )}
          {recorder.status === 'unsupported' && (
            <div style={{ fontSize: 14, textAlign: 'center', color: 'var(--score-attention)' }}>
              {t('practice.micUnsupported')}
            </div>
          )}

          {scoringStage && !scoringHidden && (
            <ScoringPopup stage={scoringStage} onHide={() => setScoringHidden(true)} />
          )}
          {(analysing || take?.status === 'pending') && (scoringHidden || !scoringStage) && (
            <div style={{ fontSize: 14, textAlign: 'center', color: 'var(--color-text-muted)' }}>{t('practice.measuring')}</div>
          )}

          {take && take.score !== null && (
            <div className="card elev-sm row between gap-3" data-tour="result" data-scored="true">
              <div className="stack gap-1" style={{ flex: 1 }}>
                <div className="card-kicker">{t('practice.scoreKicker')}</div>
                <div style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>{t(scoreLabelKey(take.score))}</div>
                {/* What the next band costs, rather than a bare "re-record to
                    improve": a learner deciding whether to go again wants to
                    know how far away it is. */}
                <div style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>
                  {nextTierIn(take.score) === null
                    ? t('practice.topBand')
                    : t('practice.toNextBand', nextTierIn(take.score) ?? 0)}
                </div>
                <div className="meter" style={{ marginTop: 2 }}>
                  <span style={{ width: `${take.score}%`, background: colorFor(take.score) }} />
                </div>
              </div>
              {/* Keyed by the result, so a re-record mounts a fresh badge and
                  the number climbs again rather than sliding from the last
                  take's score to this one. */}
              <ScoreBadge key={`${take.id}-${take.score}`} score={take.score} />
            </div>
          )}

          {take && take.score === null && take.status !== 'pending' && (
            <div className="card elev-sm stack gap-2" data-tour="result" data-scored="false">
              {/*
                Three different reasons a take has no score, and the screen used
                to give one message for all of them: it told a learner their
                recording was too quiet when the truth was that the clip has
                nothing to score against.
              */}
              {take.status === 'failed' ? (
                <>
                  <div className="card-kicker">{t('practice.nothingToMeasure')}</div>
                  <div style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>
                    {takeProblem(take.error, t) ?? t('practice.tooQuiet')} {t('practice.tryCloser')}
                  </div>
                </>
              ) : (
                <>
                  <div className="card-kicker">{t('practice.takeRecorded')}</div>
                  <div style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>
                    {t('practice.nothingToScore')}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <div className="stack gap-2">
          <button
            type="button"
            className="btn btn-secondary btn-block"
            data-tour="listen"
            disabled={!playable}
            title={playable ? t('practice.hearClipTitle') : t('practice.noOriginal')}
            onClick={() => {
              // The original, even while the dub is on screen: this button
              // says "the clip", so it shows the clip.
              dubElement?.pause()
              setView('original')
              void sourcePlayer.current?.play()
            }}
          >
            {sourceVideoUrl ? t('practice.watchClip') : t('practice.hearClip')}
          </button>
          <button
            type="button"
            className={`btn ${recording ? 'btn-secondary' : 'btn-primary'} btn-block`}
            data-tour="record"
            // Scoring takes seconds, and starting another recording through it
            // leaves the learner watching two takes at once. Stopping is always
            // allowed; starting waits until there is an answer about the last.
            disabled={analysing && !recording}
            title={analysing && !recording ? t('practice.waitingForScore') : undefined}
            onClick={toggleRecord}
          >
            <Icon name={recording ? 'square' : 'mic'} size={14} />
            {recording ? t('practice.stop') : take ? t('practice.rerecord') : t('practice.record')}
          </button>
          <div className="divider" style={{ margin: '4px 0' }} />
          {/* One box, so the guided tour can point at "what next" as a whole. */}
          <div className="stack gap-2" data-tour="after">
            <button
              type="button"
              className="btn btn-secondary btn-block"
              disabled={!take || !(moreLines || nextClip || episodeDone || nextDaily || dailyDone)}
              onClick={goNext}
            >
              {dailyDone ? t('daily.backToDaily') : episodeDone ? t('practice.backToEpisode') : t('practice.nextLine')}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-block"
              disabled={!take}
              onClick={() => navigate(`/library/${video.id}/dub`)}
            >
              {/* Named for where it goes. It used to say "Watch", which was
                  unambiguous until the clip above it grew a picture and a button
                  that says "Watch clip again". */}
              {t('practice.dubReview')}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-block"
              disabled={!take}
              onClick={() => navigate(`/library/${video.id}`)}
            >
              {t('practice.seeAnalysis')}
            </button>
          </div>
          {/* Keeping the take is offered here, not only on Dub Review: a
              learner who has just nailed a line should not have to go to
              another screen to save it. */}
          <DubExport
            state={dubState}
            filename={video.title}
            canDub={video.hasVideo}
            hasRecording={!!take?.hasAudio}
            label={t('practice.saveDub')}
          />
          <div className="divider" style={{ margin: '4px 0' }} />
          <button type="button" className="btn btn-ghost btn-block" onClick={resetMic}>
            {t('practice.resetMic')}
          </button>
        </div>
      </div>

      <div className="row between">
        <button type="button" className="btn btn-ghost" onClick={() => navigate(daily ? '/vocabulary/today' : '/library')}>
          <Icon name="log-out" size={15} />
          {t('practice.exit')}
        </button>
      </div>
    </div>
  )
}
