import { expect, test, type Page } from '@playwright/test'
import { asLearner, startFresh } from './session'

/** Trò chơi: the one-minute games. The browser under test has a voice that may
 *  say nothing, so what to catch is read from the page. */
test.beforeEach(async ({ page }) => {
  await startFresh(page)
  await asLearner(page)
})

/** Runs the clock out on a fake clock. */
const timeUp = async (page: Page) => {
  for (let i = 0; i < 6 && !(await page.getByTestId('game-done').isVisible()); i++) await page.clock.runFor(45_000)
}

test('words are caught by key and by tap, scored, paid once, and a miss is reviewed', async ({ page }) => {
  await page.clock.install()
  await page.goto('/games')
  await page.getByRole('button', { name: 'A2' }).click()
  await expect(page.getByTestId('game-catch')).toContainText('No score yet')
  await expect(page.getByTestId('game-catch')).toContainText('+5 coins today')
  await page.getByTestId('game-catch').click()
  await page.getByRole('button', { name: 'Start' }).click()

  const field = page.getByTestId('game-field')
  const lanes = field.locator('.game-lane')
  let missed = ''
  for (let i = 0; i < 7; i++) {
    const target = (await field.getAttribute('data-target')) ?? ''
    const words = await lanes.locator('.game-falling').allTextContents()
    expect(new Set(words).size).toBe(4)
    const at = words.indexOf(target)
    if (i === 5) {
      missed = target
      await lanes.nth((at + 1) % 4).click()
      await expect(page.locator('.game-ask')).toContainText(target)
    } else if (i % 2) await page.keyboard.press(String(at + 1))
    else await lanes.nth(at).click()
    await expect(page.getByTestId('game-score')).toHaveText(['10', '20', '30', '50', '70', '70', '80'][i])
    await page.clock.runFor(2100)
    await expect(field).not.toHaveAttribute('data-target', target)
  }
  // Nothing more is caught: the words land, and the minute ends.
  await timeUp(page)
  const done = page.getByTestId('game-done')
  await expect(done).toContainText('80 points')
  await expect(done).toContainText('+5 coins')
  await expect(done).toContainText('96 points on the weekly board')
  await expect(done).toContainText('best run 5')
  await expect(done.locator('.game-missed')).toContainText(missed)

  await done.getByRole('link', { name: 'Another game' }).click()
  await page.getByRole('button', { name: 'A2' }).click()
  await expect(page.getByTestId('game-catch')).toContainText('Best: 80')
  await expect(page.getByTestId('game-catch')).toContainText('Coins earned today')
  // 80 at A2 is 96 on the week's board.
  const row = page.getByTestId('games-board').getByRole('listitem')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('(You)')
  await expect(row).toContainText('1/6 games')
  await expect(row).toContainText('96')
})

test('a sentence is built in order, and lost on the second slip', async ({ page }) => {
  await page.goto('/games/build?level=A1')
  await page.getByRole('button', { name: 'Start' }).click()
  const game = page.getByTestId('game-build')
  const open = (w: string) => game.locator('.game-tile:not([disabled])').getByText(w, { exact: true }).first()

  const first = (await game.getAttribute('data-sentence')) ?? ''
  for (const w of first.split(/\s+/)) await open(w).click()
  await expect(page.locator('.game-line')).toHaveAttribute('data-state', 'right')
  await expect(page.getByTestId('game-score')).toHaveText('10')

  await expect(game).not.toHaveAttribute('data-sentence', first)
  const second = (await game.getAttribute('data-sentence')) ?? ''
  const wrong = second.split(/\s+/).find((w) => w !== second.split(/\s+/)[0]) ?? ''
  await open(wrong).click()
  await expect(game.getByRole('status')).toContainText('One more slip')
  await open(wrong).click()
  await expect(page.locator('.game-line')).toHaveText(second)
  await expect(page.locator('.game-line')).toHaveAttribute('data-state', 'wrong')
  await expect(page.getByTestId('game-score')).toHaveText('10')
})

