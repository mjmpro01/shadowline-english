import type { BankWord, GameName } from '../repository'

/**
 * Trò chơi: the rules of the one-minute games on the word bank, without the
 * screen. "catch" is a word heard and caught as it falls, "build" a sentence
 * put in order, "match" words paired with their meanings, "hunt" the wrong
 * word of a sentence found before it lands, "cafe" an order heard and made up,
 * "ear" a word told from the ones that sound much the same.
 */
export const GAMES: { name: GameName; seconds: number; art: string }[] = [
  { name: 'catch', seconds: 60, art: '/ui/train-shadow.webp' },
  { name: 'build', seconds: 90, art: '/ui/train-dictation.webp' },
  { name: 'match', seconds: 60, art: '/ui/train-flashcards.webp' },
  { name: 'hunt', seconds: 90, art: '/ui/train-hunt.webp' },
  { name: 'cafe', seconds: 120, art: '/ui/train-cafe.webp' },
  { name: 'ear', seconds: 60, art: '/ui/blog-pronunciation.webp' },
]

export interface GameAnswer {
  word: string
  right: boolean
}

/** What the next right answer is worth, in tens, after `run` in a row. */
export function multiplier(run: number): number {
  return 1 + Math.min(Math.floor(run / 3), 4)
}

/** Points, the longest run and the run going, as store.ScoreGame counts them. */
export function scoreGame(answers: GameAnswer[]): { score: number; streak: number; run: number } {
  let score = 0
  let streak = 0
  let run = 0
  for (const a of answers) {
    if (!a.right) {
      run = 0
      continue
    }
    score += 10 * multiplier(run)
    run++
    streak = Math.max(streak, run)
  }
  return { score, streak, run }
}

/** How long a word takes to fall, quicker as the run grows. */
export function fallMs(run: number): number {
  return Math.max(2800, 6000 - run * 250)
}

/** How long a sentence takes to come down: time to read it, less as the run
 *  grows, never under two thirds. */
export function driftMs(words: number, run: number): number {
  return (4000 + words * 900) * Math.max(0.65, 1 - run * 0.04)
}

/** How long a customer waits: time to hear the order twice and tap every line
 *  of the ticket, less as the run grows, never under three quarters. */
export function patienceMs(say: string, lines: number, run: number): number {
  const heard = say.split(/\s+/).length * 420
  return (4000 + heard * 2 + lines * 1300) * Math.max(0.75, 1 - run * 0.03)
}

/** Words that sound the same: no asking which of them was said. */
const SAME_SOUND = [
  'to two too', 'see sea', 'hear here', 'right write', 'no know', 'by buy bye', 'for four', 'son sun', 'one won',
  'eight ate', 'meet meat', 'week weak', 'wear where', 'their there', 'our hour', 'red read', 'blue blew', 'new knew',
  'piece peace', 'whole hole', 'wait weight', 'break brake', 'mail male', 'sale sail', 'plane plain', 'flower flour',
  'pair pear', 'way weigh', 'cent scent', 'site sight', 'steal steel', 'tail tale', 'waste waist', 'role roll',
  'principal principle', 'board bored', 'die dye', 'fair fare', 'great grate', 'wood would', 'be bee', 'i eye',
  'check cheque', 'allowed aloud', 'root route', 'war wore', 'whether weather', 'which witch', 'threw through',
].map((set) => set.split(' '))

/** The separate meanings of "to; lớn", for comparing. */
function senses(meaning: string): string[] {
  return meaning
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Whether two words could both be right: they sound the same, or share a
 *  meaning. */
export function clash(a: BankWord, b: BankWord): boolean {
  if (a.word === b.word || (a.ipa && a.ipa === b.ipa)) return true
  if (SAME_SOUND.some((set) => set.includes(a.word) && set.includes(b.word))) return true
  const mine = senses(a.meaningVi)
  return senses(b.meaningVi).some((s) => mine.includes(s))
}

export function shuffled<T>(items: readonly T[], rand: () => number = Math.random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** How easily one word is heard as another: the same start, end, or length. */
function near(a: string, b: string): number {
  return (
    (a[0] === b[0] ? 2 : 0) + (a.slice(0, 2) === b.slice(0, 2) ? 1 : 0) + (a.slice(-2) === b.slice(-2) ? 2 : 0) + (Math.abs(a.length - b.length) <= 1 ? 1 : 0)
  )
}

/** The words that fall together: the one said, the two of the round most like
 *  it, and one other. None could be mistaken for the answer. */
export function catchLanes(words: BankWord[], at: number, rand: () => number = Math.random): BankWord[] {
  const target = words[at]
  const others = shuffled(
    words.filter((w) => !clash(w, target)),
    rand,
  )
  const alike = [...others].sort((a, b) => near(b.word, target.word) - near(a.word, target.word)).slice(0, 2)
  const other = others.filter((w) => !alike.includes(w)).slice(0, 1)
  return shuffled([target, ...alike, ...other], rand)
}

/** A sentence's words to put in order, never already in order. */
export function sentenceTiles(sentence: string, rand: () => number = Math.random): string[] {
  const words = sentence.trim().split(/\s+/)
  let tiles = shuffled(words, rand)
  if (tiles.join(' ') === words.join(' ')) tiles = [...words.slice(1), words[0]]
  return tiles
}

/** The round's words in boards of five, no two on a board with the same
 *  meaning. */
export function matchBoards(words: BankWord[], size = 5): BankWord[][] {
  const boards: BankWord[][] = []
  for (const w of words) {
    const open = boards.find((b) => b.length < size && !b.some((o) => clash(o, w)))
    if (open) open.push(w)
    else boards.push([w])
  }
  return boards.filter((b) => b.length === size)
}
