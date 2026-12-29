import { expect, test } from '@playwright/test'
import { API_URL } from './environment'
import { asLearner, signIn, startFresh } from './session'

test.beforeEach(async ({ page }) => {
  await startFresh(page)
})

// A fighter starts as one of the free characters; practice pays coins; coins
// unlock another character, who is played from then on, also after a reload.
test('a street kid practises, unlocks the fisherman, and plays him', async ({ page }) => {
  await asLearner(page)
  await page.goto('/arena')
  const create = page.getByTestId('arena-create')
  await expect(create.getByRole('heading', { name: 'Create your fighter' })).toBeVisible()
  await expect(create.getByText(/two free characters/)).toBeVisible()
  await create.getByLabel('Fighter name').fill('Minh')
  await create.getByRole('radio', { name: 'Street Kid' }).check()
  await expect(create.getByText('Skill: Steady Aim')).toBeVisible()
  await create.getByRole('button', { name: 'Enter the Arena' }).click()

  const arena = page.getByTestId('arena')
  // Fighting comes first: the fighter at a glance above the tower.
  await expect(arena.getByRole('tab', { name: 'Fight' })).toHaveAttribute('aria-selected', 'true')
  await expect(arena.getByRole('img', { name: 'Minh' })).toHaveAttribute('data-character', 'street_kid')
  await expect(arena.getByRole('listitem', { name: 'Floor 1: Porter' })).toBeVisible()
  // The characters have their own page, kept across a reload.
  await arena.getByRole('tab', { name: 'Characters' }).click()
  await expect(page).toHaveURL(/tab=characters/)
  await expect(arena.getByRole('heading', { name: 'Minh' })).toBeVisible()
  await expect(arena.getByText('Level 1', { exact: true })).toBeVisible()
  await expect(arena.getByRole('img', { name: 'Minh' })).toHaveAttribute('data-character', 'street_kid')
  await expect(arena.getByTestId('coins')).toHaveText('0 coins')
  await expect(arena.getByText('2 of 24 unlocked')).toBeVisible()

  // Too poor for anything yet: each character says how far off.
  const fisherman = arena.getByRole('article', { name: 'Fisherman' })
  await expect(fisherman.getByRole('button', { name: /Unlock · 150/ })).toBeDisabled()
  await expect(fisherman).toContainText('150 more coins')
  await expect(fisherman).toContainText('Skill: Wave Slam')

  // Practice pays; from a known purse, then.
  const logged = await page.request.post(`${API_URL}/api/test/activity`, { data: { kind: 'take', times: 30 } })
  expect(logged.ok()).toBeTruthy()
  await page.reload()
  await expect(page.getByTestId('coins')).not.toHaveText('0 coins')
  await page.request.post(`${API_URL}/api/test/coins`, { data: { coins: 200 } })
  await page.reload()
  await expect(page.getByTestId('coins')).toHaveText('200 coins')
  const fishermanAgain = page.getByRole('article', { name: 'Fisherman' })
  await fishermanAgain.getByRole('button', { name: /Unlock · 150/ }).click()
  // The moment it is theirs: a celebration, to play it at once or later.
  const unlocked = page.getByRole('dialog', { name: 'Fisherman unlocked!' })
  await expect(unlocked).toBeVisible()
  await unlocked.getByRole('button', { name: 'Later' }).click()
  await expect(unlocked).toHaveCount(0)
  await expect(page.getByTestId('arena').getByRole('status')).toHaveText('Fisherman unlocked.')
  await expect(page.getByTestId('coins')).toHaveText('50 coins')
  await fishermanAgain.getByRole('button', { name: 'Play' }).click()
  await expect(fishermanAgain).toContainText('Playing')
  await expect(page.getByRole('img', { name: 'Minh' })).toHaveAttribute('data-character', 'fisherman')

  await page.reload()
  await expect(page.getByRole('img', { name: 'Minh' })).toHaveAttribute('data-character', 'fisherman')
  await expect(page.getByText('3 of 24 unlocked')).toBeVisible()
})

