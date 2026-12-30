import { expect, test, type Page } from '@playwright/test'
import { asLearner, startFresh } from './session'

test.beforeEach(async ({ page }) => {
  await startFresh(page)
  await asLearner(page)
})

const line = (page: Page, text: string) => page.getByTestId('case-line').filter({ hasText: text })
const clue = (page: Page, text: string) => page.getByTestId('case-clue').filter({ hasText: text })
const accuse = (page: Page) => page.getByRole('button', { name: /^Accuse/ })

test('a case is solved with the lie and the clue against it, then explained', async ({ page }) => {
  await page.goto('/games')
  await page.getByTestId('game-detective').click()
  await expect(page.getByTestId('cases-solved')).toHaveText('0/15 cases solved')
  await page.getByTestId('case-mooncakes').click()
  await expect(page.getByRole('heading', { name: 'The Missing Mooncakes' })).toBeVisible()
  await expect(accuse(page)).toBeDisabled()
  // No Vietnamese to lean on while it is open, but for the hard words.
  await expect(page.getByText('Chợ đóng cửa')).toHaveCount(0)

  await line(page, 'I went to the market').click()
  await clue(page, 'wet footprints').click()
  await accuse(page).click()
  await expect(page.getByRole('status')).toContainText('The right person')
  await expect(accuse(page)).toContainText('2 tries left')

  await clue(page, 'The market closed').click()
  await accuse(page).click()
  const closed = page.getByTestId('case-closed')
  await expect(closed).toContainText('Case solved!')
  await expect(closed).toContainText('+5 coins')
  await expect(closed).toContainText('Mai was lying')
  await expect(page.getByRole('img', { name: '2 of 3 stars' })).toBeVisible()
  await expect(clue(page, 'The market closed')).toContainText('Hôm nay chợ đóng cửa')

  await closed.getByRole('link', { name: 'Next case' }).click()
  await expect(page.getByRole('heading', { name: 'The Broken Vase' })).toBeVisible()
  await page.getByRole('link', { name: 'All cases' }).click()
  await expect(page.getByTestId('cases-solved')).toHaveText('1/15 cases solved')
  await expect(page.getByTestId('case-mooncakes').getByRole('img', { name: '2 of 3 stars' })).toBeVisible()
})

test('three misses close a case, with a hint before the last', async ({ page }) => {
  await page.goto('/games/detective/vase')
  await line(page, 'I brought some flowers').click()
  await clue(page, 'All the windows').click()
  await accuse(page).click()
  await expect(page.getByRole('status')).toContainText('This person is not lying')
  await accuse(page).click()
  await expect(page.getByRole('status')).toContainText('read what Duc says again')
  // As it was after a reload.
  await page.reload()
  await expect(accuse(page)).toContainText('1 try left')
  await line(page, 'I brought some flowers').click()
  await clue(page, 'All the windows').click()
  await accuse(page).click()
  await expect(page.getByTestId('case-closed')).toContainText('this is the truth')
  await expect(page.getByTestId('case-closed')).toContainText('Duc was lying')
})
