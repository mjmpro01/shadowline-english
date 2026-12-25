import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useI18n } from '../i18n'
import type { MessageKey } from '../i18n/en'
import { parseMarkdown, type Inline } from '../lib/markdown'
import {
  askTutor,
  deleteConversation,
  listConversations,
  openConversation,
  tutorSpeech,
  tutorStatus,
  type TutorConversation,
  type TutorTurn,
} from '../lib/tutor'
import { useClip } from '../lib/useClip'
import { Icon } from './Icon'
import { Mascot } from './Mascot'
import { ReplySpeaker, canSpeak, sayable, speak, stopSpeaking, unlockSpeech } from '../lib/speak'
import { canListen, useListener } from '../lib/listen'
import { explain } from '../lib/errors'

/** A clip's own screens: /library/<id>, and its practice and dub screens. Series
 *  and episode pages are /library/s/… and /library/e/…, which this does not match. */
const CLIP_PATH = /^\/library\/([0-9a-f-]{36})(?:\/|$)/i

/** What an empty chat offers, depending on whether there is a line on screen. */
const ON_A_CLIP: MessageKey[] = ['tutor.askExplain', 'tutor.askSounds', 'tutor.askFix']
const IN_GENERAL: MessageKey[] = ['tutor.askLinking', 'tutor.askTh', 'tutor.askRoutine']

/** The two languages a question can be said in: English to practise
 *  speaking, Vietnamese to ask about English. */
type VoiceLang = 'en-US' | 'vi-VN'
const VOICE_LANG_KEY = 'shadowline.tutorVoiceLang'

function savedVoiceLang(): VoiceLang {
  try {
    return localStorage.getItem(VOICE_LANG_KEY) === 'vi-VN' ? 'vi-VN' : 'en-US'
  } catch {
    return 'en-US'
  }
}

/**
 * The tutor, in a panel that opens from a button in the corner.
 *
 * Mounted in the shell rather than on a screen, so the conversation survives the
 * learner moving from the line to its analysis and back. When the screen is a
 * clip, the question goes up with that clip's id and the server tells the tutor
 * what the line is and how this learner's takes of it measured — which is what
 * lets it say "your stress was 44" rather than "stress is important".
 *
 * Conversations are kept on the server, so a learner can go back to one —
 * from the history list in the panel's header — on any device, and carry it
 * on. The server reads what was said before from its own record: the browser
 * sends only the new question.
 */