test('a rich fighter unlocks a legend, who hits harder, and the name can change', async ({ page }) => {
  await asLearner(page)
  await page.goto('/arena')
  await page.getByLabel('Fighter name').fill('An')
  await page.getByRole('button', { name: 'Enter the Arena' }).click()
  await expect(page.getByTestId('arena')).toBeVisible()
  const set = await page.request.post(`${API_URL}/api/test/coins`, { data: { coins: 4500 } })
  expect(set.ok()).toBeTruthy()
  await page.reload()

  await page.getByRole('tab', { name: 'Characters' }).click()
  await page.getByRole('tab', { name: 'Legendary' }).click()
  const monk = page.getByRole('article', { name: 'Thunder Monk' })
  await monk.getByRole('button', { name: /Unlock · 4000/ }).click()
  await expect(page.getByTestId('coins')).toHaveText('500 coins')
  await page.getByRole('dialog', { name: 'Thunder Monk unlocked!' }).getByRole('button', { name: 'Play now' }).click()
  await expect(monk).toContainText('Playing')
  // Level 1's 4 attack, and a legend's 6 more.
  await expect(page.locator('.arena-stats div', { hasText: 'Attack' }).locator('dd')).toHaveText('10')
  await expect(page.getByTestId('arena')).toContainText('Skill: Thunder Staff')

  await page.getByRole('button', { name: 'Rename' }).click()
  await page.getByLabel('Fighter name').fill('An the Brave')
  await page.getByRole('button', { name: 'Save name' }).click()
  await expect(page.getByRole('heading', { name: 'An the Brave' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'An the Brave' })).toHaveAttribute('data-character', 'thunder_monk')
})

