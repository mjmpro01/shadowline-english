import { API_URL, ApiError, errorFrom, api } from './api'

/**
 * The tutor's side of the chat.
 *
 * The model sits behind the server — 9router, in this deployment — and the key
 * never reaches the browser. What goes up is the conversation, which clip is
 * on screen and which language the app is in; the system prompt and the learner's real measurements on that clip
 * are added on the server, where nobody can edit them out.
 */

export interface TutorTurn {
  role: 'user' | 'assistant'
  content: string
}

/** A past conversation, as the history list shows it. */
export interface TutorConversation {
  id: string
  /** Its first question, cut short. */
  title: string
  clipId: string | null
  clipTitle: string | null
  createdAt: string
  updatedAt: string
}

/** The learner's conversations, the latest first. */
export function listConversations() {
  return api.get<TutorConversation[]>('/api/tutor/conversations')
}

/** One conversation and everything said in it. */
export function openConversation(id: string) {
  return api.get<{ conversation: TutorConversation; messages: TutorTurn[] }>(
    `/api/tutor/conversations/${encodeURIComponent(id)}`,
  )
}

export function deleteConversation(id: string) {
  return api.del(`/api/tutor/conversations/${encodeURIComponent(id)}`)
}

/** Whether this server has a tutor at all. Off unless TUTOR_API_KEY is set, and
 *  the chat is left out entirely rather than offering one that cannot answer. */
export async function tutorEnabled(): Promise<boolean> {
  return (await tutorStatus()).enabled
}

/** Whether there is a tutor, and whether its answers can be read by the
 *  server's cloud voice rather than only the browser's. */
export async function tutorStatus(): Promise<{ enabled: boolean; voice: boolean }> {
  try {
    const { enabled, voice } = await api.get<{ enabled: boolean; voice?: boolean }>('/api/tutor')
    return { enabled, voice: Boolean(voice) }
  } catch {
    return { enabled: false, voice: false }
  }
}

/** A piece of an answer read by the cloud voice, as audio. Throws when the
 *  server says no — no voice, the day's allowance used up, the provider down
 *  — and the browser's voice reads it instead. */
export async function tutorSpeech(text: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(`${API_URL}/api/tutor/speech`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal,
  })
  if (!response.ok) throw await errorFrom(response)
  return response.blob()
}

/** What the question is about, beyond its words. */
export interface TutorContext {
  /** The conversation this question carries on, or null to start one. The
   *  server reads what was said before from its own record of it. */
  conversationId: string | null
  /** Told the conversation's id with the first piece of the answer — a new
   *  conversation's id, which the next question needs, even if this answer is
   *  then stopped. */
  onConversation?: (id: string) => void
  /** The clip on screen, if any: the server tells the tutor the line and this
   *  learner's scores on it. */
  clipId: string | null
  /** The app's language. The tutor answers in the language the question is
   *  asked in; this is for a message that has none, like a bare English
   *  sentence to correct — which a learner reading the app in Vietnamese wants
   *  explained in Vietnamese. */
  locale: string
  /** The question was said, and the answer will be heard: the tutor answers
   *  in a few spoken sentences rather than a written explanation. */
  voice?: boolean
}

/**
 * Asks, and hands each piece of the answer to `onDelta` as it arrives.
 *
 * Streams because a tutor that shows nothing for eight seconds and then a
 * paragraph reads as broken, and one that starts writing within a second reads
 * as thinking. Resolves when the answer is complete; rejects with an ApiError
 * carrying the server's own sentence when it is refused, and quietly when
 * `signal` is aborted — the learner pressed stop, which is not a failure.
 */
export async function askTutor(
  message: string,
  { conversationId, onConversation, clipId, locale, voice }: TutorContext,
  onDelta: (text: string) => void,
  signal: AbortSignal,
): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${API_URL}/api/tutor/chat`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        locale,
        ...(conversationId ? { conversationId } : {}),
        ...(clipId ? { clipId } : {}),
        ...(voice ? { voice: true } : {}),
      }),
      signal,
    })
  } catch (err) {
    if (signal.aborted) return
    throw new ApiError(0, err instanceof Error ? 'Could not reach the server.' : String(err))
  }

  if (!response.ok || !response.body) throw await errorFrom(response)

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      // Events are separated by a blank line; the last piece may be half of one.
      const events = buffer.split('\n\n')
      buffer = events.pop() ?? ''
      for (const event of events) {
        const line = event.split('\n').find((l) => l.startsWith('data: '))
        if (!line) continue
        const data = JSON.parse(line.slice('data: '.length)) as {
          delta?: string
          conversation?: string
          done?: boolean
          error?: string
        }
        if (data.error) throw new ApiError(502, data.error)
        if (data.conversation) onConversation?.(data.conversation)
        if (data.delta) onDelta(data.delta)
        if (data.done) return
      }
    }
  } catch (err) {
    if (signal.aborted) return
    throw err
  }
}
