import { expect, test, type Page } from '@playwright/test'
import { API_URL } from './environment'
import { startFresh } from './session'

/**
 * Ôn lỗi sai: a lesson's wrong answers come back as the day's review, asked
 * again — a word's meaning or sound, a line put back in order — and the day's
 * first review counts toward the goal.
 */

interface Entry {
  word: string
  meaningVi: string
}
interface Line {
  en: string
  vi: string
}

test.beforeEach(async ({ page }) => {
  await startFresh(page)
  // What the browser was last asked to say: a listening question's word.
  await page.addInitScript(() => {
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      ;(window as unknown as { said: string }).said = u.text
    }
  })
})

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Answers the review question on screen rightly. */
async function answerRight(page: Page, entries: Entry[]) {
  const q = page.getByTestId('review-question')
  await expect(q).toBeVisible()
  const kind = await q.getAttribute('data-kind')
  if (kind === 'scramble') {
    const hint = (await page.locator('.duel-hint').textContent())?.trim()
    const line = lines.find((l) => l.vi === hint)
    expect(line, 'the line of the hint').toBeTruthy()
    for (const word of line!.en.split(/\s+/)) {
      await page.locator('.duel-tile:enabled').filter({ hasText: new RegExp(`^${escape(word)}$`) }).first().click()
    }
  } else {
    let answer = ''
    if (kind === 'listen') answer = await page.evaluate(() => (window as unknown as { said: string }).said)
    else {
      const prompt = (await page.locator('.duel-word').textContent())?.trim()
      answer = entries.find((e) => e.word === prompt)?.meaningVi ?? ''
    }
    expect(answer, `an answer for a ${kind} question`).not.toBe('')
    await page.locator('.duel-option').filter({ has: page.locator('span', { hasText: new RegExp(`^${escape(answer)}$`) }) }).first().click()
  }
  await expect(page.locator('.daily-feedback')).toHaveText('Right!')
}

let lines: Line[] = []

test('a lesson’s wrong answers come back in the day’s review', async ({ page }) => {
  expect((await page.request.put(`${API_URL}/api/path/start`, { data: { stage: 'zero' } })).ok()).toBe(true)
  const lesson = (await (await page.request.get(`${API_URL}/api/path/lessons/zero-01`)).json()) as {
    entries: Entry[]
    dialogue: { lines: Line[] }
  }
  lines = lesson.dialogue.lines
  // Nothing yet.
  await page.goto('/review')
  await expect(page.getByTestId('review-empty')).toContainText('Nothing to review today')

  // A lesson played with a word and a line missed.
  expect(
    (
      await page.request.post(`${API_URL}/api/path/lessons/zero-01/finish`, {
        data: {
          score: 50,
          wrong: [
            { kind: 'meaning', item: lesson.entries[0].word },
            { kind: 'line', item: lines[1].en },
          ],
        },
      })
    ).ok(),
  ).toBe(true)

  // Practice offers the review.
  await page.goto('/train')
  await page.getByRole('link', { name: /Review mistakes/ }).click()
  await expect(page).toHaveURL(/\/review$/)
  const intro = page.getByTestId('review-intro')
  await expect(intro).toContainText('2 mistakes to review today')
  await expect(intro).toContainText('Meaning')
  await expect(intro).toContainText('Line')
  await intro.getByRole('button', { name: 'Start: 2 questions' }).click()

  for (let i = 0; i < 2; i++) {
    await expect(page.getByTestId('review-question')).toContainText(`Question ${i + 1}/2`)
    await expect(page.getByTestId('review-question')).toContainText('Lesson')
    await answerRight(page, lesson.entries)
  }
  const done = page.getByTestId('review-done')
  await expect(done).toContainText('2 of 2 right')
  await expect(done).toContainText('+5 points')
  await expect(done).toContainText('Done for today')

  // Not due again today; the list keeps them, one right of three.
  await page.reload()
  await expect(page.getByTestId('review-empty')).toContainText('2 more waiting for their day')
  await page.getByRole('tab', { name: 'All mistakes' }).click()
  const word = page.getByRole('listitem', { name: lesson.entries[0].word, exact: true })
  await expect(word).toContainText(lesson.entries[0].meaningVi)
  await expect(word.getByLabel('1 of 3 right in a row')).toBeVisible()
  await word.getByRole('button', { name: 'Set aside' }).click()
  await expect(word).toContainText('Learned')
})

test('a lesson’s quiz sends what was got wrong to the review', async ({ page }) => {
  expect((await page.request.put(`${API_URL}/api/path/start`, { data: { stage: 'zero' } })).ok()).toBe(true)
  await page.goto('/path/lesson/zero-01')
  // Straight to the quiz, then answer everything wrong.
  const lessonBox = page.getByTestId('lesson')
  for (let i = 0; i < 40; i++) {
    if ((await lessonBox.getAttribute('data-step')) === 'quiz') break
    await page.getByRole('button', { name: /^(Next|Skip)$/ }).first().click()
  }
  await expect(lessonBox).toHaveAttribute('data-step', 'quiz')
  const options = page.locator('.duel-option')
  for (let i = 0; i < 20; i++) {
    if (!(await page.locator('.duel-question').isVisible())) break
    const said = await page.evaluate(() => (window as unknown as { said?: string }).said ?? '')
    // Any option but the right one: the second if the first is the word heard.
    const first = (await options.first().locator('span').textContent())?.trim()
    await (first === said ? options.nth(1) : options.first()).click()
    await expect(page.locator('.daily-feedback')).toHaveCount(1)
    await expect(page.locator('.daily-feedback')).toHaveCount(0)
  }
  await expect(page.getByTestId('to-review')).toBeVisible()
  await page.getByTestId('to-review').click()
  await expect(page.getByTestId('review-intro')).toBeVisible()
})
