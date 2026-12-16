import { expect, test } from '@playwright/test'
import { PORTRAIT_CLIP } from './fixtures'
import { asLearner, resetServer } from './session'
import { publishVideoLesson } from './seed'

/**
 * The everyday-conversation videos: made for a phone, so upright, and cut from
 * a script, so each line carries its Vietnamese meaning. The script cut itself
 * is the importer's (Go tests); this is what a learner sees of it.
 */
const LINE = (n: number) => `Can I have an iced latte ${n}`
const MEANING = (n: number) => `Cho mình một ly latte đá ${n}`

test.beforeEach(async ({ page }) => {
  // Waits on the cutter's ffmpeg, as every video test does.
  test.setTimeout(180_000)
  await resetServer(page)
  await publishVideoLesson(page, LINE, 'Giao tiếp - Quán cà phê', { video: PORTRAIT_CLIP, meaning: MEANING })
  await asLearner(page)
})

test('an upright clip plays in an upright frame, its meaning a tap away', async ({ page }) => {
  await page.goto('/library')
  await page.getByLabel('Search the library').fill(LINE(1))
  await page.getByRole('button', { name: 'Practice', exact: true }).first().click()
  await page.waitForURL('**/practice')

  const frame = page.locator('.practice-video')
  await expect(frame).toHaveAttribute('data-portrait', 'true', { timeout: 20_000 })
  const box = await frame.boundingBox()
  expect(box && box.height > box.width).toBe(true)

  // Hidden until asked for, so the line can be tried first.
  await expect(page.getByTestId('line-meaning')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show the meaning' }).click()
  await expect(page.getByTestId('line-meaning')).toHaveText(MEANING(1))

  // Remembered on this device.
  await page.reload()
  await expect(page.getByTestId('line-meaning')).toHaveText(MEANING(1))
  await page.getByRole('button', { name: 'Hide the meaning' }).click()
  await expect(page.getByTestId('line-meaning')).toHaveCount(0)
})