async function beggar(page: import('@playwright/test').Page, name = 'Minh') {
  await asLearner(page)
  await page.goto('/arena')
  await page.getByLabel('Fighter name').fill(name)
  await page.getByRole('button', { name: 'Enter the Arena' }).click()
  await expect(page.getByTestId('arena')).toBeVisible()
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Answers the question on screen, rightly or not, once it is the server's. */
async function answer(page: import('@playwright/test').Page, right: boolean): Promise<boolean> {
  const res = await page.request.get(`${API_URL}/api/arena/duel`)
  const { duel } = (await res.json()) as { duel: { turn: number; kind: string } | null }
  if (!duel) return false
  const round = duel.kind === 'boss' ? `Question ${duel.turn}/10` : `Round ${duel.turn}`
  await expect(page.getByText(round, { exact: true })).toBeVisible()
  const options = page.locator('.duel-option')
  const tiles = page.locator('.duel-tile')
  // The last answer may still be landing: wait for the next question, or the end.
  const ended = page.locator('.duel-outcome')
  await expect(options.or(tiles).first().and(page.locator(':enabled')).or(ended)).toBeVisible()
  if (await ended.isVisible()) return false
  const key = (await (await page.request.get(`${API_URL}/api/test/arena/duel/answer`)).json()) as { answer: string }
  if (await tiles.first().isVisible()) {
    // A word to spell: typed letter by letter.
    await page.keyboard.type(right ? key.answer : [...key.answer].reverse().join(''))
    return true
  }
  const match = options.filter({ hasText: new RegExp(`^\\d${escape(key.answer)}$`) })
  if (right) await match.click()
  else await options.filter({ hasNotText: new RegExp(`^\\d${escape(key.answer)}$`) }).first().click()
  return true
}

// The tower's first floor, beaten with right answers: coins, experience, the
// next floor open; and a duel survives a reload on the way.
test('a beggar climbs the first floor of the tower', async ({ page }) => {
  await beggar(page)
  const floor1 = page.getByRole('listitem', { name: 'Floor 1: Porter' })
  await expect(page.getByTestId('energy')).toHaveText('Energy 5/5')
  await expect(page.getByRole('listitem', { name: 'Floor 2: Fisherman' })).toContainText('Beat the floor below first')
  await floor1.getByRole('button', { name: 'Fight' }).click()
  await page.waitForURL('**/arena/duel')
  const duel = page.getByTestId('duel')
  await expect(duel.getByRole('meter', { name: 'Porter' })).toBeVisible()
  // Floors 1–5 are fought in the riverside market, drawn behind the fighters.
  const stage = duel.locator('.duel-stage')
  await expect(stage).toHaveAttribute('data-stage', 'market')
  await expect(stage).toHaveAttribute('data-art', '')
  expect(await stage.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('stages/market.png')

  await answer(page, true)
  await page.reload()
  await expect(page.getByTestId('duel').getByText('Round 2', { exact: true })).toBeVisible()

  for (let i = 0; i < 30; i++) {
    if (await page.getByRole('heading', { name: 'You win!' }).isVisible()) break
    if (!(await answer(page, true))) break
  }
  const outcome = page.getByRole('region', { name: 'You win!' })
  await expect(outcome).toBeVisible()
  await expect(outcome).toContainText('+32 coins')
  await expect(outcome).toContainText('First win on this floor')
  await expect(outcome).toContainText('+20 XP')

  await outcome.getByRole('link', { name: 'Back to the Arena' }).click()
  await expect(page.getByRole('listitem', { name: 'Floor 1: Porter' })).toContainText('Beaten')
  await expect(page.getByRole('listitem', { name: 'Floor 2: Fisherman' }).getByRole('button', { name: 'Fight' })).toBeVisible()
  await expect(page.getByTestId('energy')).toHaveText('Energy 4/5')
})

test('wrong answers end in a knock-out, and no energy means no duel', async ({ page }) => {
  await beggar(page, 'An')
  await page.getByRole('listitem', { name: 'Floor 1: Porter' }).getByRole('button', { name: 'Fight' }).click()
  await page.waitForURL('**/arena/duel')
  for (let i = 0; i < 30; i++) {
    if (await page.getByRole('heading', { name: 'Knocked out' }).isVisible()) break
    if (!(await answer(page, false))) break
  }
  await expect(page.getByRole('region', { name: 'Knocked out' })).toContainText('Nothing is lost but the energy')

  await page.request.post(`${API_URL}/api/test/arena/energy`, { data: { energy: 0 } })
  await page.goto('/arena')
  await expect(page.getByTestId('energy')).toHaveText('Energy 0/5')
  await expect(page.getByText('No energy left — practise to earn more.')).toBeVisible()
  await expect(page.getByRole('listitem', { name: 'Floor 1: Porter' }).getByRole('button', { name: 'Fight' })).toBeDisabled()
})

// Another learner's fighter as a shadow: offered as a rival, fought and beaten,
// the rating up, and a win on this week's Arena board; the sound switch kept.
test('a learner beats another learner’s shadow and climbs the Arena board', async ({ page, browser }) => {
  const other = await browser.newContext()
  const rivalPage = await other.newPage()
  await signIn(rivalPage, 'rival@example.com')
  const made = await rivalPage.request.post(`${API_URL}/api/arena/fighter`, {
    data: { name: 'Lan', character: 'street_kid' },
  })
  expect(made.ok()).toBeTruthy()
  await other.close()

  await beggar(page)
  await expect(page.getByTestId('rating')).toHaveText('Rating 1000')
  const lan = page.getByRole('listitem', { name: 'Lan' })
  await expect(lan).toContainText('Level 1')
  await expect(page.getByText('Sparring').first()).toBeVisible()
  await page.getByRole('tab', { name: 'Rankings' }).click()
  await expect(page.getByText('Nobody has won a duel this week yet — be the first.')).toBeVisible()
  await page.getByRole('tab', { name: 'Fight' }).click()

  await lan.getByRole('button', { name: 'Fight' }).click()
  await page.waitForURL('**/arena/duel')
  await expect(page.getByRole('meter', { name: 'Lan’s shadow' })).toBeVisible()
  // Duels against other learners are fought in the ring.
  await expect(page.locator('.duel-stage')).toHaveAttribute('data-stage', 'arena')
  await expect(page.locator('.duel-stage')).toHaveAttribute('data-art', '')

  const sound = page.getByRole('button', { name: 'Sound on' })
  await sound.click()
  await expect(page.getByRole('button', { name: 'Sound off' })).toHaveAttribute('aria-pressed', 'false')

  for (let i = 0; i < 30; i++) {
    if (await page.getByRole('heading', { name: 'You win!' }).isVisible()) break
    if (!(await answer(page, true))) break
  }
  const outcome = page.getByRole('region', { name: 'You win!' })
  await expect(outcome).toContainText('Rating +16')
  await expect(outcome).toContainText('+15 coins')
  // Kept for the next duel: the switch is remembered by this browser.
  expect(await page.evaluate(() => localStorage.getItem('shadowline.arena.sound'))).toBe('off')

  await page.goto('/arena')
  await expect(page.getByTestId('rating')).toHaveText('Rating 1016')
  // Fought today: Lan is not offered again until tomorrow.
  await expect(page.getByRole('listitem', { name: 'Lan' })).toHaveCount(0)
  await page.getByRole('tab', { name: 'Rankings' }).click()
  const board = page.getByRole('region', { name: 'This week in the Arena' })
  await expect(board.getByRole('listitem')).toHaveCount(1)
  await expect(board).toContainText('1 win')
  await expect(board).toContainText('3 points')
})

// Four right answers fill the rage: the beggar's own skill then fires by
// itself on the next right answer, and plays as his. No button to press.
test('a full rage unleashes the character’s own skill by itself', async ({ page }) => {
  await beggar(page, 'Bao')
  await page.getByRole('listitem', { name: 'Floor 1: Porter' }).getByRole('button', { name: 'Fight' }).click()
  await page.waitForURL('**/arena/duel')
  const ready = page.getByTestId('ready')
  await expect(ready).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Desperate Fist/ })).toHaveCount(0)
  for (let i = 0; i < 4; i++) await answer(page, true)
  // The rage is full, but the fifth turn is the porter's big attack: the
  // skill waits for the turn after.
  await expect(page.getByText('⚠ A big attack is coming — answer right to block it!')).toBeVisible()
  await expect(ready).toContainText('block this big attack first')
  // Missed: the hit lands, but the rage is kept (and the streak is broken,
  // so the ultimate a streak of five brings does not come first).
  await answer(page, false)
  await expect(ready).toHaveText('🔥 Rage full — your next right answer unleashes Desperate Fist!')
  await answer(page, true)
  await expect(page.getByRole('img', { name: 'Bao' })).toHaveAttribute('data-skill', 'crit')
  // It flies across and lands on the porter.
  await expect(page.locator('.duel-stage .fx[data-fx="crit"][data-from="me"]')).toHaveCount(1)
  await expect(page.getByRole('status').filter({ hasText: 'Desperate Fist!' })).toBeVisible()
})

