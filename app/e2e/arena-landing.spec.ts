import { expect, test } from '@playwright/test'
import { resetServer, signIn } from './session'

// An opening on the dashboard stays focused on the learning path. The Arena
// is still reachable on purpose, including for an account with no fighter.
test('a new learner lands on the path and can choose the Arena', async ({ page }) => {
  await resetServer(page)
  await signIn(page, 'arena-first@example.com', { nativeLanguage: null })
  await page.locator('label', { hasText: 'Tiếng Việt' }).click()
  await page.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('heading', { name: 'Lộ trình của bạn', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Luyện câu đầu tiên' })).toBeVisible()

  await page.locator('.sidebar').getByRole('link', { name: /Đấu trường/ }).click()
  await expect(page).toHaveURL(/\/arena$/)
  await expect(page.getByTestId('arena-create')).toBeVisible()
})
