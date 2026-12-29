import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { API_URL } from './environment'
import { asLearner, startFresh } from './session'

/** Tiến bộ TOEIC: the target, the scores so far, and what goes worst. */

/** A mini test handed in with the questions of `wrong` parts left blank. */
async function sit(page: Page, wrong: number[]) {
  const test = (await (await page.request.get(`${API_URL}/api/bank/tests/toeic-t1`)).json()) as {
    parts: { part: number; items: { id: string; questions?: { id: string }[] }[] }[]
  }
  const key = (await (await page.request.get(`${API_URL}/api/test/bank/toeic-t1/key`)).json()) as Record<string, number>
  const answers: Record<string, number> = {}
  for (const part of test.parts.filter((p) => !wrong.includes(p.part))) {
    for (const item of part.items) for (const id of item.questions?.length ? item.questions.map((q) => q.id) : [item.id]) answers[id] = key[id]
  }
  const done = await page.request.post(`${API_URL}/api/bank/tests/toeic-t1/finish`, { data: { attemptKey: randomUUID(), answers } })
  expect(done.status()).toBe(200)
}

test('a target is set, and tests show the way to it and the weakest part', async ({ page }) => {
  await startFresh(page)
  await asLearner(page)
  await page.goto('/toeic')
  await page.getByTestId('toeic-progress-link').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('TOEIC progress')
  await expect(page.getByTestId('skill-reading')).toContainText('No score yet.')

  await page.getByRole('button', { name: 'Set a target' }).click()
  await page.getByRole('combobox', { name: 'Listening & Reading' }).selectOption('750')
  await page.getByRole('combobox', { name: 'Speaking' }).selectOption('150')
  await page.getByLabel('Exam date').fill(new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10))
  await page.getByRole('button', { name: 'Save target' }).click()
  await expect(page.getByTestId('toeic-goal')).toContainText(/(39|40|41) days to your exam/)
  await expect(page.getByTestId('goal-listeningReading')).toContainText('– / 750')

  await sit(page, [2, 7])
  await page.reload()
  await expect(page.getByTestId('skill-listening')).toContainText('One test so far')
  await sit(page, [2])
  await page.reload()

  const reading = page.getByTestId('skill-reading')
  await expect(reading).toContainText('≈ 495')
  await expect(reading.getByRole('img')).toHaveAccessibleName(/^Scores, oldest to latest: \d+, 495$/)
  await expect(reading.getByTestId('low-reading')).toHaveAttribute('href', '/toeic/practice/7')
  await expect(page.getByTestId('low-listening')).toContainText('Question')
  await expect(page.getByTestId('goal-listeningReading')).toContainText(/≈ \d+ \/ 750/)
  await expect(page.getByTestId('goal-speaking')).toContainText('Take a mock test')
})
