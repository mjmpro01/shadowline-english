import { expect, test, type Page } from '@playwright/test'
import { asLearner, startFresh } from './session'

/**
 * Luyện nói: the learner records an answer against the clock, the worker
 * writes down what it heard, and the answer is marked. The microphone is fake
 * and every answer is heard the same (SPEAKING_HEARD); the stand-in router
 * marks every one alike.
 */

test.beforeEach(async ({ page }) => {
  await startFresh(page)
  await asLearner(page)
})

async function record(page: Page) {
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: 'Speak now' }).click()
  await expect(page.getByText('Recording — speak now')).toBeVisible()
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: 'I have finished' }).click()
  await expect(page.getByLabel('Your recording')).toBeVisible()
}

test('a photo is described, heard, marked and kept', async ({ page }) => {
  await page.goto('/toeic')
  await page.getByRole('link', { name: /Speaking practice/ }).click()
  await page.waitForURL('**/speaking')
  await page.getByTestId('speaking-task').filter({ hasText: 'A fruit stall' }).click()
  await page.waitForURL('**/speaking/new/photo-market')

  // The photo is not shown until the clock runs.
  await expect(page.locator('.speaking-photo')).toHaveCount(0)
  await record(page)
  await expect(page.locator('.speaking-photo')).toBeVisible()

  await page.getByRole('button', { name: 'Send for marking' }).click()
  await page.waitForURL(/\/speaking\/[0-9a-f-]{36}$/)
  const marks = page.getByTestId('writing-marks')
  await expect(marks).toContainText('60', { timeout: 30_000 })
  await expect(marks).toContainText('Level A2')
  await expect(page.getByTestId('speaking-transcript')).toContainText('I see a man sell many fruit.')
  await expect(page.getByTestId('writing-correction')).toContainText('I see a man selling a lot of fruit.')
  await expect(page.getByLabel('Your recording')).toBeVisible()

  await page.getByRole('link', { name: 'All speaking' }).click()
  const row = page.getByTestId('speaking-row')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('60')

  await page.goto('/review')
  await page.getByRole('tab', { name: 'All mistakes' }).click()
  await expect(page.getByText('I see a man selling a lot of fruit.')).toBeVisible()
})

test('a text read aloud shows the words that were not heard', async ({ page }) => {
  await page.goto('/speaking/new/read-museum')
  await record(page)
  await page.getByRole('button', { name: 'Record again' }).click()
  await page.getByRole('button', { name: 'Speak now' }).click()
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'I have finished' }).click()
  await page.getByRole('button', { name: 'Send for marking' }).click()

  await expect(page.getByTestId('speaking-marks')).toContainText(/\d+ of \d+ words heard/, { timeout: 30_000 })
  await expect(page.getByTestId('speaking-line').locator('mark').first()).toHaveText('Welcome')

  page.on('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.waitForURL('**/speaking')
  await expect(page.getByText('Nothing recorded yet.')).toBeVisible()
})

test('the time to get ready runs out into recording, and the next question follows', async ({ page }) => {
  await page.goto('/speaking/new/coffee-1')
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByText('How often do you go to a coffee shop', { exact: false })).toBeVisible()
  await expect(page.getByText('Recording — speak now')).toBeVisible({ timeout: 8_000 })
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'I have finished' }).click()
  await page.getByRole('button', { name: 'Send for marking' }).click()
  await expect(page.getByTestId('writing-marks')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('link', { name: 'Next question' }).click()
  await page.waitForURL('**/speaking/new/coffee-2')
  await expect(page.getByText('Question 2 of 3', { exact: false })).toBeVisible()
})