export function TutorChat() {
  const { t, locale } = useI18n()
  const [enabled, setEnabled] = useState(false)
  // The server reads answers with a natural cloud voice; without one, the
  // browser's own voice does.
  const [cloudVoice, setCloudVoice] = useState(false)
  const [open, setOpen] = useState(false)
  const [turns, setTurns] = useState<TutorTurn[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  // The conversation the next question carries on; null starts a new one.
  const [conversationId, setConversationId] = useState<string | null>(null)
  // The panel shows either the chat or the list of past conversations.
  const [view, setView] = useState<'chat' | 'history'>('chat')
  const [past, setPast] = useState<TutorConversation[] | null>(null)
  const [pastFailed, setPastFailed] = useState(false)
  const abort = useRef<AbortController | null>(null)
  // Talking: a question said into the microphone, and the answer said back.
  const listener = useListener()
  const listens = canListen() && listener.failed !== 'not-allowed'
  const [voiceLang, setVoiceLang] = useState<VoiceLang>(savedVoiceLang)
  // Hands-free: once the tutor has said its answer, it listens again, like a
  // call. Silence ends it.
  const [talking, setTalking] = useState(false)
  const talkingRef = useRef(false)
  // Which turn is being said aloud, if any.
  const [speakingTurn, setSpeakingTurn] = useState<number | null>(null)
  const speaker = useRef<ReplySpeaker | null>(null)
  // A hands-free conversation calls back into the chat seconds later, after
  // the voice has finished: through these, it reaches this render's turns and
  // conversation, not the ones there were when the answer began.
  const latest = useRef<{ send: (text: string, spoken?: boolean) => Promise<void>; hear: () => Promise<void> } | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)

  const { pathname } = useLocation()
  const clipId = CLIP_PATH.exec(pathname)?.[1] ?? null
  const { clip } = useClip(clipId ?? undefined)

  useEffect(() => {
    let wanted = true
    void tutorStatus().then(({ enabled: on, voice }) => {
      if (!wanted) return
      setEnabled(on)
      setCloudVoice(voice)
    })
    return () => {
      wanted = false
    }
  }, [])

  // Follow the answer as it is written, and put the cursor where the next
  // question goes when the panel opens.
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [turns])
  useEffect(() => {
    if (open) input.current?.focus()
  }, [open])

  // Leaving with an answer still streaming stops paying for it, and stops the
  // voice.
  useEffect(
    () => () => {
      abort.current?.abort()
      speaker.current?.stop()
    },
    [],
  )

  // What is heard shows in the box as it is said.
  useEffect(() => {
    if (listener.listening) setDraft(listener.said)
  }, [listener.listening, listener.said])

  // A closed panel neither listens nor talks.
  useEffect(() => {
    if (open) return
    talkingRef.current = false
    setTalking(false)
    listener.stop()
    speaker.current?.stop()
    setSpeakingTurn(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  if (!enabled) return null

  const quiet = () => {
    speaker.current?.stop()
    speaker.current = null
    stopSpeaking()
    setSpeakingTurn(null)
  }

  /** Says a reply aloud — as it streams in when `fed` later, or all at once. */
  const sayAloud = (turn: number, then?: () => void) => {
    quiet()
    const voice = new ReplySpeaker(() => {
      if (speaker.current !== voice) return
      speaker.current = null
      setSpeakingTurn(null)
      then?.()
    }, cloudVoice ? tutorSpeech : null)
    speaker.current = voice
    setSpeakingTurn(turn)
    return voice
  }

  const hear = async () => {
    if (busy || listener.listening) return
    unlockSpeech()
    quiet()
    const heard = await listener.listen(voiceLang)
    if (heard.trim()) {
      void latest.current?.send(heard, true)
    } else {
      // Nothing said: a hands-free conversation ends there.
      setDraft('')
      talkingRef.current = false
      setTalking(false)
    }
  }

  const toggleTalking = () => {
    const next = !talking
    talkingRef.current = next
    setTalking(next)
    if (next) void hear()
    else {
      listener.stop()
      quiet()
    }
  }

  const chooseVoiceLang = (lang: VoiceLang) => {
    setVoiceLang(lang)
    try {
      localStorage.setItem(VOICE_LANG_KEY, lang)
    } catch {
      // A private window keeps it for this visit only.
    }
  }

  const send = async (text: string, spoken = false) => {
    const question = text.trim()
    if (!question || busy) return
    const asked: TutorTurn[] = [...turns, { role: 'user', content: question }]
    setTurns([...asked, { role: 'assistant', content: '' }])
    // A spoken question is answered aloud, sentence by sentence as it arrives.
    let answer = ''
    const voice = spoken && (canSpeak() || cloudVoice) ? sayAloud(asked.length, () => {
      if (talkingRef.current) void latest.current?.hear()
    }) : null
    let answered = false
    setDraft('')
    setFailure(null)
    setBusy(true)

    const controller = new AbortController()
    abort.current = controller
    try {
      await askTutor(
        question,
        { conversationId, onConversation: setConversationId, clipId, locale, voice: spoken },
        (delta) => {
          answer += delta
          voice?.feed(answer)
          setTurns((current) => {
            const next = current.slice()
            const last = next[next.length - 1]
            next[next.length - 1] = { ...last, content: last.content + delta }
            return next
          })
        },
        controller.signal,
      )
      answered = !controller.signal.aborted
    } catch (err) {
      setFailure(explain(err, t, t('tutor.failed')))
    } finally {
      if (voice) {
        if (answered && answer) voice.feed(answer, true)
        else {
          voice.stop()
          if (speaker.current === voice) {
            speaker.current = null
            setSpeakingTurn(null)
          }
          talkingRef.current = false
          setTalking(false)
        }
      }
      // An answer that never started is not a turn: drop the empty bubble, so
      // the next question is not sent after a blank reply the model never gave.
      setTurns((current) =>
        current.length && current[current.length - 1].role === 'assistant' && current[current.length - 1].content === ''
          ? current.slice(0, -1)
          : current,
      )
      setBusy(false)
      abort.current = null
    }
  }

  const stop = () => {
    abort.current?.abort()
    quiet()
  }

  latest.current = { send, hear }

  const restart = () => {
    stop()
    setTurns([])
    setFailure(null)
    setConversationId(null)
    setView('chat')
  }

  const showHistory = async () => {
    setView('history')
    setPastFailed(false)
    try {
      setPast(await listConversations())
    } catch {
      setPastFailed(true)
    }
  }

  const reopen = async (id: string) => {
    stop()
    setFailure(null)
    try {
      const { messages } = await openConversation(id)
      setTurns(messages)
      setConversationId(id)
      setView('chat')
    } catch {
      setPastFailed(true)
    }
  }

  const forget = async (id: string) => {
    if (!window.confirm(t('tutor.deleteConfirm'))) return
    try {
      await deleteConversation(id)
      setPast((list) => list?.filter((c) => c.id !== id) ?? null)
      if (id === conversationId) {
        setTurns([])
        setConversationId(null)
      }
    } catch {
      setPastFailed(true)
    }
  }

  const suggestions = clipId ? ON_A_CLIP : IN_GENERAL

  return (
    <>
      <button
        type="button"
        className="tutor-launcher"
        aria-expanded={open}
        aria-controls="tutor-panel"
        onClick={() => setOpen((v) => !v)}
        title={t('tutor.open')}
        // Named for what pressing it does. The visible label is one word, and on
        // a phone not even that — the icon is all there is.
        aria-label={t('tutor.open')}
      >
        <Mascot mood={busy ? 'think' : 'idle'} size={30} />
        <span className="tutor-launcher-label">{t('tutor.name')}</span>
      </button>

      {open && (
        <section
          id="tutor-panel"
          className="tutor-panel"
          role="dialog"
          aria-label={t('tutor.name')}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false)
          }}
        >
          <header className="tutor-head">
            <Mascot mood={busy ? 'think' : 'happy'} size={40} />
            <div className="tutor-heading">
              <div className="tutor-title">{t('tutor.name')}</div>
              {/* Says what the tutor can see, so "this line" is never a guess.
                  One line, cut short if it must: a long title in full is on
                  the screen behind, and in the tooltip. */}
              <div className="tutor-context" title={clip ? clip.title : undefined}>
                {view === 'history' ? t('tutor.history') : clip ? t('tutor.about', clip.title) : t('tutor.general')}
              </div>
            </div>
            {/* Icons, not words: "New chat" in Vietnamese took two lines and
                pushed the header to three. The name is still there for a
                screen reader, and as a tooltip. */}
            <button
              type="button"
              className="tutor-icon-btn"
              aria-label={view === 'history' ? t('tutor.backToChat') : t('tutor.history')}
              title={view === 'history' ? t('tutor.backToChat') : t('tutor.history')}
              aria-pressed={view === 'history'}
              disabled={busy}
              onClick={() => (view === 'history' ? setView('chat') : void showHistory())}
            >
              <Icon name="history" size={18} />
            </button>
            {(turns.length > 0 || view === 'history') && (
              <button
                type="button"
                className="tutor-icon-btn"
                aria-label={t('tutor.restart')}
                title={t('tutor.restart')}
                onClick={restart}
              >
                <Icon name="square-pen" size={18} />
              </button>
            )}
            <button
              type="button"
              className="tutor-icon-btn"
              aria-label={t('tutor.close')}
              title={t('tutor.close')}
              onClick={() => setOpen(false)}
            >
              <Icon name="x" size={18} />
            </button>
          </header>

          {view === 'history' ? (
            <div className="tutor-log tutor-history" aria-live="polite">
              {pastFailed && <div className="tutor-failure">{t('tutor.historyFailed')}</div>}
              {past === null && !pastFailed && <div className="tutor-thinking">{t('tutor.historyLoading')}</div>}
              {past?.length === 0 && <div className="tutor-history-empty">{t('tutor.historyEmpty')}</div>}
              <ul className="tutor-history-list">
                {past?.map((c) => (
                  <li key={c.id} className="tutor-history-item" data-current={c.id === conversationId || undefined}>
                    <button type="button" className="tutor-history-open" onClick={() => void reopen(c.id)}>
                      <span className="tutor-history-title">{c.title || t('tutor.untitled')}</span>
                      <span className="tutor-history-meta">
                        {new Date(c.updatedAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
                        {c.clipTitle ? ` · ${c.clipTitle}` : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="tutor-icon-btn"
                      aria-label={t('tutor.delete', c.title)}
                      title={t('tutor.delete', c.title)}
                      onClick={() => void forget(c.id)}
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
          <>
          <div className="tutor-log" ref={log} aria-live="polite">
            {turns.length === 0 && (
              <div className="stack gap-2">
                <div className="tutor-hello">
                  <Mascot mood="happy" size={64} />
                  <div className="tutor-hello-text">{clip ? t('tutor.introClip') : t('tutor.intro')}</div>
                </div>
                <div className="stack gap-1">
                  {suggestions.map((key) => (
                    <button
                      type="button"
                      key={key}
                      className="tutor-suggestion"
                      onClick={() => void send(t(key))}
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {turns.map((turn, i) => (
              <div key={i} className={`tutor-turn tutor-${turn.role}`}>
                {/* The hero beside what it says: a face to talk to, which is
                    what makes a chat a conversation for a child. */}
                {turn.role === 'assistant' && (
                  <span className="tutor-avatar">
                    <Mascot mood={turn.content ? 'idle' : 'think'} size={28} />
                  </span>
                )}
                {turn.role === 'assistant' ? (
                  turn.content ? (
                    <>
                      <Rendered text={turn.content} listen={t('tutor.listen')} />
                      {(canSpeak() || cloudVoice) && !(busy && i === turns.length - 1) && (
                        <button
                          type="button"
                          className="tutor-replay"
                          aria-pressed={speakingTurn === i}
                          onClick={() => {
                            if (speakingTurn === i) quiet()
                            else sayAloud(i).feed(turn.content, true)
                          }}
                        >
                          <Icon name="volume" size={14} />
                          {speakingTurn === i ? t('tutor.stopReading') : t('tutor.readAloud')}
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="tutor-thinking">{t('tutor.thinking')}</span>
                  )
                ) : (
                  turn.content
                )}
              </div>
            ))}
            {failure !== null && <div className="tutor-failure">{failure}</div>}
          </div>

          {listens && (
            <div className="tutor-voicebar">
              <div className="tutor-voicelang" role="group" aria-label={t('tutor.voiceLang')}>
                {(['en-US', 'vi-VN'] as const).map((lang) => (
                  <button
                    type="button"
                    key={lang}
                    aria-pressed={voiceLang === lang}
                    disabled={listener.listening}
                    onClick={() => chooseVoiceLang(lang)}
                  >
                    {lang === 'en-US' ? t('tutor.voiceEnglish') : t('tutor.voiceVietnamese')}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="tutor-talk"
                aria-pressed={talking}
                onClick={toggleTalking}
              >
                <Icon name="mic" size={14} />
                {talking ? t('tutor.talkEnd') : t('tutor.talkStart')}
              </button>
              <span className="tutor-voice-state" aria-live="polite">
                {listener.listening
                  ? t('tutor.listening')
                  : speakingTurn !== null
                    ? t('tutor.speaking')
                    : busy
                      ? t('tutor.thinking')
                      : ''}
              </span>
            </div>
          )}
          {listener.failed === 'not-allowed' && <div className="tutor-failure">{t('tutor.micDenied')}</div>}
          <form
            className="tutor-compose"
            onSubmit={(e) => {
              e.preventDefault()
              void send(draft)
            }}
          >
            <textarea
              ref={input}
              className="input"
              rows={2}
              maxLength={2000}
              value={draft}
              placeholder={t('tutor.placeholder')}
              aria-label={t('tutor.placeholder')}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends, Shift+Enter is a new line — and neither while an
                // IME is still composing, which is how Vietnamese is typed.
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void send(draft)
                }
              }}
            />
            {listens && !busy && (
              <button
                type="button"
                className={`btn ${listener.listening ? 'btn-primary tutor-mic-on' : 'btn-secondary'} tutor-mic`}
                aria-label={listener.listening ? t('tutor.micStop') : t('tutor.micStart')}
                title={listener.listening ? t('tutor.micStop') : t('tutor.micStart')}
                aria-pressed={listener.listening}
                onClick={() => (listener.listening ? listener.stop() : void hear())}
              >
                <Icon name="mic" size={18} />
              </button>
            )}
            {busy ? (
              <button type="button" className="btn btn-secondary" onClick={stop}>
                {t('tutor.stop')}
              </button>
            ) : (
              <button type="submit" className="btn btn-primary" disabled={!draft.trim()}>
                {t('tutor.send')}
              </button>
            )}
          </form>
          </>
          )}
          <div className="tutor-note">{t('tutor.note')}</div>
        </section>
      )}
    </>
  )
}

/** The tutor's answer, from parsed Markdown into elements — never into HTML. */
function Rendered({ text, listen }: { text: string; listen: string }) {
  const inline = (runs: Inline[]) => inlineRuns(runs, canSpeak() ? listen : null)
  return (
    <>
      {parseMarkdown(text).map((block, i) =>
        block.kind === 'paragraph' ? (
          <p key={i}>
            {block.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {inline(line)}
              </Fragment>
            ))}
          </p>
        ) : block.ordered ? (
          <ol key={i}>
            {block.items.map((item, j) => (
              <li key={j}>{inline(item)}</li>
            ))}
          </ol>
        ) : (
          <ul key={i}>
            {block.items.map((item, j) => (
              <li key={j}>{inline(item)}</li>
            ))}
          </ul>
        ),
      )}
    </>
  )
}

/** The runs of one line. An English phrase in bold or italics — the tutor's
 *  examples — is a button that says it, where the browser can speak. */
function inlineRuns(runs: Inline[], listen: string | null): ReactNode {
  const say = (text: string, element: ReactNode, key: number) =>
    listen && sayable(text) ? (
      <button
        type="button"
        key={key}
        className="tutor-say"
        title={listen}
        aria-label={`${listen}: ${text}`}
        onClick={() => speak(text)}
      >
        {element}
        <Icon name="volume" size={13} />
      </button>
    ) : (
      <Fragment key={key}>{element}</Fragment>
    )
  return runs.map((run, i) => {
    switch (run.kind) {
      case 'bold':
        return say(run.text, <strong>{run.text}</strong>, i)
      case 'italic':
        return say(run.text, <em>{run.text}</em>, i)
      case 'code':
        return (
          <code key={i} className="mono">
            {run.text}
          </code>
        )
      default:
        return <Fragment key={i}>{run.text}</Fragment>
    }
  })
}
