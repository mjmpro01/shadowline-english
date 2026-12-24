import { expect, test, type Page } from '@playwright/test'
import { API_URL } from './environment'
import { startFresh } from './session'

/**
 * The learning path, zero to hero, as the home screen: where to start, a
 * lesson step by step, its stars, the next lesson opening, and the stage
 * exam that opens the next stage.
 */

interface Entry {
  word: string
  meaningVi: string
  exampleVi: string
}
interface Line {
  en: string
  vi: string
}
interface Grammar {
  id: string
  stem: string
  answer: string
  options: string[]
  explain: string
}

/** Every bank question the screens were sent, by page: they are drawn afresh
 *  on each request, so the test learns them as the screen does. */
const sent = new WeakMap<Page, Grammar[]>()

test.beforeEach(async ({ page }) => {
  const bank: Grammar[] = []
  sent.set(page, bank)
  page.on('response', async (r) => {
    if (r.request().method() !== 'GET' || !/\/api\/path\/(lessons|exams)\/[^/]+$|\/api\/path\/placement$/.test(r.url())) return
    const body = (await r.json().catch(() => ({}))) as { bank?: Grammar[]; stages?: { bank?: Grammar[] }[] }
    bank.push(...(body.bank ?? []), ...(body.stages ?? []).flatMap((st) => st.bank ?? []))
  })
  await startFresh(page)
  // What the browser was last asked to say: a listening question's word.
  await page.addInitScript(() => {
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      ;(window as unknown as { said: string }).said = u.text
    }
  })
})

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const option = (page: Page, text: string) =>
  page.locator('.duel-option').filter({ has: page.locator('span', { hasText: new RegExp(`^${escape(text)}$`) }) })

/** The bank's grammar question on screen, if it is one. */
async function grammarOnScreen(page: Page, bank: Grammar[]) {
  const q = page.locator('.duel-question')
  await expect(q).toBeVisible()
  if ((await q.getAttribute('data-kind')) !== 'cloze') return undefined
  const prompt = (await page.locator('.duel-cloze').textContent())?.trim()
  return bank.find((b) => b.stem === prompt)
}

/** Answers the question on screen rightly, from the words, lines and grammar
 *  questions it was made of. */
async function answerRight(page: Page, entries: Entry[], lines: Line[]) {
  const q = page.locator('.duel-question')
  await expect(q).toBeVisible()
  const kind = await q.getAttribute('data-kind')
  let answer = ''
  const grammar = await grammarOnScreen(page, sent.get(page) ?? [])
  if (grammar) {
    answer = grammar.answer
  } else if (kind === 'listen') {
    answer = await page.evaluate(() => (window as unknown as { said: string }).said)
  } else if (kind === 'cloze') {
    const hint = (await page.locator('.duel-hint').textContent())?.trim()
    answer = entries.find((e) => e.exampleVi === hint)?.word ?? ''
  } else {
    const prompt = (await page.locator('.duel-word').textContent())?.trim() ?? ''
    answer = entries.find((e) => e.word === prompt)?.meaningVi ?? lines.find((l) => l.en === prompt)?.vi ?? ''
  }
  expect(answer, `an answer for a ${kind} question`).not.toBe('')
  await option(page, answer).first().click()
  await expect(page.locator('.daily-feedback')).toHaveText('Right!')
}