test('words are matched with their meanings, board after board', async ({ page }) => {
  await page.goto('/games/match?level=B1')
  await page.getByRole('button', { name: 'Start' }).click()
  const en = page.getByTestId('match-en').getByRole('button')
  const vi = page.getByTestId('match-vi')
  const ids = await en.evaluateAll((all) => all.map((b) => b.getAttribute('data-pair') ?? ''))
  expect(ids).toHaveLength(5)
  const tap = async (word: string, meaning: string) => {
    await page.getByTestId('match-en').locator(`[data-pair="${word}"]`).click()
    await vi.locator(`[data-pair="${meaning}"]`).click()
  }
  // Paired wrong, a word can still be paired, for nothing.
  await tap(ids[0], ids[1])
  await tap(ids[0], ids[0])
  await expect(page.getByTestId('game-score')).toHaveText('0')
  for (const id of ids.slice(1)) await tap(id, id)
  await expect(page.getByTestId('game-score')).toHaveText('50')
  await expect(en.first()).not.toHaveAttribute('data-pair', ids[0])
  await expect(vi.locator('button:not([disabled])')).toHaveCount(5)
})

test('the wrong word is hunted, put right, and explained', async ({ page }) => {
  await page.clock.install()
  await page.goto('/games')
  await page.getByRole('button', { name: 'B1' }).click()
  await page.getByTestId('game-hunt').click()
  await page.getByRole('button', { name: 'Start' }).click()
  const field = page.getByTestId('game-hunt')
  const words = field.locator('.game-word')
  const at = async () => Number(await field.getAttribute('data-at'))

  // The words never stand still, which a click here would wait for.
  const first = (await field.getAttribute('data-line')) ?? ''
  await words.nth(await at()).dispatchEvent('click')
  await expect(page.getByTestId('game-score')).toHaveText('10')
  await expect(field.locator('ins')).toHaveCount(1)
  await expect(page.locator('.game-why')).not.toContainText('Which word is wrong?')
  await page.clock.runFor(2000)
  await expect(field).not.toHaveAttribute('data-line', first)

  const total = await words.count()
  await words.nth(((await at()) + 1) % total).dispatchEvent('click')
  await expect(page.getByTestId('game-score')).toHaveText('10')
  const why = (await page.locator('.game-why').textContent()) ?? ''
  // Nothing more is found: the sentences land, and the time ends.
  await timeUp(page)
  const done = page.getByTestId('game-done')
  await expect(done).toContainText('10 points')
  await expect(done.locator('.game-missed')).toContainText(why)
  await page.goto('/review')
  await page.getByRole('tab', { name: 'All mistakes' }).click()
  await expect(page.locator('.review-detail').filter({ hasText: why }).first()).toBeVisible()
})

test('orders are heard, made up and served, and one got wrong is shown', async ({ page }) => {
  await page.clock.install()
  await page.goto('/games/cafe?level=B2')
  await page.getByRole('button', { name: 'Start' }).click()
  const cafe = page.getByTestId('game-cafe')
  const serve = page.getByRole('button', { name: 'Serve' })
  const ticket = async () => JSON.parse((await cafe.getAttribute('data-ticket')) ?? '{}') as Record<string, string>
  const labels: Record<string, string> = { '0': 'no sugar', '1': '1 sugar', '2': '2 sugars', here: 'for here', away: 'take away' }
  const fill = async (order: Record<string, string>) => {
    for (const [field, id] of Object.entries(order))
      await cafe.locator(`[data-field=${field}]`).getByRole('button', { name: labels[id] ?? id, exact: true }).click()
  }

  await expect(serve).toBeDisabled()
  await fill(await ticket())
  await serve.click()
  await expect(page.getByTestId('game-score')).toHaveText('10')
  await expect(cafe).toContainText('A happy customer')
  await page.clock.runFor(1600)
  await expect(cafe).toHaveAttribute('data-order', 'o2')

  const order = await ticket()
  await fill({ ...order, place: order.place === 'here' ? 'away' : 'here' })
  await serve.click()
  await expect(page.getByTestId('game-score')).toHaveText('10')
  await expect(cafe.locator('[data-field=place] [data-state=wrong]')).toHaveCount(1)
  const say = (await cafe.locator('.cafe-says p').first().textContent()) ?? ''
  expect(say).toContain(order.drink)
  // Nobody else is served: they leave, and the time ends.
  await timeUp(page)
  const done = page.getByTestId('game-done')
  await expect(done).toContainText('10 points')
  await expect(done.locator('.game-missed')).toContainText(say)
  await expect(done).not.toContainText('Review mistakes')
})

