import { expect, test, type Page } from '@playwright/test'
import { API_URL } from './environment'
import { startFresh } from './session'

/**
 * "Từ mới hôm nay": a learner chooses how many words a day, learns them on
 * cards, takes the quiz, and finds them in their vocabulary afterwards.
 */

interface Word {
  word: string
  meaningVi: string
}

test.beforeEach(async ({ page }) => {
  await startFresh(page)
  await page.addInitScript(() => {
    window.speechSynthesis.speak = () => undefined
  })
})

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The quiz option whose text is exactly this. */
const option = (page: Page, text: string) =>
  page.locator('.duel-option').filter({ has: page.locator('span', { hasText: new RegExp(`^${escape(text)}$`) }) })

test('a day of new words: cards, quiz, then the vocabulary', async ({ page }) => {
  await page.goto('/vocabulary')
  await page.getByTestId('daily-entry').click()
  await expect(page).toHaveURL(/\/vocabulary\/today$/)

  // First time: how many, and from which level.
  await page.getByText('5 words', { exact: true }).click()
  await page.getByRole('button', { name: 'Start learning' }).click()

  const day = (await (await page.request.get(`${API_URL}/api/daily-words`)).json()) as { words: Word[] }
  expect(day.words).toHaveLength(5)

  // Five cards, each with the word, its meaning and a way to hear it.
  for (const [i, w] of day.words.entries()) {
    const card = page.getByTestId('daily-card')
    await expect(card.getByRole('heading', { level: 2 })).toHaveText(w.word)
    await expect(card).toContainText(w.meaningVi)
    await expect(card.getByRole('button', { name: `Hear "${w.word}"` })).toBeVisible()
    await expect(card).toContainText(`Word ${i + 1} of 5`)
    if (i === 0) await card.getByRole('button', { name: 'I know this word already' }).click()
    await page.getByRole('button', { name: i === 4 ? 'Take the quiz' : 'Next' }).click()
  }

  // Four questions: the known word is skipped. The last is answered wrong.
  for (let i = 1; i <= 4; i++) {
    const w = day.words[i]
    await expect(page.getByText(`Question ${i} of 4`)).toBeVisible()
    const kind = await page.locator('.duel-question').getAttribute('data-kind')
    const answer = kind === 'meaning' ? w.meaningVi : w.word
    if (i < 4) {
      await option(page, answer).click()
      await expect(page.locator('.daily-feedback')).toHaveText('Right!')
    } else {
      await page.locator('.duel-option').filter({ hasNot: page.locator('span', { hasText: new RegExp(`^${escape(answer)}$`) }) }).first().click()
      await expect(page.locator('.daily-feedback')).toContainText('Not quite.')
    }
  }

  const done = page.getByTestId('daily-done')
  await expect(done).toContainText('You learned 5 new words today!')
  await expect(done).toContainText('3 of 4 answered right.')
  await expect(done).toContainText('+5 points')

  // In the vocabulary, with their Vietnamese meanings; the missed one is due.
  await page.goto('/vocabulary')
  for (const w of day.words) await expect(page.getByText(w.meaningVi, { exact: true }).first()).toBeVisible()

  // Today's list no longer offers it; opening it again says it is done.
  await page.goto('/dashboard')
  await expect(page.getByText('Learn 5 new words today')).toHaveCount(0)
  await page.goto('/vocabulary/today')
  await expect(page.getByText('Done for today: 5 new words learned.')).toBeVisible()
})

test('the Today card offers the day’s words, and Profile changes how many', async ({ page }) => {
  // The Today card shows once there is learning in the day.
  expect((await page.request.post(`${API_URL}/api/test/activity`, { data: { kind: 'review', times: 1 } })).ok()).toBe(true)
  await page.goto('/dashboard')
  await page.getByRole('button', { name: /Learn 10 new words today/ }).click()
  await expect(page).toHaveURL(/\/vocabulary\/today$/)
  await expect(page.getByText('How many new words a day?')).toBeVisible()

  await page.goto('/profile')
  const card = page.getByTestId('daily-prefs-card')
  await card.getByText('20 words', { exact: true }).click()
  await card.getByText('B1', { exact: true }).click()
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card.getByRole('status')).toContainText('Saved')

  const day = (await (await page.request.get(`${API_URL}/api/daily-words`)).json()) as {
    perDay: number
    level: string
    words: { level: string }[]
  }
  expect(day.perDay).toBe(20)
  expect(day.level).toBe('B1')
  expect(day.words).toHaveLength(20)
  expect(day.words.every((w) => w.level >= 'B1')).toBe(true)
})
