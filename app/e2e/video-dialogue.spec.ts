import { expect, test, type Page } from '@playwright/test'
import { API_URL } from './environment'
import { PORTRAIT_CLIP } from './fixtures'
import { asAdmin, asLearner, resetServer } from './session'
import { publishVideoLesson } from './seed'

/**
 * A conversation video in Hội thoại: each line played from its own clip, and
 * the learner's side, when they take one, played muted for them to say over.
 * The import that makes one from a video and its script is the importer's
 * (Go tests); here the clips are published and the dialogue written through
 * the admin API, as the import leaves them.
 */
const LINES = ['Can I have an iced latte, please?', 'Sure. What size would you like?']

async function publishVideoDialogue(page: Page) {
  await publishVideoLesson(page, (n) => LINES[n - 1], 'Dialogue clips', { video: PORTRAIT_CLIP })
  await asAdmin(page)
  const listing = await (await page.request.get(`${API_URL}/api/admin/clips?limit=200`)).json()
  const idOf = (text: string) =>
    (listing.clips as { id: string; captions: { text: string }[] }[]).find((c) => c.captions[0]?.text === text)!.id
  const created = await page.request.post(`${API_URL}/api/admin/dialogues`, {
    data: {
      title: 'Gọi đồ uống',
      topic: 'Quán cà phê',
      level: 'A1',
      situation: 'Bạn gọi đồ uống.',
      published: true,
      lines: [
        { speaker: 'A', name: 'Linh', text: LINES[0], vi: 'Cho mình một ly latte đá nhé.', clipId: idOf(LINES[0]) },
        { speaker: 'B', name: 'Jake', text: LINES[1], vi: 'Được ạ. Bạn muốn cỡ nào?', clipId: idOf(LINES[1]) },
      ],
      phrases: [],
    },
  })
  expect(created.ok(), `the dialogue: ${created.status()}`).toBe(true)
}

test.beforeEach(async ({ page }) => {
  // Waits on the cutter's ffmpeg, as every video test does.
  test.setTimeout(180_000)
  await resetServer(page)
  await publishVideoDialogue(page)
  await asLearner(page)
})

test("a video dialogue plays its lines from the video, the learner's own muted", async ({ page }) => {
  await page.goto('/dialogues')
  const card = page.locator('.dialogue-card', { has: page.getByTestId('dialogue-video-tag') })
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('Gọi đồ uống')
  await card.click()
  await page.waitForURL('**/dialogues/goi-do-uong')

  const frame = page.locator('.dialogue-video')
  await expect(frame).toBeVisible()
  await expect(page.getByTestId('dialogue-video')).toHaveAttribute('src', /.+/, { timeout: 20_000 })

  // One line heard: its clip, with its sound.
  await page.getByTestId('line-1').getByRole('button', { name: 'Listen' }).click()
  await expect(frame).toHaveAttribute('data-line', '1')
  await expect(frame).not.toHaveAttribute('data-muted')

  // Playing Linh: her line runs muted, with the cue to say it over the video.
  await page.getByRole('group', { name: 'Hide the lines of' }).getByRole('button', { name: 'Linh' }).click()
  await page.getByRole('button', { name: 'Play the whole dialogue' }).click()
  await expect(frame).toHaveAttribute('data-muted', 'true')
  await expect(page.getByRole('status').filter({ hasText: 'say it over the video' })).toBeVisible()
  expect(await page.getByTestId('dialogue-video').evaluate((v: HTMLVideoElement) => v.muted)).toBe(true)

  // Then Jake answers, with his sound.
  await expect(frame).toHaveAttribute('data-line', '1', { timeout: 15_000 })
  await expect(frame).not.toHaveAttribute('data-muted')
})
