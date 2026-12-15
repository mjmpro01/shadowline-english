import { expect, test } from '@playwright/test'
import { resetServer, signIn } from './session'

// The day's first open of the app goes to the Arena, a new learner to the
// fighter creator; every later open that day lands on the Dashboard.
test('the first open of the day lands in the Arena, the next ones on the Dashboard', async ({ page }) => {
  await resetServer(page)
  await signIn(page, 'arena-first@example.com', { arenaLanding: true, nativeLanguage: null })
  // A new account answers its native language first, then the app opens.
  await page.locator('label', { hasText: 'Tiếng Việt' }).click()
  await page.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(page).toHaveURL(/\/arena$/)
  await expect(page.getByTestId('arena-create')).toBeVisible()

  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: 'Lộ trình của bạn', level: 1 })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Lộ trình của bạn', level: 1 })).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard$/)
})
