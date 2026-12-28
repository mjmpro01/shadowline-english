import { expect, test } from '@playwright/test'
import { asLearner, startFresh } from './session'

/**
 * Luyện viết: the learner answers an email, the tutor marks it, and the
 * writing is kept with its marks; the corrected sentence goes to the review.
 * The stand-in router marks every writing the same, and knows one mistake.
 */

test.beforeEach(async ({ page }) => {
  await startFresh(page)
  await asLearner(page)
})

const reply =
  'Hi Minh, thank you for the email. I can comes on Friday. I think a Vietnamese restaurant near the office is a good idea. ' +
  'What time does the lunch start? Should we bring a small gift for the new colleagues? Best, Lan'

test('an email is written, marked, kept to read again, and its mistake reviewed', async ({ page }) => {
  await page.goto('/train')
  await page.getByRole('link', { name: /Writing practice/ }).click()
  await page.waitForURL('**/writing')

  await page.getByTestId('writing-task').filter({ hasText: 'The team lunch' }).click()
  await page.waitForURL('**/writing/new/email-team-lunch')
  await expect(page.getByLabel('The task')).toContainText('Team lunch next Friday')

  const send = page.getByRole('button', { name: 'Send for marking' })
  const box = page.getByRole('textbox', { name: 'Your text' })
  await box.fill('Hi Minh, I can come.')
  await expect(page.getByTestId('word-count')).toContainText('5 words')
  await expect(send).toBeDisabled()

  // The draft outlives a reload.
  await box.fill(reply)
  await page.reload()
  await expect(box).toHaveValue(reply)

  await send.click()
  await page.waitForURL(/\/writing\/[0-9a-f-]{36}$/)
  const marks = page.getByTestId('writing-marks')
  await expect(marks).toContainText('70')
  await expect(marks).toContainText('Level B1')
  await expect(page.getByText('Email rõ ràng và đủ ý.')).toBeVisible()
  await expect(page.getByTestId('writing-correction')).toContainText('I can come to the lunch on Friday.')
  await expect(page.getByText('Thank you for organising the lunch.', { exact: false })).toBeVisible()

  await page.getByRole('link', { name: 'All writing' }).click()
  const row = page.getByTestId('writing-row')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('The team lunch')

  // The draft went with the marking.
  await page.goto('/writing/new/email-team-lunch')
  await expect(page.getByRole('textbox', { name: 'Your text' })).toHaveValue('')

  await page.goto('/review')
  await page.getByRole('tab', { name: 'All mistakes' }).click()
  await expect(page.getByText('I can come to the lunch on Friday.')).toBeVisible()
})

test('a topic of your own needs a topic', async ({ page }) => {
  await page.goto('/writing/new/free')
  await page.getByRole('textbox', { name: 'Your text' }).fill(reply)
  const send = page.getByRole('button', { name: 'Send for marking' })
  await expect(send).toBeDisabled()
  await page.getByLabel('What are you writing about?').fill('A team lunch')
  await send.click()
  await page.waitForURL(/\/writing\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'A team lunch' })).toBeVisible()
})
