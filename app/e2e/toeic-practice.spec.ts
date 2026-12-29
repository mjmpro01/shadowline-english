import { expect, test, type Page } from '@playwright/test'
import { API_URL } from './environment'
import { asLearner, startFresh } from './session'

/** Luyện từng Part: a set of one part, each question explained at once. */

/** Every mini test's answers, by question. */
async function answerKey(page: Page): Promise<Record<string, number>> {
  const keys = await Promise.all(
    Array.from({ length: 12 }, async (_, i) => (await (await page.request.get(`${API_URL}/api/test/bank/toeic-t${i + 1}/key`)).json()) as Record<string, number>),
  )
  return Object.assign({}, ...keys) as Record<string, number>
}

test.beforeEach(async ({ page }) => {
  await startFresh(page)
  await asLearner(page)
})

test('a set of part 5 is checked sentence by sentence, and a mistake goes to the review', async ({ page }) => {
  const key = await answerKey(page)
  await page.goto('/toeic')
  await page.getByRole('link', { name: /Practise by part/ }).click()
  await expect(page.getByTestId('part-5')).toContainText('Not taken yet')
  await page.getByTestId('part-5').click()

  const check = page.getByRole('button', { name: 'Check' })
  for (let i = 0; i < 10; i++) {
    await expect(page.getByTestId('part-at')).toHaveText(`${i + 1} of 10`)
    await expect(check).toBeDisabled()
    const id = ((await page.locator('.test-question').getAttribute('data-testid')) ?? '').slice(2)
    await page.locator('.test-option').nth(i === 0 ? (key[id] + 1) % 4 : key[id]).click()
    await check.click()
    await expect(page.getByRole('status')).toHaveText(i === 0 ? 'Not quite' : 'Correct!')
    await expect(page.locator('.test-answer')).toBeVisible()
    const next = page.getByRole('button', { name: i === 9 ? 'See the result' : 'Next' })
    await expect(next).toBeFocused()
    await next.click()
  }
  await expect(page.getByTestId('part-done')).toContainText('9/10')
  await expect(page.getByRole('link', { name: 'Review mistakes' })).toBeVisible()

  await page.getByRole('button', { name: 'Another set' }).click()
  await expect(page.getByTestId('part-at')).toHaveText('1 of 10')
  await page.getByRole('link', { name: 'All parts' }).click()
  await expect(page.getByTestId('part-5')).toContainText('Practised 10/144 · 90% correct')
})

test('a talk is answered as a set and shows its script, and there is no part 9', async ({ page }) => {
  const key = await answerKey(page)
  await page.goto('/toeic/practice/4')
  const questions = page.locator('.test-question')
  await expect(questions).toHaveCount(3)
  for (let i = 0; i < 3; i++) {
    await expect(page.getByRole('button', { name: 'Check' })).toBeDisabled()
    const id = ((await questions.nth(i).getAttribute('data-testid')) ?? '').slice(2)
    await questions.nth(i).locator('.test-option').nth(key[id]).click()
  }
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(page.getByRole('status')).toContainText('3/3')
  const explained = page.getByTestId('part-explained')
  await expect(explained.locator('details')).toHaveAttribute('open', '')
  await expect(explained.getByTestId('test-listen')).toBeVisible()

  await page.goto('/toeic/practice/9')
  await expect(page.getByRole('alert')).toHaveText('There is no such part.')
})
