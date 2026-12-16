import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { lines, MELODIES, RATE, tone } from '../test/tone'

/**
 * Chromium reads the fake microphone from a WAV file given at launch, so the
 * clips have to exist on disk before the browser starts. They are generated
 * rather than committed: the melody is the point, and it is defined in code.
 */
function writeWav(path: string, samples: Float32Array): string {
  const buffer = Buffer.alloc(44 + samples.length * 2)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + samples.length * 2, 4)
  buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(RATE, 24)
  buffer.writeUInt32LE(RATE * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(samples.length * 2, 40)
  for (let i = 0; i < samples.length; i++) {
    buffer.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2)
  }
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, buffer)
  return path
}

const FIXTURE_DIR = join(process.cwd(), 'test-results', 'audio')

/** The clip being shadowed. */
export const SOURCE_CLIP = join(FIXTURE_DIR, 'source-clip.wav')
/** A second clip with a flat delivery, for checking one clip's contour is not
    reused to score another. */
export const FLAT_CLIP = join(FIXTURE_DIR, 'flat-clip.wav')
/** Two long lines, as a song's are, with a pause between: proposed as two
    clips, and taken whole as one. */
export const SONG_LINES = join(FIXTURE_DIR, 'song-lines.wav')
/** A recording of four lines with pauses between them, for the clip studio.
    Lines alternate between melodic and flat so the published clips differ. */
export const LESSON = join(FIXTURE_DIR, 'lesson.wav')
/** A decent shadow of it, in a lower voice, fed in as the microphone. */
export const USER_TAKE = join(FIXTURE_DIR, 'user-take.wav')

/**
 * A real video, committed rather than generated: making one needs ffmpeg, and
 * the browser tests should not. WebM because the Chromium these run against
 * ships without the patented codecs — an MP4 of the same clip cannot be decoded
 * here, though it plays in the Chrome an admin actually uses.
 *
 * Beside the specs rather than in the generated directory above, because it is
 * committed: nothing writes it at startup.
 */
export const VIDEO_CLIP = join(import.meta.dirname, 'fixtures', 'studio-clip.webm')
/** The same clip cropped upright (9:16), as a video made for a phone is. */
export const PORTRAIT_CLIP = join(import.meta.dirname, 'fixtures', 'portrait-clip.webm')

export function writeAudioFixtures(): void {
  writeWav(SOURCE_CLIP, tone({ melody: MELODIES.wide }))
  writeWav(FLAT_CLIP, tone({ melody: MELODIES.flat }))
  writeWav(
    SONG_LINES,
    lines([
      { speech: 18, pause: 0.55, melody: MELODIES.wide },
      { speech: 18, pause: 0.55, melody: MELODIES.flat },
    ]),
  )
  writeWav(
    LESSON,
    lines([
      { speech: 3.2, pause: 0.55, melody: MELODIES.wide },
      { speech: 2.4, pause: 0.55, melody: MELODIES.flat },
      { speech: 4, pause: 0.55, melody: MELODIES.wide },
      { speech: 2.8, pause: 0.55, melody: MELODIES.flat },
    ]),
  )
  writeWav(USER_TAKE, tone({ melody: (p) => MELODIES.wide(p) * 0.85 + 0.3, baseHz: 150 }))
}
