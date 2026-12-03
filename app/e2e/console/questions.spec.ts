import { expect, test } from '@playwright/test'
import { asAdmin, resetServer } from '../session'

/**
 * Learners' questions: pasted ones are grouped into topics, ranked, pinned or
 * skipped, and "Write an article" starts one on the topic, which is then done.
 */

test.beforeEach(async ({ page }) => {
  await resetServer(page)
  await asAdmin(page)
})

test('pasted questions become topics, and a topic becomes an article', async ({ page }) => {
  await page.goto('/admin/questions')
  await expect(page.getByText('No topics yet.')).toBeVisible()
  // Nothing set up in this test: every source says what to set.
  await expect(page.getByTestId('source-reddit')).toContainText('Not set up — set REDDIT_CLIENT_ID')
  await expect(page.getByTestId('source-stackexchange')).toContainText('Not set up')

  await page.getByRole('textbox', { name: 'Paste questions' }).fill(
    [
      'Phân biệt since và for',
      'since và for khác nhau thế nào?',
      'cách phát âm âm th',
      'xin tài liệu ielts',
      'When should I use the present perfect?',
    ].join('\n'),
  )
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Added 4 new questions.')

  const topics = page.getByTestId('topic')
  await expect(topics).toHaveCount(3)
  // The question asked twice comes first.
  const first = topics.first()
  await expect(first).toContainText('2 questions')
  await first.getByRole('button', { name: 'Show the questions' }).click()
  await expect(first.locator('.question-samples li')).toHaveCount(2)

  // Skipped ones leave the new list.
  await page.getByLabel('State').selectOption('new')
  await topics.filter({ hasText: 'present perfect' }).getByRole('button', { name: 'Skip' }).click()
  await expect(topics).toHaveCount(2)

  // Write an article on the first: the editor opens on it, and once saved the
  // topic is written.
  await topics.first().getByRole('button', { name: 'Write an article' }).click()
  await page.waitForURL(/\/admin\/articles\?new=1/)
  const form = page.getByRole('form', { name: 'New article' })
  await expect(form.getByRole('combobox', { name: 'Language' })).toHaveValue('vi')
  await expect(form.getByLabel('Main keyword', { exact: true })).not.toHaveValue('')
  await form.getByLabel('Title', { exact: true }).fill('Phân biệt since và for')
  await form.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByTestId('article-phan-biet-since-va-for')).toBeVisible()

  await page.goto('/admin/questions')
  await page.getByLabel('State').selectOption('used')
  await expect(topics).toHaveCount(1)
  await expect(topics.first()).toContainText('Written')
})
