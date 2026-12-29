import { expect, test } from '@playwright/test'
import { API_URL } from './environment'
import { startFresh } from './session'

/**
 * Luyện đề TOEIC: a mini test in the seven parts, each recording heard once
 * as in the real test, marked as an estimated score on the server, its part 5
 * mistakes sent to Ôn lỗi sai. The answers come from a test-only route; the
 * recordings are the worker's tone voice.
 */

interface ToeicJSON {
  parts: { part: number; items: { id: string; clipId?: string; questions?: { id: string }[] }[] }[]
}

test('a TOEIC mini test is heard once, marked as an estimated score, and its mistakes come back', async ({ page }) => {
  test.setTimeout(180_000)
  await startFresh(page)

  await page.goto('/toeic')
  await expect(page.getByTestId('tests-toeic')).toContainText('Listening & Reading tests')
  await expect(page.getByTestId('test-toeic-t1')).toContainText('50 questions · 7 parts')

  // The first photo's statements are read by the worker after the levels' scripts.
  const first = async () =>
    ((await (await page.request.get(`${API_URL}/api/bank/tests/toeic-t1`)).json()) as ToeicJSON).parts[0].items[0].clipId ?? null
  await expect.poll(first, { timeout: 150_000, intervals: [1000] }).not.toBeNull()
  const sheet = (await (await page.request.get(`${API_URL}/api/bank/tests/toeic-t1`)).json()) as ToeicJSON
  const key = (await (await page.request.get(`${API_URL}/api/test/bank/toeic-t1/key`)).json()) as Record<string, number>
  expect(Object.keys(key)).toHaveLength(50)

  await page.getByTestId('test-toeic-t1').click()
  await page.getByRole('button', { name: 'Start the test' }).click()
  await expect(page.getByRole('timer')).toHaveText(/^(30:00|29:5\d)$/)

  // Part 1: the photo, its recording heard once.
  const photo = page.getByTestId(`toeic-${sheet.parts[0].items[0].id}`)
  await expect(photo.locator('img.toeic-photo')).toBeVisible()
  await expect.poll(() => photo.locator('img.toeic-photo').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(640)
  await expect(photo.getByTestId('test-listens')).toHaveText('1 play left')
  await photo.getByRole('button', { name: 'Play the recording' }).click()
  await expect(photo.getByTestId('test-listens')).toHaveText('0 plays left')
  await expect(photo.getByRole('button', { name: /Play the recording|Playing/ })).toBeDisabled()

  // Every part answered from the key, one part 5 sentence wrong.
  const wrong = sheet.parts[4].items[0].id
  for (const [i, part] of sheet.parts.entries()) {
    await page.getByRole('tab', { name: `Part ${part.part}` }).click()
    await expect(page.getByTestId(`test-section-p${part.part}`)).toBeVisible()
    const ids = part.items.flatMap((it) => (it.questions?.length ? it.questions.map((q) => q.id) : [it.id]))
    for (const id of ids) {
      const option = id === wrong ? (key[id] + 1) % 4 : key[id]
      await page.getByTestId(`q-${id}`).locator('.test-option').nth(option).click()
    }
    if (i === 0) await expect(page.getByTestId('test-answered')).toHaveText('3 of 50 answered')
  }
  await expect(page.getByTestId('test-answered')).toHaveText('50 of 50 answered')

  // A reload keeps the answers and the play already used.
  await page.reload()
  await expect(page.getByTestId('test-answered')).toHaveText('50 of 50 answered')
  await page.getByRole('tab', { name: 'Part 1' }).click()
  await expect(page.getByTestId(`toeic-${sheet.parts[0].items[0].id}`).getByTestId('test-listens')).toHaveText('0 plays left')

  await page.getByRole('tab', { name: 'Part 7' }).click()
  await page.getByRole('button', { name: 'Hand in' }).click()

  // Listening 25/25 is 495; reading 24/25 is 465: about 960.
  await expect(page.getByTestId('test-total')).toHaveText('≈ 960/990')
  await expect(page.getByTestId('toeic-listening')).toContainText('495')
  await expect(page.getByTestId('toeic-reading')).toContainText('24/25 right')
  await expect(page.getByTestId('result-p5')).toContainText('11/12')
  await expect(page.locator('.test-answer:not([data-right])')).toHaveCount(1)

  await page.getByRole('link', { name: 'Review the 1 you got wrong' }).click()
  await page.waitForURL('**/review')

  await page.goto('/toeic')
  await expect(page.getByTestId('test-toeic-t1')).toContainText('Best ≈ 960/990')
})

test('practice lets a TOEIC recording be replayed', async ({ page }) => {
  await startFresh(page)
  await page.goto('/tests/toeic-t2')
  await page.getByTestId('toeic-practice').check()
  await page.getByRole('button', { name: 'Start the test' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  // In practice there is no count of plays left.
  await expect(page.getByTestId('test-section-p1').getByTestId('test-listens')).toHaveCount(0)
})

test("a full TOEIC test's reading half is taken alone, in 75 minutes, with its own estimate", async ({ page }) => {
  test.setTimeout(180_000)
  await startFresh(page)

  await page.goto('/toeic')
  const full = page.getByTestId('tests-toeic-full')
  await expect(full).toContainText('Full tests')
  await expect(full.locator('[data-testid^="test-toeic-full-"]')).toHaveCount(3)
  await expect(page.getByTestId('test-toeic-full-1')).toContainText('120 minutes · 200 questions · 7 parts')
  await expect(page.getByTestId('tests-toeic-mini').locator('[data-testid^="test-toeic-t"]')).toHaveCount(12)

  const sheet = (await (await page.request.get(`${API_URL}/api/bank/tests/toeic-full-1`)).json()) as ToeicJSON
  const key = (await (await page.request.get(`${API_URL}/api/test/bank/toeic-full-1/key`)).json()) as Record<string, number>
  expect(Object.keys(key)).toHaveLength(200)

  await page.getByTestId('test-toeic-full-1').click()
  await expect(page.getByTestId('test-intro')).toContainText('120 minutes, 200 questions')
  await page.getByLabel('Reading only (Parts 5–7) · 75 minutes').check()
  await expect(page.getByTestId('test-intro')).toContainText('75 minutes, 100 questions')
  await page.getByRole('button', { name: 'Start the test' }).click()
  await expect(page.getByRole('timer')).toHaveText(/^(75:00|74:5\d)$/)

  // Only the reading parts are asked.
  await expect(page.getByRole('tab')).toHaveText(['Part 5', 'Part 6', 'Part 7'])
  for (const part of sheet.parts.filter((p) => p.part >= 5)) {
    await page.getByRole('tab', { name: `Part ${part.part}` }).click()
    await expect(page.getByTestId(`test-section-p${part.part}`)).toBeVisible()
    const ids = part.items.flatMap((it) => (it.questions?.length ? it.questions.map((q) => q.id) : [it.id]))
    for (const id of ids) await page.getByTestId(`q-${id}`).locator('.test-option').nth(key[id]).click()
  }
  // Part 7's sets of several texts are shown one above the other.
  await expect(page.getByTestId('toeic-passages')).toHaveCount(5)
  await expect(page.getByTestId('toeic-passages').last().locator('.test-passage')).toHaveCount(3)
  await expect(page.getByTestId('test-answered')).toHaveText('100 of 100 answered')

  // A reload keeps the half and its answers.
  await page.reload()
  await expect(page.getByTestId('test-answered')).toHaveText('100 of 100 answered')
  await expect(page.getByRole('tab')).toHaveCount(3)

  await page.getByRole('tab', { name: 'Part 7' }).click()
  await page.getByRole('button', { name: 'Hand in' }).click()

  // The reading half alone: its own estimate, no listening, no total out of 990.
  await expect(page.getByTestId('test-total')).toHaveText('≈ 495/495')
  await expect(page.getByTestId('toeic-reading')).toContainText('100/100 right')
  await expect(page.getByTestId('toeic-listening')).toHaveCount(0)
  await expect(page.getByTestId('result-p1')).toHaveCount(0)
  await expect(page.getByTestId('result-p7')).toContainText('54/54')

  await page.goto('/toeic')
  await expect(page.getByTestId('test-toeic-full-1').getByTestId('test-halves')).toHaveText('Reading ≈ 495/495')
})