test('a word is told from the ones like it, and one heard wrong is explained', async ({ page }) => {
  await page.clock.install()
  await page.goto('/games/ear?level=B1')
  await page.getByRole('button', { name: 'Start' }).click()
  const ear = page.getByTestId('game-ear')
  const tiles = ear.locator('.game-tile')
  const words = () => tiles.locator('strong').allTextContents()
  await expect(tiles).toHaveCount(3)

  const first = (await ear.getAttribute('data-word')) ?? ''
  await expect(ear).not.toContainText('/')
  await page.keyboard.press(String((await words()).indexOf(first) + 1))
  await expect(page.getByTestId('game-score')).toHaveText('10')
  await expect(tiles.first()).toContainText('/')
  await page.clock.runFor(1000)
  await expect(ear.getByRole('status')).toBeEmpty()

  const second = (await ear.getAttribute('data-word')) ?? ''
  await tiles.nth(((await words()).indexOf(second) + 1) % 3).click()
  await expect(page.getByTestId('game-score')).toHaveText('10')
  await expect(ear.getByRole('status')).toContainText(`It was “${second}”.`)
  await expect(ear.locator('[data-state=right]')).toContainText(second)
  await timeUp(page)
  const done = page.getByTestId('game-done')
  await expect(done).toContainText('10 points')
  await expect(done.locator('.ear-missed')).toHaveCount(1)
  await expect(done.locator('.ear-missed strong')).toHaveText(second)
  await page.goto('/review')
  await page.getByRole('tab', { name: 'All mistakes' }).click()
  await expect(page.locator('.review-detail').filter({ hasText: `/ = ${second}` })).toBeVisible()
})

test('there is no such game as chess', async ({ page }) => {
  await page.goto('/games/chess')
  await expect(page.getByRole('alert')).toHaveText('There is no such game.')
})

test('the day has three quests, whose coins are taken once', async ({ page }) => {
  await page.goto('/games')
  const quests = page.getByTestId('game-quests')
  await expect(quests.locator('.arena-quest')).toHaveCount(3)
  await expect(quests).toContainText('0 of 3 done')
  await expect(quests.getByRole('button', { name: 'Claim' }).first()).toBeDisabled()

  // Which three come up is the day's: one done and one not, to take from.
  const day = (claimed: boolean) => ({
    quests: [
      { kind: 'hunt', target: 5, progress: 5, done: true, claimed, coins: 10 },
      { kind: 'room', target: 1, progress: 0, done: false, claimed: false, coins: 10 },
    ],
    chest: { ready: false, claimed: false, coins: 20 },
  })
  await page.route('**/api/games/quests', (r) => r.fulfill({ json: day(false) }))
  await page.route('**/api/games/quests/claim', (r) => {
    expect(r.request().postDataJSON()).toEqual({ quest: 'hunt' })
    return r.fulfill({ json: day(true) })
  })
  await page.reload()
  await quests.getByRole('listitem').filter({ hasText: 'find 5 mistakes' }).getByRole('button', { name: 'Claim' }).click()
  await expect(page.getByText('+10 coins!')).toBeVisible()
  await expect(quests.getByRole('listitem').first()).toContainText('Claimed')
  await expect(quests.getByRole('button', { name: 'Open' })).toBeDisabled()
})
