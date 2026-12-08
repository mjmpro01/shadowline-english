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

interface Sentence {
  word: string
  meaningVi: string
  example: string
  clipId: string | null
}

/** Learns the day's words through the API and waits for the worker to read
 *  their example sentences aloud. */
async function finishTheDay(page: Page): Promise<Sentence[]> {
  expect((await page.request.put(`${API_URL}/api/daily-words/prefs`, { data: { perDay: 5, level: 'A1' } })).ok()).toBe(true)
  const day = (await (await page.request.get(`${API_URL}/api/daily-words`)).json()) as { words: Sentence[] }
  const results = day.words.map((w) => ({ word: w.word, known: false, right: true }))
  expect((await page.request.post(`${API_URL}/api/daily-words/finish`, { data: { results } })).ok()).toBe(true)
  let words: Sentence[] = []
  await expect
    .poll(
      async () => {
        words = ((await (await page.request.get(`${API_URL}/api/daily-words`)).json()) as { words: Sentence[] }).words
        return words.filter((w) => w.clipId).length
      },
      { timeout: 60_000, message: 'the worker reads the sentences aloud' },
    )
    .toBe(5)
  return words
}

test('the day’s sentences, written down from hearing them', async ({ page }) => {
  const words = await finishTheDay(page)
  await page.goto('/vocabulary/today')
  const practice = page.getByTestId('daily-practice')
  await expect(practice.getByRole('button', { name: 'Shadow the sentences' })).toBeEnabled()
  await practice.getByRole('button', { name: 'Write the sentences down' }).click()
  await expect(page).toHaveURL(/\/vocabulary\/today\/dictation$/)

  const box = page.getByLabel('Type what you hear…')
  for (const [i, w] of words.entries()) {
    await expect(page.getByText(`Sentence ${i + 1} of 5`)).toBeVisible()
    await page.getByRole('button', { name: /Listen/ }).click()
    // The second is written with its last word missing; the rest exactly.
    const typed = i === 1 ? w.example.split(' ').slice(0, -1).join(' ') : w.example
    await box.fill(typed)
    await page.getByRole('button', { name: 'Check' }).click()
    const marks = page.getByTestId('daily-dict-marks')
    await expect(marks).toBeVisible()
    if (i === 1) await expect(marks.locator('[data-kind="missing"]')).toHaveCount(1)
    else await expect(marks.locator('[data-kind="right"]').first()).toBeVisible()
    await page.getByRole('button', { name: i === 4 ? 'See how it went' : 'Next sentence' }).click()
  }

  const done = page.getByTestId('daily-dict-done')
  await expect(done).toContainText('Done! You wrote down 5 sentences.')
  await expect(done).toContainText('+3 points')
  const total = words.reduce((n, w) => n + w.example.split(/\s+/).length, 0)
  await expect(done).toContainText(`${total - 1} of ${total} words right.`)

  // Counted once: the second time gives nothing.
  const again = await page.request.post(`${API_URL}/api/daily-words/dictation`, { data: { right: 1, total: 1 } })
  expect(((await again.json()) as { first: boolean }).first).toBe(false)
})

test('the day’s sentences, shadowed one after another', async ({ page }) => {
  const words = await finishTheDay(page)
  await page.goto('/vocabulary/today')
  await page.getByTestId('daily-practice').getByRole('button', { name: 'Shadow the sentences' }).click()
  await expect(page).toHaveURL(new RegExp(`/library/${words[0].clipId}/practice\\?daily=1$`))
  await expect(page.getByText(words[0].example).first()).toBeVisible()

  await page.getByRole('button', { name: 'Record', exact: true }).click()
  await page.waitForTimeout(2600)
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.locator('.card', { hasText: 'PITCH MATCH SCORE' }).locator('.score-badge-number')).toBeVisible({
    timeout: 20_000,
  })

  await page.getByRole('button', { name: 'Next line', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/library/${words[1].clipId}/practice\\?daily=1$`))
  await expect(page.getByText(words[1].example).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Record', exact: true })).toBeVisible()

  // None of it is in the library.
  await page.goto('/library')
  await page.getByLabel('Search the library').fill(words[0].example.split(' ').slice(0, 3).join(' '))
  await expect(page.getByText(words[0].example)).toHaveCount(0)
})
