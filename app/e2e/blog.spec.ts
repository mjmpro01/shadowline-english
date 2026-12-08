import { expect, test, type Browser } from '@playwright/test'
import { ADMIN_EMAIL, API_URL } from './environment'
import { signIn, startFresh } from './session'

/**
 * The blog inside the app: what the console publishes is read by learners from
 * the menu, with the article's English examples said aloud on a tap.
 */

/** Publishes an article, and its English version when given, as an admin in
 *  a browser of their own. */
async function publish(browser: Browser, articles: Record<string, unknown>[]): Promise<void> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await signIn(page, ADMIN_EMAIL)
  let pairId: string | undefined
  for (const article of articles) {
    const created = await page.request.post(`${API_URL}/api/admin/articles`, { data: { ...article, pairId } })
    expect(created.status()).toBe(201)
    const { id, pairId: pair } = (await created.json()) as { id: string; pairId: string }
    pairId = pair
    expect((await page.request.post(`${API_URL}/api/admin/articles/${id}/publish`)).status()).toBe(200)
  }
  await context.close()
}

const vi = {
  lang: 'vi',
  title: 'Phân biệt since và for',
  description: 'Khi nào dùng since, khi nào dùng for với thì hiện tại hoàn thành, kèm ví dụ dễ nhớ.',
  topic: 'Ngữ pháp',
  keyword: 'since và for',
  bodyMd:
    '## Since đi với mốc thời gian\n\nVí dụ: `I have lived here since 2020.`\n\n' +
    '| Từ | Đi với |\n| --- | --- |\n| since | mốc |\n| for | khoảng |\n\n[Xem thêm bài khác](/blog/)',
  faq: [{ q: 'Since có đi với quá khứ đơn không?', a: 'Không, since đi với hiện tại hoàn thành.' }],
}

const en = {
  lang: 'en',
  title: 'Since vs for: when to use which',
  description: 'Since takes a point in time, for takes a length of time. Here is how to choose between them.',
  topic: 'Grammar',
  keyword: 'since vs for',
  bodyMd: '## Since takes a point in time\n\n`I have known her since May.`',
}

test.beforeEach(async ({ page }) => {
  await startFresh(page)
  // Said aloud is the browser's job; here it only has to be asked.
  await page.addInitScript(() => {
    const said: string[] = []
    Object.assign(window, { __said: said })
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      said.push(u.text)
    }
  })
})

test('a learner with no articles yet is told so', async ({ page }) => {
  await page.goto('/blog')
  await expect(page.getByRole('heading', { name: 'Blog', level: 1 })).toBeVisible()
  await expect(page.getByText('No articles yet.')).toBeVisible()
})

test('a published article is read in the app, its examples said aloud', async ({ page, browser }) => {
  await publish(browser, [vi, en])

  // From the menu.
  await page.goto('/dashboard')
  await page.locator('.menu-plank').filter({ hasText: 'Blog' }).click()
  await expect(page).toHaveURL(/\/blog$/)

  // The app is in English, so the English articles come first.
  const tabs = page.getByRole('tablist', { name: 'Language of the articles' })
  await expect(tabs.getByRole('tab', { name: 'English' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByTestId('blog-card')).toHaveCount(1)
  await expect(page.getByTestId('blog-card')).toContainText('Since vs for: when to use which')

  await tabs.getByRole('tab', { name: 'Tiếng Việt' }).click()
  const card = page.getByTestId('blog-card')
  await expect(card).toContainText('Phân biệt since và for')
  await expect(card).toContainText('Ngữ pháp')
  await card.click()

  await expect(page).toHaveURL(/\/blog\/vi\/phan-biet-since-va-for$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Phân biệt since và for')
  await expect(page.getByRole('heading', { name: 'Since đi với mốc thời gian' })).toBeVisible()
  await expect(page.locator('.blog-prose table')).toBeVisible()

  // The example in backticks has a button that says it.
  await page.getByRole('button', { name: 'Hear "I have lived here since 2020."' }).click()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __said: string[] }).__said))
    .toEqual(['I have lived here since 2020.'])

  // The questions open to their answers.
  await page.getByText('Since có đi với quá khứ đơn không?').click()
  await expect(page.getByText('Không, since đi với hiện tại hoàn thành.')).toBeVisible()

  // The public page is one tap away.
  await expect(page.getByRole('link', { name: /Open on the web/ })).toHaveAttribute(
    'href',
    `${API_URL}/blog/phan-biet-since-va-for`,
  )

  // The other language, and back.
  await page.getByRole('link', { name: 'Read in English' }).click()
  await expect(page).toHaveURL(/\/blog\/en\/since-vs-for-when-to-use-which$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Since vs for: when to use which')
  await page.getByRole('link', { name: 'Đọc bằng tiếng Việt' }).click()

  // The article's own link to the site's blog stays inside the app.
  await page.getByRole('link', { name: 'Xem thêm bài khác' }).click()
  await expect(page).toHaveURL(/\/blog\?lang=vi$/)
  await expect(page.getByTestId('blog-card')).toContainText('Phân biệt since và for')
})

test('an article taken down says so', async ({ page }) => {
  await page.goto('/blog/vi/khong-co-bai-nay')
  await expect(page.getByRole('alert')).toContainText('This article is no longer on the blog.')
  await page.getByRole('link', { name: 'All articles' }).click()
  await expect(page).toHaveURL(/\/blog\?lang=vi$/)
})

test('on a phone the blog is reached from Profile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/profile')
  await page.getByRole('link', { name: 'Read the blog' }).click()
  await expect(page).toHaveURL(/\/blog$/)
  await expect(page.getByRole('heading', { name: 'Blog', level: 1 })).toBeVisible()
})
