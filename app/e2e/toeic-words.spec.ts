import { expect, test, type Page } from '@playwright/test'
import { API_URL } from './environment'
import { startFresh } from './session'

/**
 * "Từ vựng TOEIC": a learner opens a topic, learns its first set on cards,
 * takes the quiz, and finds the words in the notebook and the one they missed
 * in Ôn lỗi sai.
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

const option = (page: Page, text: string) =>
  page.locator('.duel-option').filter({ has: page.locator('span', { hasText: new RegExp(`^${escape(text)}$`) }) })

test('a TOEIC set: a topic, its cards and quiz, then the notebook and the review', async ({ page }) => {
  await page.goto('/vocabulary')
  await page.getByTestId('toeic-words-entry').click()
  await expect(page).toHaveURL(/\/vocabulary\/toeic$/)
  await expect(page.getByRole('heading', { name: 'TOEIC words', level: 1 })).toBeVisible()
  await expect(page.locator('.toeic-topic')).toHaveCount(14)
  await expect(page.getByTestId('toeic-words-summary')).toContainText('0/1100 words learnt')

  await page.getByTestId('toeic-topic-shipping').click()
  await expect(page).toHaveURL(/\/vocabulary\/toeic\/shipping$/)
  await expect(page.getByRole('heading', { name: 'Shipping and warehouses' })).toBeVisible()
  await expect(page.getByTestId('toeic-word-list').locator('li')).toHaveCount(62)

  const topic = (await (await page.request.get(`${API_URL}/api/toeic-words/shipping`)).json()) as { next: Word[] }
  expect(topic.next).toHaveLength(10)
  await page.getByTestId('toeic-start').click()

  for (const [i, w] of topic.next.entries()) {
    const card = page.getByTestId('daily-card')
    await expect(card.getByRole('heading', { level: 2 })).toHaveText(w.word)
    await expect(card).toContainText(w.meaningVi)
    await expect(card).toContainText(`Word ${i + 1} of 10`)
    await page.getByRole('button', { name: i === 9 ? 'Take the quiz' : 'Next' }).click()
  }

  // Ten questions; the first is answered wrong.
  let missed = ''
  for (let i = 0; i < 10; i++) {
    const w = topic.next[i]
    await expect(page.getByText(`Question ${i + 1} of 10`)).toBeVisible()
    const kind = await page.locator('.duel-question').getAttribute('data-kind')
    const answer = kind === 'meaning' ? w.meaningVi : w.word
    if (i > 0) {
      await option(page, answer).click()
      await expect(page.locator('.daily-feedback')).toHaveText('Right!')
    } else {
      missed = w.word
      await page
        .locator('.duel-option')
        .filter({ hasNot: page.locator('span', { hasText: new RegExp(`^${escape(answer)}$`) }) })
        .first()
        .click()
      await expect(page.locator('.daily-feedback')).toContainText('Not quite.')
    }
  }

  const done = page.getByTestId('toeic-set-done')
  await expect(done).toContainText('10 words done!')
  await expect(done).toContainText('9 of 10 answered right.')
  await expect(done).toContainText('+5 points')
  await expect(page.getByTestId('toeic-next-set')).toHaveText('Learn the next 10 words')

  // Back on the list: ten started, the missed word learning like the rest.
  await page.getByRole('button', { name: 'See the word list' }).click()
  await expect(page.getByTestId('toeic-topic-summary')).toContainText('10/62 words learnt')
  await expect(page.getByTestId('toeic-word-list').locator('li[data-status="new"]')).toHaveCount(52)
  await page.goto('/vocabulary/toeic')
  await expect(page.getByTestId('toeic-topic-shipping')).toContainText('10/62 words learnt')

  // The words are in the notebook with their meanings.
  await page.goto('/vocabulary')
  for (const w of topic.next) await expect(page.getByText(w.meaningVi, { exact: true }).first()).toBeVisible()

  // The missed word waits in Ôn lỗi sai, from TOEIC words.
  const review = (await (await page.request.get(`${API_URL}/api/mistakes/review`)).json()) as {
    items: { item: string; source: string }[]
  }
  expect(review.items.map((m) => [m.item, m.source])).toEqual([[missed, 'toeic']])
})

test('TOEIC practice opens its words, speaking, writing and the tests by level', async ({ page }) => {
  const here = page.locator('.menu-plank[aria-current="page"]')
  for (const [name, path] of [
    [/^TOEIC words/, '/vocabulary/toeic'],
    [/^Speaking practice/, '/speaking'],
    [/^Writing practice/, '/writing'],
    [/Tests by level/, '/tests'],
  ] as const) {
    await page.goto('/toeic')
    await page.getByRole('link', { name }).click()
    await page.waitForURL(`**${path}`)
    // Still the TOEIC tab, with a way back to it.
    await expect(here).toHaveCount(1)
    await expect(here).toContainText('TOEIC practice')
    await page.getByRole('main').getByRole('link', { name: /TOEIC practice/ }).click()
    await page.waitForURL('**/toeic')
  }
})