/** Plays a lesson open on screen through, every answer right, to its passed screen. */
async function playLesson(page: Page, id: string, tipSays?: string) {
  const lesson = (await (await page.request.get(`${API_URL}/api/path/lessons/${id}`)).json()) as {
    entries: Entry[]
    dialogue: { lines: Line[] }
    dictation: number[]
    bank: Grammar[]
  }
  // The words, one card each.
  for (const [i, e] of lesson.entries.entries()) {
    await expect(page.getByTestId('daily-card').getByRole('heading', { level: 2 })).toHaveText(e.word)
    await expect(page.getByTestId('daily-card')).toContainText(`Word ${i + 1}/${lesson.entries.length}`)
    await page.getByRole('button', { name: 'Next' }).click()
  }
  // The tip, its English ready to hear.
  await expect(page.getByTestId('lesson')).toHaveAttribute('data-step', 'tip')
  if (tipSays) await expect(page.getByRole('button', { name: `Hear: ${tipSays}` })).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  // The dialogue, line by line.
  for (const l of lesson.dialogue.lines) await expect(page.getByText(l.en, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  // Write the first line down right; skip the other two.
  const first = lesson.dialogue.lines[lesson.dictation[0]]
  await page.getByLabel('Type what you hear').fill(first.en)
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  const words = first.en.split(/\s+/).length
  await expect(page.getByRole('status')).toContainText(`${words}/${words} words right`)
  await page.getByRole('button', { name: 'Next line' }).click()
  await page.getByRole('button', { name: 'Skip' }).click()
  await page.getByRole('button', { name: 'Skip' }).click()

  // The check: every question right.
  const total = lesson.entries.length + 2 + Math.min(lesson.bank.length, 2)
  for (let i = 1; i <= total; i++) {
    await expect(page.getByText(`Question ${i}/${total}`)).toBeVisible()
    await answerRight(page, lesson.entries, lesson.dialogue.lines)
  }
  const done = page.getByTestId('lesson-done')
  await expect(done).toContainText('You passed this lesson!')
  await expect(done.getByRole('img', { name: '3 stars' })).toBeVisible()
  await expect(done).toContainText('+10 points')
  await expect(done).toContainText(`${lesson.entries.length} words went into your Vocabulary`)
  return done
}

test('a new learner starts at Zero and passes the first lesson', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Path' })).toBeVisible()
  const picker = page.getByTestId('path-picker')
  await expect(picker.getByRole('heading', { name: 'Where are you now?' })).toBeVisible()
  await expect(picker.getByRole('listitem')).toHaveCount(6)
  await picker.getByRole('listitem', { name: 'Zero: First steps' }).click()

  const home = page.getByTestId('path-home')
  await expect(home).toContainText('Lesson 1: Hello and goodbye')
  await expect(home).toContainText('0/54 lessons done')
  await home.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL(/\/path\/lesson\/zero-01$/)

  const done = await playLesson(page, 'zero-01', 'Good morning')

  await done.getByRole('button', { name: 'Next lesson' }).click()
  await expect(page).toHaveURL(/\/path\/lesson\/zero-02$/)

  // Home: lesson 2 is next, lesson 1 has its stars, lesson 3 still locked.
  await page.goto('/dashboard')
  await expect(page.getByTestId('path-home')).toContainText('Lesson 2: The alphabet and your name')
  await expect(page.getByRole('link', { name: 'Hello and goodbye' }).getByRole('img', { name: '3 stars' })).toBeVisible()
  await expect(page.getByLabel('Numbers 1 to 20 · Locked')).toBeVisible()
  // Today's list offers the next lesson.
  await expect(page.getByRole('button', { name: /Next lesson on your path: The alphabet and your name/ })).toBeVisible()
})

test('the stage exam opens the next stage; a start further on skips the stages before', async ({ page }) => {
  expect((await page.request.put(`${API_URL}/api/path/start`, { data: { stage: 'zero' } })).ok()).toBe(true)
  await page.goto('/path')
  await expect(page.getByTestId('stage-state-zero')).toHaveText('Learning')
  await expect(page.getByTestId('stage-state-a1')).toHaveText('Locked')
  // A1 can be tested out of; its exam is the one past this stage.
  await page.getByRole('link', { name: 'Stage exam' }).first().click()
  await expect(page).toHaveURL(/\/path\/exam\/zero$/)

  const exam = (await (await page.request.get(`${API_URL}/api/path/exams/zero`)).json()) as { entries: Entry[]; lines: Line[] }
  await page.getByRole('button', { name: 'Start the exam' }).click()
  for (let i = 1; i <= 20; i++) {
    await expect(page.getByText(`Question ${i}/20`)).toBeVisible()
    await answerRight(page, exam.entries, exam.lines)
  }
  const done = page.getByTestId('exam-done')
  await expect(done).toContainText('Stage passed! The next one is open.')
  await expect(done).toContainText('+20 points')
  await done.getByRole('button', { name: 'On to the next stage' }).click()
  await expect(page.getByTestId('path-home')).toContainText('Lesson 1: To be: who I am')

  await page.goto('/path')
  await expect(page.getByTestId('stage-state-zero')).toHaveText('Passed')
  await expect(page.getByTestId('stage-state-a1')).toHaveText('Learning')

  // Starting further on: the stages before are skipped, still open to review.
  await page.getByRole('button', { name: 'Change where I start' }).click()
  await page.getByTestId('path-picker').getByRole('listitem', { name: 'A2: Elementary' }).click()
  await expect(page.getByTestId('stage-state-a1')).toHaveText('Skipped')
  await expect(page.getByTestId('stage-state-a2')).toHaveText('Learning')
  await expect(page.getByRole('link', { name: 'Last weekend' })).toBeVisible()
})

test('from A2 on, a passed lesson leads into a conversation with the tutor', async ({ page }) => {
  expect((await page.request.put(`${API_URL}/api/path/start`, { data: { stage: 'a2' } })).ok()).toBe(true)
  await page.goto('/path/lesson/a2-01')
  // The knight keeps the learner company, posed for each step.
  await expect(page.locator('.path-lesson-head .path-knight')).toHaveAttribute('data-pose', 'words')
  const done = await playLesson(page, 'a2-01')
  await expect(done.locator('.path-knight')).toHaveAttribute('data-pose', 'cheer')
  const tutor = done.getByTestId('lesson-tutor')
  await expect(tutor).toContainText('Talk with the tutor')
  await tutor.getByRole('button', { name: 'Start talking' }).click()
  await page.waitForURL(/\/dialogues\/roleplay\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'Last weekend' })).toBeVisible()
})