// A character up close before buying: their moves, what they would change,
// and how far off they are.
test('a character can be previewed, with what it would change', async ({ page }) => {
  await beggar(page, 'Chi')
  await page.getByRole('tab', { name: 'Characters' }).click()
  const fisherman = page.getByRole('article', { name: 'Fisherman' })
  await expect(fisherman).toContainText('days of practice')
  await fisherman.getByRole('button', { name: 'See', exact: true }).click()
  const preview = page.getByRole('dialog', { name: 'Fisherman' })
  await expect(preview).toBeVisible()
  await expect(preview.getByRole('group', { name: 'Moves' }).getByRole('button')).toHaveCount(5)
  await preview.getByRole('button', { name: 'Skill' }).click()
  await expect(preview.getByRole('img', { name: 'Fisherman' })).toHaveAttribute('data-animation', 'special')
  await expect(preview).toContainText('Attack')
  await expect(preview.getByRole('button', { name: /Unlock · 150/ })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(preview).toHaveCount(0)
})

// Right, but late: the blow is weaker, and the opponent hits back.
test('a late right answer is hit back', async ({ page }) => {
  await beggar(page, 'Dung')
  await page.getByRole('listitem', { name: 'Floor 1: Porter' }).getByRole('button', { name: 'Fight' }).click()
  await page.waitForURL('**/arena/duel')
  await expect(page.locator('.duel-option').first()).toBeEnabled()
  const res = await page.request.get(`${API_URL}/api/arena/duel`)
  const { duel } = (await res.json()) as { duel: { seconds: number } }
  await page.waitForTimeout(duel.seconds * 800)
  await answer(page, true)
  const verdict = page.getByRole('status').filter({ hasText: /Slow ×/ })
  await expect(verdict).toBeVisible()
  await expect(verdict).toContainText('Hit back −')
})

// Fought up close: a right answer dashes in, lands a string of blows with a
// combo counter, and both fighters are back on their marks for the next question.
test('a right answer dashes in and lands a combo', async ({ page }) => {
  await beggar(page, 'Giang')
  await page.getByRole('listitem', { name: 'Floor 1: Porter' }).getByRole('button', { name: 'Fight' }).click()
  await page.waitForURL('**/arena/duel')
  const stage = page.locator('.duel-stage')
  const me = page.locator('.duel-fighter[data-side="me"]')
  await expect(me).toHaveAttribute('data-at', 'home')
  await answer(page, true)
  await expect(stage).toHaveAttribute('data-choreo', /^(light|heavy)$/)
  await expect(me).toHaveAttribute('data-at', 'close')
  await expect(page.getByTestId('combo-hits')).toContainText('HITS')
  // Back on their marks, and the next question.
  await expect(stage).not.toHaveAttribute('data-choreo', /.+/)
  await expect(me).toHaveAttribute('data-at', 'home')
  await expect(page.locator('.duel-fighter[data-side="opp"]')).toHaveAttribute('data-at', 'home')
  await expect(page.getByText('Round 2', { exact: true })).toBeVisible()
  // The recorded sounds the manifest lists are there to be played.
  const sound = await page.request.get('/arena/sfx/crit.mp3')
  expect(sound.status()).toBe(200)
  expect(sound.headers()['content-type']).toContain('audio')
})

// The Arena's day: a check-in that pays, and quests that count the day's duels.
test('a day in the Arena: check in, then quests count a won duel', async ({ page }) => {
  await beggar(page, 'Dao')
  const daily = page.getByTestId('arena-daily')
  await expect(daily.getByRole('heading', { name: 'Today in the Arena' })).toBeVisible()
  await expect(page.locator('.nav-dot').first()).toBeVisible()
  await expect(daily.locator('.arena-quest')).toHaveCount(3)
  await expect(daily.locator('.arena-checkin-day')).toHaveCount(7)

  await daily.getByRole('button', { name: 'Check in · +20 coins' }).click()
  await expect(page.getByTestId('coins')).toHaveText('20 coins')
  await expect(daily.getByRole('button', { name: /Check in/ })).toHaveCount(0)
  await expect(daily.getByText('1 days in a row')).toBeVisible()
  await expect(daily.locator('.arena-checkin-day[data-state="taken"]')).toHaveCount(1)
  // Nothing else is waiting yet: the menu's dot goes.
  await expect(page.locator('.nav-dot')).toHaveCount(0)

  // A duel won, fast and right: at least one of the day's quests moves.
  await page.getByRole('listitem', { name: 'Floor 1: Porter' }).getByRole('button', { name: 'Fight' }).click()
  await page.waitForURL('**/arena/duel')
  for (let i = 0; i < 30; i++) {
    if (await page.getByRole('heading', { name: 'You win!' }).isVisible()) break
    if (!(await answer(page, true))) break
  }
  await page.getByRole('region', { name: 'You win!' }).getByRole('link', { name: 'Back to the Arena' }).click()
  const quests = page.getByTestId('arena-daily').locator('.arena-quest .card-meta')
  await expect(quests).toHaveCount(3)
  // Two of the six (a special, a shadow) a won duel need not move; any three
  // of them hold at least one it does.
  await expect
    .poll(async () => (await quests.allInnerTexts()).map((p) => Number(p.split('/')[0])).some((n) => n > 0))
    .toBe(true)
})

// In trouble, the ultimate: once a duel, a cut-in across the screen, then
// the blow.
test('the ultimate, once a duel, when the learner is in trouble', async ({ page }) => {
  await beggar(page, 'Eo')
  await page.getByRole('listitem', { name: 'Floor 1: Porter' }).getByRole('button', { name: 'Fight' }).click()
  await page.waitForURL('**/arena/duel')
  const ready = page.getByTestId('ready')
  await expect(ready).toHaveCount(0)

  // A quarter of the health left: the ultimate is ready, and fires by itself
  // on the next right answer.
  expect((await page.request.post(`${API_URL}/api/test/arena/duel/hp`, { data: { hp: 10 } })).ok()).toBe(true)
  await page.reload()
  await expect(ready).toHaveText('⚡ Ultimate ready — your next right answer unleashes it!')
  await answer(page, true)

  await expect(page.getByTestId('ultimate')).toBeVisible()
  await expect(page.getByTestId('ultimate')).toContainText('ULTIMATE')
  await expect(page.locator('.duel-stage .fx[data-ultimate]')).toHaveCount(1, { timeout: 5_000 })
  await expect(page.getByTestId('ultimate')).toHaveCount(0, { timeout: 5_000 })
  // Spent: not ready again this duel.
  await expect(ready).toHaveCount(0)
})

// Above floor 15, the tower's second chapter: its own tab, locked until then,
// and the same places again under a stormy sky.
test('the second chapter of the tower opens above floor 15', async ({ page }) => {
  await beggar(page, 'Gia')
  const chapter2 = page.getByRole('tab', { name: 'Chapter 2: Above the Clouds' })
  await expect(page.getByRole('tab', { name: 'Chapter 1: Market to Tower' })).toHaveAttribute('aria-selected', 'true')
  await chapter2.click()
  await expect(page.getByText('Opens once you beat floor 15.')).toBeVisible()
  await expect(page.getByRole('listitem', { name: 'Floor 16: Forest Archer' })).toBeVisible()
  await expect(page.getByRole('listitem', { name: 'Floor 30: Tower Master' })).toContainText('Boss')

  expect((await page.request.post(`${API_URL}/api/test/arena/floor`, { data: { floor: 16 } })).ok()).toBe(true)
  await page.reload()
  // The learner's own chapter is the one shown.
  await expect(chapter2).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('Opens once you beat floor 15.')).toHaveCount(0)
  await page.getByRole('listitem', { name: 'Floor 16: Forest Archer' }).getByRole('button', { name: 'Fight' }).click()
  await page.waitForURL('**/arena/duel')
  const stage = page.getByTestId('duel').locator('.duel-stage')
  await expect(stage).toHaveAttribute('data-stage', 'market')
  await expect(stage).toHaveAttribute('data-chapter', '2')
})

