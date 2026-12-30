import { expect, test, type Page } from '@playwright/test'
import { asLearner, startFresh } from './session'

test.beforeEach(async ({ page }) => {
  await startFresh(page)
  await asLearner(page)
})

const step = (page: Page) => page.getByTestId('look-step')

/** Answers what is asked, rightly or not, and goes on. */
async function answer(page: Page, right: boolean) {
  const options = step(page).locator('[data-answer]')
  const at = Number(await options.getAttribute('data-answer'))
  await options.getByRole('button').nth(right ? at : (at + 1) % (await options.getByRole('button').count())).click()
  await expect(step(page).getByRole('status')).toContainText(right ? 'Yes!' : 'Not quite.')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
}

test('a lesson is watched, answered and finished, and a mistake comes back', async ({ page }) => {
  await page.goto('/games/look/practice')
  await expect(page.getByRole('alert')).toContainText('Finish a lesson first')
  await page.goto('/games')
  await page.getByTestId('game-look').click()
  await expect(page.getByTestId('look-done')).toHaveText('0/17 lessons done')
  await page.getByTestId('look-moving').click()
  await page.getByRole('button', { name: 'Start' }).click()

  // The first action, twice, with its sentence.
  await expect(step(page)).toHaveAttribute('data-kind', 'meet')
  await expect(step(page).getByRole('img')).toHaveAccessibleName(/^The (man|woman|boy|girl) is walking\.$/)
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(step(page).locator('.look-text')).toContainText('is walking.')

  let first = true
  const kinds: Record<string, number> = {}
  while ((await step(page).count()) > 0) {
    const kind = (await step(page).getAttribute('data-kind'))!
    const bar = step(page).getByRole('progressbar')
    const at = await bar.getAttribute('aria-valuenow')
    kinds[kind] = (kinds[kind] ?? 0) + 1
    if (kind === 'pick' || kind === 'say') {
      await answer(page, !first)
      first = false
    } else await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(page.locator(`[role=progressbar][aria-valuenow="${at}"]`)).toHaveCount(0)
  }
  // Four on the way, five after, two on the story, and the one missed again.
  expect(kinds).toEqual({ meet: 9, pick: 12, say: 6, story: 6 })

  const end = page.getByTestId('look-finished')
  await expect(end).toContainText('You understood a whole story')
  await expect(end).toContainText('+5 coins')
  await expect(end).toContainText('1 question not right at the first try. What you missed is in your mistakes review.')
  await expect(end.getByRole('img', { name: '3 of 3 stars' })).toBeVisible()
  await end.getByRole('link', { name: 'Next lesson' }).click()
  await expect(page.getByRole('heading', { name: 'Breakfast Time' })).toBeVisible()
  await page.getByRole('link', { name: 'All lessons' }).click()
  await expect(page.getByTestId('look-done')).toHaveText('1/17 lessons done')

  // More questions, from what has been learnt.
  await page.getByTestId('look-practice').click()
  await page.getByRole('button', { name: 'Start' }).click()
  let asked = 0
  for (; (await step(page).count()) > 0; asked++) {
    const at = await step(page).getByRole('progressbar').getAttribute('aria-valuenow')
    await answer(page, asked > 0)
    await expect(page.locator(`[role=progressbar][aria-valuenow="${at}"]`)).toHaveCount(0)
  }
  expect(asked).toBe(16)
  await expect(end).toContainText('Round finished!')
  await expect(page.getByRole('heading', { name: 'Look at these again' })).toBeVisible()
  await end.getByRole('button', { name: 'Another round' }).click()
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible()
})
