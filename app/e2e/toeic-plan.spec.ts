import { expect, test } from '@playwright/test'
import { API_URL } from './environment'
import { asLearner, startFresh } from './session'
import { randomUUID } from 'node:crypto'

/** Kế hoạch ôn TOEIC: a day's tasks, ticked off by doing them. */
test('a plan starts with a test, grows with the time there is, and ticks itself off', async ({ page }) => {
  await startFresh(page)
  await asLearner(page)
  await page.goto('/toeic')
  await expect(page.getByTestId('toeic-plan-link')).toContainText('Next: Mini test')
  await page.getByTestId('toeic-plan-link').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('TOEIC study plan')
  const today = page.getByTestId('plan-today')
  await expect(today.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByTestId('plan-ahead').getByRole('listitem')).toHaveCount(6)

  // The task opens the test itself.
  await page.getByTestId('plan-test').click()
  await expect(page).toHaveURL(/\/tests\/toeic-t1$/)
  const done = await page.request.post(`${API_URL}/api/bank/tests/toeic-t1/finish`, { data: { attemptKey: randomUUID(), answers: {} } })
  expect(done.status()).toBe(200)
  await page.goto('/toeic/plan')
  await expect(page.getByTestId('plan-test')).toContainText('Done')
  await expect(today.getByRole('status')).toContainText('Today’s plan is done')

  // An hour has room for more; the target chosen elsewhere keeps the hour.
  await page.getByText('60 min', { exact: true }).click()
  await expect(today).toContainText('more to go')
  await expect(page.getByTestId('plan-words')).toContainText('10 new words')
  await page.getByRole('link', { name: 'Set a target' }).click()
  await page.getByRole('button', { name: 'Set a target' }).click()
  await page.getByRole('combobox', { name: 'Speaking' }).selectOption('150')
  await page.getByLabel('Exam date').fill(new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10))
  await page.getByRole('button', { name: 'Save target' }).click()
  await expect(page.getByTestId('goal-speaking')).toBeVisible()
  await page.goto('/toeic/plan')
  await expect(page.getByRole('radio', { name: '60 min' })).toBeChecked()
  await expect(today).toContainText('The last month')
  await expect(page.getByTestId('plan-test')).toContainText('Done')
  await expect(today.getByTestId('plan-mockSpeaking')).toBeVisible()
})
