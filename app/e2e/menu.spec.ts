import { expect, test } from '@playwright/test'
import { asLearner, startFresh } from './session'

/**
 * The adventure menu: a plank per place you can go, and one of them lit.
 *
 * The chrome around it — the tree, the ropes, the fireflies — is decoration and
 * is not tested. What is tested is what a learner can act on: which plank says
 * where they are, that collapsing keeps every place reachable, and that the
 * collapsed rail still names the one they are on.
 */
test.beforeEach(async ({ page }) => {
  await startFresh(page)
  await asLearner(page)
})

test('a plank per place, and the one you are on is lit', async ({ page }) => {
  await page.goto('/library')

  const planks = page.locator('.menu-plank')
  // Dashboard, Shadowing, Dictation, Dialogues, Vocabulary, TOEIC,
  // Progress, Games, Arena, Guide, Blog, Profile.
  await expect(planks).toHaveCount(12)
  await expect(planks.filter({ hasText: 'Shadowing' })).toHaveAttribute('aria-current', 'page')
  await expect(planks.filter({ hasText: 'Shadowing' }).getByText('HERE')).toBeVisible()

  // Only one of them.
  await expect(page.locator('.menu-plank[aria-current="page"]')).toHaveCount(1)

  await page.goto('/progress')
  await expect(planks.filter({ hasText: 'Progress' })).toHaveAttribute('aria-current', 'page')
})

test('collapsing keeps every place reachable', async ({ page }) => {
  await page.goto('/library')
  await page.getByTitle('Collapse the menu').click()

  // The labels stay in the document — a screen reader should still hear them,
  // and they are what the rail shows when you point at a plank — but none of
  // them is on screen unasked.
  const vocabulary = page.locator('.menu-plank').filter({ hasText: 'Vocabulary' })
  await expect(vocabulary).toBeVisible()
  await expect(vocabulary.locator('.menu-plank-label')).toHaveCSS('opacity', '0')
  await vocabulary.hover()
  await expect(vocabulary.locator('.menu-plank-label')).toHaveCSS('opacity', '1')

  // The one you are on names itself without being pointed at.
  await expect(page.locator('.menu-plank[aria-current="page"] .menu-plank-label')).toHaveCSS(
    'opacity',
    '1',
  )

  await vocabulary.click()
  await page.waitForURL('**/vocabulary')
  await expect(page.getByRole('heading', { name: 'Vocabulary' })).toBeVisible()

  await page.getByTitle('Expand the menu').click()
  await expect(page.locator('.menu-plank').filter({ hasText: 'Progress' })).toHaveCSS(
    'opacity',
    '1',
  )
  await expect(
    page.locator('.menu-plank').filter({ hasText: 'Progress' }).locator('.menu-plank-label'),
  ).toBeInViewport()
})

test('the phone gets the same menu lying down', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 })
  await page.goto('/library')

  await expect(page.locator('.sidebar')).toBeHidden()
  const tabs = page.locator('.tabbar-link')
  await expect(tabs).toHaveCount(7)
  // "Shadowing" is cut short on a narrow phone; the tab says "Shadow".
  await expect(tabs.filter({ hasText: 'Shadow' })).toHaveAttribute('aria-current', 'page')

  // TOEIC and the Arena have their own tabs.
  await tabs.filter({ hasText: 'TOEIC' }).click()
  await expect(page).toHaveURL(/\/toeic$/)
  await expect(tabs.filter({ hasText: 'TOEIC' })).toHaveAttribute('aria-current', 'page')
  await tabs.filter({ hasText: 'Arena' }).click()
  await expect(page).toHaveURL(/\/arena$/)
  await expect(tabs.filter({ hasText: 'Arena' })).toHaveAttribute('aria-current', 'page')
})

// Each name whole, on the narrow phones too: at 12px "Vocabulary" was wider
// than its plank on a 360px screen and lost a letter at either end. Measured
// in the fallback font, which is wider than the app's own.
for (const width of [320, 360, 390]) {
  test(`every tab's name fits on a ${width}px phone, in either language`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 })
    const cut = () =>
      page
        .locator('.tabbar-label')
        .evaluateAll((labels) => labels.filter((l) => l.scrollWidth > l.clientWidth).map((l) => l.textContent))

    await page.goto('/dashboard')
    await expect(page.locator('.tabbar-label')).toHaveCount(7)
    expect(await cut()).toEqual([])

    await page.goto('/profile')
    await page.getByRole('button', { name: 'Tiếng Việt' }).click()
    await expect(page.locator('.tabbar-label').first()).toHaveText('Lộ trình')
    expect(await cut()).toEqual([])
  })
}
