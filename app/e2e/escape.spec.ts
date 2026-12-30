import { expect, test, type Page } from '@playwright/test'
import { asLearner, startFresh } from './session'

test.beforeEach(async ({ page }) => {
  await startFresh(page)
  await asLearner(page)
})

const look = (page: Page, thing: string) => page.getByTestId(`thing-${thing}`).click()
const open = (page: Page) => page.getByRole('button', { name: 'Open the lock' })

test('a room is read, unlocked thing by thing, and left', async ({ page }) => {
  await page.goto('/games')
  await page.getByTestId('game-escape').click()
  await expect(page.getByTestId('rooms-left')).toHaveText('0/12 rooms escaped')
  await page.getByTestId('room-classroom').click()
  await expect(page.getByRole('heading', { name: 'The Locked Classroom' })).toBeVisible()
  await expect(page.getByTestId('thing-note')).toHaveCount(0)

  // What is read is kept in the notebook, in English only while inside.
  await look(page, 'board')
  await expect(page.getByTestId('room-thing')).toContainText('we painted in Art')
  await look(page, 'drawer')
  await expect(page.locator('.room-notes')).toContainText('we painted in Art')
  await expect(page.getByText('Mỹ thuật')).toHaveCount(0)

  await expect(open(page)).toBeDisabled()
  await page.getByRole('button', { name: 'Tuesday' }).click()
  await open(page).click()
  await expect(page.getByRole('alert')).toContainText('Not that')
  await page.getByRole('button', { name: 'Show a hint' }).click()
  await expect(page.locator('.room-hint')).toContainText('Find that day in the timetable')
  await expect(page.getByTestId('room-progress')).toContainText('2 slips')
  await page.getByRole('button', { name: 'Wednesday' }).click()
  await open(page).click()
  await expect(page.getByTestId('lock-open')).toContainText('Wednesday')
  await page.getByTestId('lock-open').getByRole('button', { name: 'Note from the teacher' }).click()
  await expect(page.getByTestId('room-thing')).toContainText('two more than the first')

  // As it was after a reload.
  await page.reload()
  await expect(page.getByTestId('room-progress')).toContainText('1/3 locks open')
  await look(page, 'cupboard')
  await page.getByLabel('Two numbers').fill('46')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('lock-open')).toContainText('46')
  await look(page, 'door')
  await page.getByLabel('Four numbers').fill('1997')
  await open(page).click()

  const out = page.getByTestId('room-out')
  await expect(out).toContainText('You are out!')
  await expect(out).toContainText('+5 coins')
  await expect(page.getByRole('img', { name: '2 of 3 stars' })).toBeVisible()
  await look(page, 'board')
  await expect(page.getByTestId('room-thing')).toContainText('Mỹ thuật')
  await out.getByRole('link', { name: 'Next room' }).click()
  await expect(page.getByRole('heading', { name: "Grandpa's Kitchen" })).toBeVisible()
  await page.getByRole('link', { name: 'All rooms' }).click()
  await expect(page.getByTestId('rooms-left')).toHaveText('1/12 rooms escaped')
})