// The week's boss: one health bar for everyone. A fight is ten questions; what
// it deals comes off the shared bar, and puts the learner on the damage board.
test('the week’s boss is fought together, ten questions a fight', async ({ page }) => {
  await beggar(page)
  const section = page.getByTestId('world-boss')
  await expect(section).toContainText('Weekly boss')
  await expect(section.getByTestId('boss-hp')).toHaveText('2,500 / 2,500 health left')
  await expect(section.getByTestId('boss-fights')).toHaveText('You fought 0/3 times today')
  await expect(section).toContainText('Nobody has hit this week’s boss yet')

  await section.getByRole('button', { name: 'Fight the boss' }).click()
  await page.waitForURL('**/arena/duel')
  const duel = page.getByTestId('duel')
  await expect(duel.getByTestId('duel-round')).toHaveText('Question 1/10')
  const stage = duel.locator('.duel-stage')
  await expect(stage).toHaveAttribute('data-stage', 'arena')
  await expect(stage).toHaveAttribute('data-world-boss', '')
  // The bar is the shared pool, not this fight's.
  const bar = duel.getByRole('meter', { name: /^Weekly boss: / })
  await expect(bar).toHaveAttribute('aria-valuemax', '2500')

  for (let i = 0; i < 12; i++) {
    if (!(await answer(page, true))) break
  }
  const outcome = page.getByRole('region', { name: 'Your fight with the weekly boss is over' })
  await expect(outcome).toBeVisible()
  const dealt = Number((await outcome.getByTestId('boss-dealt').textContent())?.match(/\d+/)?.[0])
  expect(dealt).toBeGreaterThan(0)
  const left = `${(2500 - dealt).toLocaleString('en')} / 2,500 health left`
  await expect(outcome).toContainText('+15 XP')
  await expect(outcome).toContainText(left)
  await expect(outcome.getByRole('button', { name: 'Fight again' })).toBeVisible()

  await outcome.getByRole('link', { name: 'Back to the Arena' }).click()
  await expect(section.getByTestId('boss-hp')).toHaveText(left)
  await expect(section.getByTestId('boss-fights')).toContainText('You fought 1/3 times today')
  await expect(section.getByRole('list', { name: 'Damage board' }).getByRole('listitem')).toHaveText([
    `Minh${dealt.toLocaleString('en')} damage`,
  ])
})

