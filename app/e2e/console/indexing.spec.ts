import { expect, test } from '@playwright/test'
import { API_URL } from '../environment'
import { asAdmin, resetServer } from '../session'

/**
 * Lập chỉ mục: what search engines were told about the blog. A published
 * article is listed, waiting; sending tells IndexNow (here, the API's own
 * stand-in), and the address shows as sent. Search Console is not set up in
 * the tests, and the page says how to set it up.
 */

test.beforeEach(async ({ page }) => {
  await resetServer(page)
  await asAdmin(page)
})

test('a published article is sent to search engines, and the page shows it', async ({ page }) => {
  const made = await page.request.post(`${API_URL}/api/admin/articles`, {
    data: {
      lang: 'vi',
      title: 'Phân biệt since và for',
      description: 'Khi nào dùng since, khi nào dùng for với thì hiện tại hoàn thành, kèm ví dụ dễ nhớ.',
      bodyMd: '## Since và mốc thời gian\n\nVí dụ: `I have lived here since 2020.`',
      faq: [],
      keyword: 'since và for',
      topic: 'Ngữ pháp',
    },
  })
  expect(made.ok()).toBe(true)
  const { id } = (await made.json()) as { id: string }
  expect((await page.request.post(`${API_URL}/api/admin/articles/${id}/publish`)).ok()).toBe(true)

  await page.goto('/admin/indexing')
  await expect(page.getByRole('heading', { name: 'Indexing', level: 1 })).toBeVisible()
  const google = page.getByTestId('channel-sitemap')
  await expect(google).toContainText('Off')
  await expect(google).toContainText('Owner')
  const indexNow = page.getByTestId('channel-indexnow')
  await expect(indexNow).toContainText('Not run yet')

  const article = page.getByTestId('indexed-url').filter({ hasText: 'Phân biệt since và for' })
  await expect(article).toContainText('Waiting to be sent')
  await expect(article).toContainText(`${API_URL}/blog/phan-biet-since-va-for`)
  await expect(page.getByTestId('indexed-url')).toHaveCount(2)

  await page.getByRole('button', { name: /Send changes now \(2 waiting\)/ }).click()
  await expect(page.getByRole('status')).toContainText('Told about 2 addresses')
  await expect(indexNow.getByText('OK', { exact: true })).toBeVisible()
  await expect(article).toContainText('Sent ')
  await expect(page.getByRole('button', { name: /Send changes now \(0 waiting\)/ })).toBeVisible()

  // The key the pings carry is served beside the blog.
  const key = await page.request.get(`${API_URL}/blog/indexnow.txt`)
  expect(key.ok()).toBe(true)
  expect((await key.text()).length).toBe(32)
})
