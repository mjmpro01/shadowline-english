import { expect, test } from '@playwright/test'
import { API_URL } from '../environment'
import { asAdmin, asLearner, resetServer } from '../session'

// Which parts of the app learners use: a learner goes about the app, and the
// console says what they opened and what they did.
test('the features page tells what is used from what is only opened', async ({ page }) => {
  await resetServer(page)
  await asLearner(page)
  // Each arrival is counted by the screen itself.
  const counted = (feature: string) =>
    page.waitForResponse((r) => r.url().endsWith('/api/opened') && r.request().postData()?.includes(`"${feature}"`) === true && r.ok())
  await Promise.all([counted('writing'), page.goto('/writing')])
  await Promise.all([counted('guide'), page.goto('/guide')])
  await Promise.all([counted('phrasebook'), page.goto('/dialogues/phrasebook')])
  const kept = await page.request.post(`${API_URL}/api/phrasebook`, { data: { phrase: "It's on me", situation: 'Paying' } })
  expect(kept.ok()).toBe(true)

  await asAdmin(page)
  await page.goto('/admin/features')
  await expect(page.getByRole('heading', { name: 'Features', exact: true })).toBeVisible()
  await expect(page.locator('[data-tile="active"] .growth-tile-value')).toHaveText('1')

  const row = (key: string) => page.locator(`tr[data-feature="${key}"]`)
  await expect(row('phrasebook')).toContainText('1 · 100%')
  await expect(row('guide')).toContainText('1 · 100%')
  await expect(row('writing')).toContainText('Opened, not used')
  await expect(row('dub')).toContainText('Nobody')

  await page.locator('label.seg-opt', { hasText: 'Opened, not used' }).click()
  await expect(row('writing')).toBeVisible()
  await expect(row('phrasebook')).toHaveCount(0)
  await page.locator('label.seg-opt', { hasText: '90 days' }).click()
  await expect(row('writing')).toBeVisible()
})