// A grammar question from the bank: the sentence with its gap and four
// options; answered wrong, it shows why and goes to the review.
test('a grammar question in a duel shows why when it is wrong', async ({ page }) => {
  await beggar(page, 'Lan')
  await page.getByRole('listitem', { name: 'Floor 1: Porter' }).getByRole('button', { name: 'Fight' }).click()
  await page.waitForURL('**/arena/duel')
  await expect(page.locator('.duel-option').or(page.locator('.duel-tile')).first()).toBeVisible()
  expect((await page.request.post(`${API_URL}/api/test/arena/duel/grammar`)).status()).toBe(204)
  await page.reload()

  const question = page.locator('.duel-question[data-kind="grammar"]')
  await expect(question).toBeVisible()
  await expect(question.getByText('What fills the gap?')).toBeVisible()
  await expect(question.locator('.duel-cloze')).toContainText('___')
  await expect(page.locator('.duel-option')).toHaveCount(4)
  expect(await answer(page, false)).toBe(true)
  const key = await page.locator('.duel-explain').textContent()
  await expect(page.locator('.duel-explain')).toBeVisible()
  expect(key?.trim()).toBeTruthy()

  // The review asks it again.
  const review = (await (await page.request.get(`${API_URL}/api/mistakes/review`)).json()) as {
    items: { kind: string; source: string }[]
  }
  expect(review.items.some((m) => m.kind === 'bank' && m.source === 'duel')).toBe(true)
})

