import { expect, test, type Page } from '@playwright/test'
import { API_URL } from './environment'
import { startFresh } from './session'

/**
 * Luyện theo Part: a learner practises one TOEIC part, each item checked as
 * soon as it is answered, and the one they missed comes back to do again and
 * waits in Ôn lỗi sai. The answers come from a test-only route.
 */

interface PracticeJSON {
  id: number
  items: { id: string; questions?: { id: string }[] }[]
}

const setId = (page: Page) => Number(new URL(page.url()).pathname.split('/').pop())

async function practice(page: Page): Promise<{ set: PracticeJSON; key: Record<string, number> }> {
  await expect(page).toHaveURL(/\/tests\/toeic\/practice\/\d+$/)
  const id = setId(page)
  const set = (await (await page.request.get(`${API_URL}/api/toeic-practice/${id}`)).json()) as PracticeJSON
  const key = (await (await page.request.get(`${API_URL}/api/test/toeic-practice/${id}/key`)).json()) as Record<string, number>
  return { set, key }
}

const idsOf = (it: PracticeJSON['items'][number]) => (it.questions?.length ? it.questions.map((q) => q.id) : [it.id])

test('a part 5 set: each sentence checked at once, the missed one done again', async ({ page }) => {
  await startFresh(page)
  await page.goto('/tests')
  const card = page.getByTestId('toeic-part-5')
  await expect(page.getByTestId('toeic-parts').locator('.toeic-part')).toHaveCount(7)
  await expect(card).toContainText('Incomplete sentences')
  await expect(card).toContainText('Not practised yet')
  await expect(page.getByTestId('toeic-part-5-wrong')).toHaveCount(0)
  await card.getByRole('button', { name: 'Practise 15 questions' }).click()

  const { set, key } = await practice(page)
  expect(set.items).toHaveLength(15)
  const missed = set.items[0].id
  for (const [i, it] of set.items.entries()) {
    await expect(page.getByTestId('toeic-practice-position')).toContainText(`Item ${i + 1} of 15`)
    await expect(page.locator('main h1')).toHaveCount(1)
    const check = page.getByTestId('toeic-practice-check')
    await expect(check).toBeDisabled()
    const option = it.id === missed ? (key[it.id] + 1) % 4 : key[it.id]
    await page.getByTestId(`q-${it.id}`).locator('.test-option').nth(option).click()
    await check.click()
    const verdict = page.getByTestId('toeic-practice-verdict')
    await expect(verdict).toHaveText(it.id === missed ? '0 of 1 right' : 'Right!')
    // Why, in Vietnamese, under the answer.
    if (i === 0) await expect(page.getByTestId('toeic-practice-item').locator('.card-meta').last()).not.toBeEmpty()
    // A reload partway keeps what was checked.
    if (i === 1) {
      await page.reload()
      await expect(page.getByTestId('toeic-practice-position')).toContainText('Item 3 of 15')
      continue
    }
    await page.getByTestId('toeic-practice-next').click()
  }

  const done = page.getByTestId('toeic-practice-done')
  await expect(done).toContainText('14 of 15 right')
  await expect(done).toContainText('+5 points')

  // Back on the tests: one to redo; redoing offers it alone.
  await page.goto('/tests')
  await expect(page.getByTestId('toeic-part-5')).toContainText('93% right · 15/')
  await page.getByTestId('toeic-part-5-wrong').click()
  const redo = await practice(page)
  expect(redo.set.items.map((it) => it.id)).toEqual([missed])
  await page.getByTestId(`q-${missed}`).locator('.test-option').nth(redo.key[missed]).click()
  await page.getByTestId('toeic-practice-check').click()
  await expect(page.getByTestId('toeic-practice-verdict')).toHaveText('Right!')
  await page.getByTestId('toeic-practice-next').click()
  await expect(page.getByTestId('toeic-practice-done')).toContainText('1 of 1 right')
  await expect(page.getByTestId('toeic-practice-done')).not.toContainText('+5 points')
  await expect(page.getByTestId('toeic-practice-redo')).toHaveCount(0)

  // The miss waits in Ôn lỗi sai, from part practice.
  const review = (await (await page.request.get(`${API_URL}/api/mistakes/review`)).json()) as {
    items: { item: string; source: string }[]
  }
  expect(review.items.map((m) => [m.item, m.source])).toEqual([[missed, 'toeic_part']])
})

test('a part 3 set: a conversation heard, its three questions checked with the script', async ({ page }) => {
  await startFresh(page)
  await page.addInitScript(() => {
    window.speechSynthesis.speak = () => undefined
  })
  await page.goto('/tests')
  await page.getByTestId('toeic-part-3-new').click()
  const { set, key } = await practice(page)
  expect(set.items).toHaveLength(3)
  const it = set.items[0]
  const item = page.getByTestId('toeic-practice-item')
  await expect(item.getByRole('button', { name: 'Play the recording' })).toBeVisible()
  for (const id of idsOf(it)) await page.getByTestId(`q-${id}`).locator('.test-option').nth(key[id]).click()
  await page.getByTestId('toeic-practice-check').click()
  await expect(page.getByTestId('toeic-practice-verdict')).toHaveText('Right!')
  await expect(item.getByText('Show the script')).toBeVisible()
})
