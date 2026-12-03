import { expect, test } from '@playwright/test'
import { API_URL } from '../environment'
import { asAdmin, resetServer } from '../session'

/**
 * The writer agent: its schedule is kept, and "Write one now" writes an
 * article on the top topic in both languages, checks it and publishes it.
 */

test.beforeEach(async ({ page }) => {
  await resetServer(page)
  await asAdmin(page)
})

test('the writer writes, checks and publishes an article pair', async ({ page }) => {
  // A question asked twice is the topic it takes.
  await page.goto('/admin/questions')
  await page.getByRole('textbox', { name: 'Paste questions' }).fill('Phân biệt since và for\nsince và for khác nhau thế nào?')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByTestId('topic')).toHaveCount(1)

  await page.goto('/admin/writer')
  const schedule = page.getByRole('form', { name: 'Schedule' })
  // Off until switched on, two a week on Tuesday and Friday at 08:00.
  await expect(schedule.getByLabel('Agent on (writes on schedule)')).not.toBeChecked()
  await expect(schedule.getByLabel('Articles a week')).toHaveValue('2')
  await expect(schedule.getByLabel('Tue')).toBeChecked()
  await expect(schedule.getByLabel('Fri')).toBeChecked()
  await schedule.getByLabel('Agent on (writes on schedule)').check()
  await schedule.getByLabel('Sat').check()
  await schedule.getByRole('button', { name: 'Save schedule' }).click()
  await expect(schedule.getByRole('status')).toHaveText('Saved.')
  await page.reload()
  await expect(page.getByRole('form', { name: 'Schedule' }).getByLabel('Sat')).toBeChecked()

  await page.getByRole('button', { name: 'Write one now' }).click()
  const run = page.getByTestId('writer-run').first()
  await expect(run.getByText('Published', { exact: true })).toBeVisible({ timeout: 30_000 })
  await expect(run).toContainText('since và for khác nhau thế nào?')

  // Both languages, by the agent, on the site; the topic is written.
  await page.goto('/admin/articles')
  await expect(page.getByText('By the agent')).toHaveCount(2)
  const res = await page.request.get(`${API_URL}/blog/en/since-vs-for-when-to-use-which`)
  expect(res.status()).toBe(200)
  await page.goto('/admin/questions')
  await page.getByLabel('State').selectOption('used')
  await expect(page.getByTestId('topic')).toHaveCount(1)
})