// A voice duel: the line is said to strike, whole or in part; and a learner who
// cannot speak goes on by choosing.
test('a voice duel is fought by saying the line, and can go quiet', async ({ page }) => {
  await page.addInitScript(() => {
    class Heard {
      onresult: ((e: unknown) => void) | null = null
      onend: (() => void) | null = null
      onerror: ((e: unknown) => void) | null = null
      start() {
        setTimeout(() => {
          this.onresult?.({ results: [[{ transcript: (window as unknown as { said: string }).said }]] })
          this.onend?.()
        }, 50)
      }
      stop() {}
      abort() {}
    }
    const w = window as unknown as Record<string, unknown>
    delete w.SpeechRecognition
    w.webkitSpeechRecognition = Heard
  })
  await beggar(page)
  await page.getByRole('checkbox', { name: /Fight by speaking/ }).check()
  await page.reload()
  await expect(page.getByRole('checkbox', { name: /Fight by speaking/ })).toBeChecked()
  await page.getByRole('listitem', { name: 'Floor 1: Porter' }).getByRole('button', { name: 'Fight' }).click()
  await page.waitForURL('**/arena/duel')

  const hears = (said: string) => page.evaluate((s) => ((window as unknown as { said: string }).said = s), said)
  const line = page.getByTestId('say-line')
  const whole = (await line.textContent()) ?? ''
  // Something else first: it can be said again, and then strikes by itself.
  await hears('xyzzy')
  await page.getByRole('button', { name: 'Speak', exact: true }).click()
  await expect(page.getByText('Heard: "xyzzy"')).toBeVisible()
  await hears(whole.toUpperCase())
  await page.getByRole('button', { name: 'Say it again' }).click()
  await expect(page.getByTestId('duel-round')).toHaveText('Round 2')
  await expect(page.locator('.duel-verdict')).toHaveAttribute('data-right', 'true')
  await expect(page.getByTestId('said-words').locator('[data-heard="false"]')).toHaveCount(0)

  // Struck with the wrong thing: a miss, and the words not heard are marked.
  await hears('xyzzy')
  await page.getByRole('button', { name: 'Speak', exact: true }).click()
  await page.getByRole('button', { name: 'Strike with this' }).click()
  await expect(page.getByTestId('duel-round')).toHaveText('Round 3')
  await expect(page.locator('.duel-verdict')).toHaveAttribute('data-right', 'false')
  await expect(page.getByTestId('said-words').locator('[data-heard="false"]')).not.toHaveCount(0)

  const quiet = page.getByRole('button', { name: /Choose answers instead/ })
  if (await quiet.isVisible()) await quiet.click()
  await expect(line).toHaveCount(0)
  await expect(page.locator('.duel-option, .duel-tile').first()).toBeVisible()
  await answer(page, true)
  await expect(page.getByTestId('duel-round')).toHaveText('Round 4')
})
