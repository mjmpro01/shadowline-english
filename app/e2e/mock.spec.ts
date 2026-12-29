import { expect, test, type Page } from '@playwright/test'
import { API_URL } from './environment'
import { asLearner, startFresh } from './session'

/**
 * Thi thử Nói và Viết: a whole paper, one part after another, then marked in
 * one go. Every recording is heard the same (SPEAKING_HEARD), and the stand-in
 * router gives two points to every question it is sent.
 */

test.beforeEach(async ({ page }) => {
  await startFresh(page)
  await asLearner(page)
  page.on('dialog', (d) => void d.accept())
})

const question = (page: Page, n: number, of: number) => page.getByRole('heading', { name: `Question ${n} of ${of}`, exact: true })

async function say(page: Page, n: number) {
  await expect(question(page, n, 11)).toBeVisible()
  const read = page.getByRole('button', { name: 'Go to the question' })
  if (n === 8) {
    // The question waits until the page has been read.
    await expect(page.getByText('SALES SKILLS WORKSHOP')).toBeVisible()
    await expect(page.getByText('what time does the first talk start?', { exact: false })).toHaveCount(0)
    await read.click()
    await expect(page.getByText('what time does the first talk start?', { exact: false })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Speak now' }).click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'I have finished' }).click()
}

test('a speaking test is sat, left and gone on with, and marked whole', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/toeic')
  await page.getByRole('link', { name: /mock tests/ }).click()
  await page.getByTestId('mock-speaking-1').click()
  await expect(page.getByTestId('mock-intro')).toContainText('Questions 8–10')
  await page.getByRole('button', { name: 'Start the test' }).click()
  await page.waitForURL(/\/mocks\/[0-9a-f-]{36}$/)

  const start = page.getByRole('button', { name: 'Start', exact: true })
  await start.click()
  await say(page, 1)
  await say(page, 2)
  await expect(page.getByRole('heading', { name: 'Questions 3–4' })).toBeVisible()

  // Left between two parts: it goes on from the next question.
  const kept = async () => {
    const mock = await page.request.get(`${API_URL}/api${new URL(page.url()).pathname}`)
    return ((await mock.json()) as { answers: unknown[] }).answers.length
  }
  await expect.poll(kept).toBe(2)
  await page.reload()
  await expect(page.getByText('You are going on from question 3.')).toBeVisible()
  await start.click()
  await say(page, 3)
  await expect(question(page, 4, 11)).toBeVisible()
  await page.getByRole('button', { name: 'Skip this question' }).click()
  for (const part of [[5, 6, 7], [8, 9, 10], [11]]) {
    await start.click()
    for (const n of part) await say(page, n)
  }

  const marks = page.getByTestId('mock-marks')
  await expect(marks).toBeVisible({ timeout: 60_000 })
  await expect(marks).toContainText('/ 200')
  await expect(marks).toContainText('Level B1')
  // The words heard are not the text's, so reading aloud gets nothing.
  await expect(marks).toContainText('0/6')
  await expect(marks).toContainText('2/6')
  await expect(marks).toContainText('6/9')
  await expect(marks).toContainText('2/5')

  await page.getByTestId('mock-q4').locator('summary').click()
  await expect(page.getByTestId('mock-q4')).toContainText('You did not answer this question.')
  await page.getByTestId('mock-q9').locator('summary').click()
  await expect(page.getByTestId('mock-q9')).toContainText('Câu 9: đúng ý nhưng còn ngắn.')
  await expect(page.getByTestId('mock-q9').getByLabel('Your recording')).toBeVisible()

  await page.getByRole('link', { name: 'Another test' }).click()
  await expect(page.getByTestId('mock-row')).toHaveCount(1)
  await expect(page.getByTestId('mock-speaking-1')).toContainText('Best ≈')
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('No mock tests yet.')).toBeVisible()
})

test('a writing test keeps its clock and its texts over a reload, and is marked', async ({ page }) => {
  await page.goto('/mocks/new/writing-1')
  await page.getByRole('button', { name: 'Start the test' }).click()
  await expect(page.getByRole('timer')).toHaveText(/^(8:00|7:5\d)$/)
  await expect(page.getByTestId('mock-words')).toHaveText('woman / machine')
  // No help from the tutor while the test is on.
  await expect(page.locator('.tutor-launcher')).toBeHidden()
  const box = page.getByRole('textbox', { name: 'Your text' })
  await box.fill('A woman is using a machine.')
  await page.getByRole('button', { name: 'Next question' }).click()
  await expect(page.getByTestId('mock-words')).toHaveText('water / flowers')
  await expect(box).toHaveValue('')

  await page.reload()
  await expect(page.getByRole('timer')).toHaveText(/^7:\d\d$/)
  await expect(box).toHaveValue('A woman is using a machine.')

  await page.getByRole('button', { name: 'Finish this part' }).click()
  await expect(question(page, 6, 8)).toBeVisible()
  await expect(page.getByRole('timer')).toHaveText(/^(10:00|9:5\d)$/)
  await box.fill('Dear Ana, I need the paper by Friday.')
  await page.getByRole('button', { name: 'Finish this part' }).click()
  await page.getByRole('button', { name: 'Finish this part' }).click()
  await expect(question(page, 8, 8)).toBeVisible()
  await page.getByRole('button', { name: 'Hand in' }).click()

  await page.waitForURL(/\/mocks\/[0-9a-f-]{36}$/)
  const marks = page.getByTestId('mock-marks')
  await expect(marks).toBeVisible({ timeout: 20_000 })
  // 25×2/15 + 35×2/8 = 12 of 100.
  await expect(marks).toContainText('≈ 20')
  await page.getByTestId('mock-q6').locator('summary').click()
  await expect(page.getByTestId('mock-q6')).toContainText('Dear Ana, I need the paper by Friday.')

  // Handed in, the paper starts afresh.
  await page.goto('/mocks/new/writing-1')
  await expect(page.getByTestId('mock-intro')).toBeVisible()
})
