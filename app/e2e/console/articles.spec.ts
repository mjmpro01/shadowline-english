import { expect, test } from '@playwright/test'
import { API_URL } from '../environment'
import { asAdmin, resetServer } from '../session'

/**
 * A blog article, from the console to the public site: written in Markdown
 * with a preview beside it, published, given an English version, taken down.
 */

test.beforeEach(async ({ page }) => {
  await resetServer(page)
  await asAdmin(page)
})

test('an article written in the console is a page on the site once published', async ({ page }) => {
  await page.goto('/admin/articles')
  await expect(page.getByText('No articles yet.')).toBeVisible()
  // The site serves the blog (here, the API is the site).
  await expect(page.getByTestId('blog-site')).toContainText('Public blog is live')
  await expect(page.getByTestId('blog-site').getByRole('link')).toHaveAttribute('href', `${API_URL}/blog/`)

  await page.getByRole('button', { name: 'New article' }).click()
  const form = page.getByRole('form', { name: 'New article' })
  await form.getByLabel('Title', { exact: true }).fill('Phân biệt since và for')
  await form.getByLabel('Description for Google (120–160 characters)').fill(
    'Khi nào dùng since, khi nào dùng for với thì hiện tại hoàn thành, kèm ví dụ dễ nhớ.',
  )
  await form.getByLabel('Topic', { exact: true }).fill('Ngữ pháp')
  await form.getByLabel('Body (Markdown)').fill('## Since và mốc thời gian\n\nVí dụ: `I have lived here since 2020.`')
  // The preview shows it as the site will.
  await expect(form.getByTestId('article-preview').locator('h2')).toHaveText('Since và mốc thời gian')
  await form.getByRole('button', { name: 'Add a question' }).click()
  await form.getByLabel('Question', { exact: true }).fill('Since có đi với quá khứ đơn không?')
  await form.getByLabel('Answer', { exact: true }).fill('Không, since đi với hiện tại hoàn thành.')
  await form.getByRole('button', { name: 'Save and publish' }).click()

  const row = page.getByTestId('article-phan-biet-since-va-for')
  await expect(row.getByText('Published', { exact: true })).toBeVisible()
  await expect(row.getByRole('link', { name: 'View on the site' })).toHaveAttribute(
    'href',
    /\/blog\/phan-biet-since-va-for$/,
  )

  // The public page, as a search engine reads it.
  const res = await page.request.get(`${API_URL}/blog/phan-biet-since-va-for`)
  expect(res.status()).toBe(200)
  const html = await res.text()
  expect(html).toContain('<title>Phân biệt since và for | Shadowline English</title>')
  expect(html).toContain('"@type":"FAQPage"')
  await page.goto(`${API_URL}/blog/phan-biet-since-va-for`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Phân biệt since và for')
  await expect(page.getByRole('button', { name: 'Nghe: I have lived here since 2020.' })).toBeVisible()

  // The English version, beside it.
  await page.goto('/admin/articles')
  await page.getByTestId('article-phan-biet-since-va-for').getByRole('button', { name: 'Add the English version' }).click()
  const en = page.getByRole('form', { name: 'New article' })
  await expect(en.getByText('Translation of: Phân biệt since và for')).toBeVisible()
  await expect(en.getByRole('combobox', { name: 'Language' })).toHaveValue('en')
  await en.getByLabel('Title', { exact: true }).fill('Since vs for: when to use which')
  await en.getByLabel('Description for Google (120–160 characters)').fill('Since takes a point in time, for a length of time.')
  await en.getByLabel('Body (Markdown)').fill('## Since\n\n`I have lived here since 2020.`')
  await en.getByRole('button', { name: 'Save and publish' }).click()
  await expect(page.getByTestId('article-since-vs-for-when-to-use-which').getByText('Published', { exact: true })).toBeVisible()
  const vi = await (await page.request.get(`${API_URL}/blog/phan-biet-since-va-for`)).text()
  expect(vi).toContain(`hreflang="en" href="${API_URL}/blog/en/since-vs-for-when-to-use-which"`)

  // Taken down, the address says it is gone.
  await page.getByTestId('article-phan-biet-since-va-for').getByRole('button', { name: 'Take down' }).click()
  await expect(page.getByTestId('article-phan-biet-since-va-for').getByText('Taken down', { exact: true })).toBeVisible()
  expect((await page.request.get(`${API_URL}/blog/phan-biet-since-va-for`)).status()).toBe(410)
})
