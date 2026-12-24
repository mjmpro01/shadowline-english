import { expect, test, type Page } from '@playwright/test'
import { API_URL } from './environment'
import { startFresh } from './session'

/**
 * Đề thi: a full test of the question bank, taken from the Practice tab,
 * marked by section on the server, its grammar mistakes sent to Ôn lỗi sai.
 * The answers come from a test-only route; the listening is the worker's
 * tone voice; nothing is said aloud, so speaking is left out.
 */

interface TestJSON {
  gv: { id: string }[]
  reading: { questions: { id: string }[] }
  listening: { clipId?: string; questions: { id: string }[] }
}

async function answer(page: Page, id: string, option: number) {
  await page.getByTestId(`q-${id}`).locator('.test-option').nth(option).click()
}

test('a practice test is taken, marked by part, and its mistakes come back in the review', async ({ page }) => {
  test.setTimeout(150_000)
  await startFresh(page)

  await page.goto('/train')
  await page.getByRole('link', { name: /Practice tests/ }).click()
  await page.waitForURL('**/tests')
  await expect(page.getByTestId('test-a1-t1')).toContainText('Not taken yet')

  // The listening recording is the worker's to make, a few seconds after a reset.
  await expect
    .poll(async () => ((await (await page.request.get(`${API_URL}/api/bank/tests/a1-t1`)).json()) as TestJSON).listening.clipId ?? null, {
      timeout: 90_000,
      intervals: [1000],
    })
    .not.toBeNull()
  const sheet = (await (await page.request.get(`${API_URL}/api/bank/tests/a1-t1`)).json()) as TestJSON
  const key = (await (await page.request.get(`${API_URL}/api/test/bank/a1-t1/key`)).json()) as Record<string, number>

  await page.getByTestId('test-a1-t1').click()
  await page.getByRole('button', { name: 'Start the test' }).click()
  await expect(page.getByRole('timer')).toHaveText(/^(20:00|19:5\d)$/)

  // Grammar and vocabulary: all right but the first two.
  for (const [i, q] of sheet.gv.entries()) await answer(page, q.id, i < 2 ? (key[q.id] + 1) % 4 : key[q.id])
  await expect(page.getByTestId('test-answered')).toHaveText('20 of 30 answered')

  // A reload in the middle keeps every answer.
  await page.reload()
  await expect(page.getByTestId('test-answered')).toHaveText('20 of 30 answered')
  await expect(page.getByTestId(`q-${sheet.gv[2].id}`).locator('.test-option[aria-pressed="true"]')).toHaveCount(1)

  await page.getByRole('button', { name: 'Next part' }).click()
  for (const q of sheet.reading.questions) await answer(page, q.id, key[q.id])

  await page.getByRole('button', { name: 'Next part' }).click()
  await expect(page.getByTestId('test-listens')).toHaveText('2 plays left')
  await page.getByRole('button', { name: 'Play the recording' }).click()
  await expect(page.getByTestId('test-listens')).toHaveText('1 play left')
  for (const q of sheet.listening.questions) await answer(page, q.id, key[q.id])

  await page.getByRole('button', { name: 'Next part' }).click()
  // Nothing said aloud: speaking is left out of the total, not marked zero.
  await expect(page.locator('[data-testid^="sp-"]')).toHaveCount(4)
  await page.getByRole('button', { name: 'Hand in' }).click()

  // 90% grammar, 100% reading and listening, speaking left out: 97.
  await expect(page.getByTestId('test-total')).toHaveText('97/100')
  await expect(page.getByTestId('result-gv')).toContainText('90%')
  await expect(page.getByTestId('result-speaking')).toContainText('not counted')
  await expect(page.getByText('A1 passed')).toBeVisible()
  await expect(page.locator('.test-answer:not([data-right])')).toHaveCount(2)

  await page.getByRole('link', { name: 'Review the 2 you got wrong' }).click()
  await page.waitForURL('**/review')
  await expect(page.getByTestId('review-intro')).toContainText('Grammar & vocabulary')

  await page.goto('/tests')
  await expect(page.getByTestId('test-a1-t1')).toContainText('Best 97/100')
})

test('when the time runs out, the test is handed in as it stands', async ({ page }) => {
  await startFresh(page)
  await page.clock.install()
  await page.goto('/tests/a2-t1')
  await page.getByRole('button', { name: 'Start the test' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  await page.clock.fastForward('25:05')
  await expect(page.getByTestId('test-total')).toHaveText('0/100')
  await expect(page.getByText('Not yet A2')).toBeVisible()
})