test('on a phone, the tab bar steps out of the way during a lesson', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 })
  expect((await page.request.put(`${API_URL}/api/path/start`, { data: { stage: 'zero' } })).ok()).toBe(true)
  await page.goto('/dashboard')
  await expect(page.locator('.tabbar')).toBeVisible()
  await page.getByTestId('path-home').getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL(/\/path\/lesson\/zero-01$/)
  await expect(page.getByTestId('daily-card')).toBeVisible()
  await expect(page.locator('.tabbar')).toBeHidden()
  await page.getByRole('link', { name: /Back to my path/ }).click()
  await expect(page.locator('.tabbar')).toBeVisible()
})

test('a placement test stops at the first stage not yet sure, and starts the path there', async ({ page }) => {
  await page.goto('/dashboard')
  // The material is drawn afresh on every request (and a dev build may ask
  // twice), so every answer the screen could be using is gathered.
  const entries: Entry[] = []
  const lines: Line[] = []
  page.on('response', async (r) => {
    if (!r.url().endsWith('/api/path/placement') || r.request().method() !== 'GET') return
    const test = (await r.json()) as { stages: { entries: Entry[]; lines: Line[] }[] }
    for (const st of test.stages) {
      entries.push(...st.entries)
      lines.push(...st.lines)
    }
  })
  await page.getByTestId('placement-link').first().click()
  await expect(page).toHaveURL(/\/path\/placement$/)
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  // Zero and A1 known; A2 not.
  const feedback = page.locator('.daily-feedback')
  for (let i = 0; i < 8; i++) {
    await answerRight(page, entries, lines)
    await expect(feedback).toHaveCount(0)
  }
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: "I don't know" }).click()
    await expect(feedback).toBeVisible()
    if (i < 3) await expect(feedback).toHaveCount(0)
  }
  const result = page.getByTestId('placement-result')
  await expect(result).toContainText('Start at A2: Elementary')
  await expect(result.getByRole('list', { name: 'Score per stage' }).getByRole('listitem')).toHaveCount(3)
  await result.getByRole('button', { name: 'Start from A2' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByTestId('path-home')).toContainText('Lesson 1: Last weekend')
})

test('a complete beginner can skip the test and start at Zero', async ({ page }) => {
  await page.goto('/path/placement')
  await page.getByRole('button', { name: "I'm a complete beginner" }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByTestId('path-home')).toContainText('Lesson 1: Hello and goodbye')
})

test("a stage exam asks the bank's grammar, explains a wrong answer, and keeps it to review", async ({ page }) => {
  await page.goto('/dashboard')
  expect((await page.request.put(`${API_URL}/api/path/start`, { data: { stage: 'a1' } })).ok()).toBe(true)
  // The grammar questions are drawn afresh on each request: the screen's own are gathered.
  let exam: { entries: Entry[]; lines: Line[]; bank: Grammar[] } | undefined
  page.on('response', async (r) => {
    if (r.url().endsWith('/api/path/exams/a1') && r.request().method() === 'GET') exam = await r.json()
  })
  await page.goto('/path/exam/a1')
  await expect(page.getByText(/questions on the stage's words, dialogues and grammar/)).toBeVisible()
  await page.getByRole('button', { name: 'Start the exam' }).click()
  await expect.poll(() => exam?.bank.length).toBe(8)

  let missed: Grammar | undefined
  for (let i = 1; i <= 20; i++) {
    await expect(page.getByText(`Question ${i}/20`)).toBeVisible()
    const grammar = await grammarOnScreen(page, exam!.bank)
    if (grammar && !missed) {
      // One grammar question wrong: its explanation shows.
      missed = grammar
      await option(
        page,
        grammar.options.find((o) => o !== grammar.answer)!,
      )
        .first()
        .click()
      await expect(page.locator('.daily-feedback')).toHaveText(`Not quite. The answer: ${grammar.answer}`)
      await expect(page.getByTestId('path-explain')).toHaveText(grammar.explain)
      await expect(page.getByTestId('path-explain')).toHaveCount(0, { timeout: 6000 })
      continue
    }
    await answerRight(page, exam!.entries, exam!.lines)
  }
  expect(missed, 'a grammar question was asked').toBeDefined()
  await expect(page.getByTestId('exam-done')).toContainText('Stage passed!')

  const kept = (await (await page.request.get(`${API_URL}/api/mistakes?page=0`)).json()) as {
    items: { kind: string; item: string; source: string }[]
  }
  expect(kept.items).toContainEqual(expect.objectContaining({ kind: 'bank', item: missed!.id, source: 'exam' }))
})
