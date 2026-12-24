import { describe, expect, it } from 'vitest'
import {
  bankQuestion,
  EXAM_BANK,
  EXAM_QUESTIONS,
  examQuiz,
  LESSON_BANK,
  lessonQuiz,
  PLACE_BLOCK,
  placementBlock,
  wrongAnswer,
} from '../src/lib/path'
import type { BankWord, PathBank, PathLine } from '../src/repository'

function word(w: string, vi: string): BankWord & { inline: boolean } {
  return {
    word: w,
    pos: 'noun',
    level: 'A1',
    topic: 'x',
    rank: 1,
    meaningVi: vi,
    example: `I like the ${w} here.`,
    exampleVi: '…',
    ipa: '',
    inline: false,
  }
}
const words = ['house', 'bread', 'water', 'coffee', 'tea', 'rice', 'cake', 'milk'].map((w, i) => word(w, `nghĩa ${i}`))
const lines: PathLine[] = ['Hi there.', 'A tea, please.', 'Hot or iced?', 'Iced, please.', 'Here you are.', 'Thanks a lot.'].map(
  (en, i) => ({
    speaker: i % 2 ? 'B' : 'A',
    en,
    vi: `câu ${i}`,
  }),
)
function grammar(n: number): PathBank[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `a1-gv-${String(i + 1).padStart(3, '0')}`,
    tag: 'to-be',
    stem: `She ___ a teacher (${i}).`,
    options: ['is', 'are', 'am', 'be'],
    answer: 'is',
    explain: 'Chủ ngữ số ít dùng is.',
  }))
}
let seed = 7
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

describe('bank questions in the path', () => {
  it('asks a bank question as a sentence with a gap, its answer among the options', () => {
    const q = bankQuestion(grammar(1)[0], rand)
    expect(q).toMatchObject({
      kind: 'cloze',
      prompt: 'She ___ a teacher (0).',
      answer: 'is',
      bank: 'a1-gv-001',
      explain: 'Chủ ngữ số ít dùng is.',
    })
    expect([...(q?.options ?? [])].sort()).toEqual(['am', 'are', 'be', 'is'])
    expect(wrongAnswer(q!)).toEqual({ kind: 'bank', item: 'a1-gv-001' })
    expect(bankQuestion({ ...grammar(1)[0], answer: 'was' }, rand)).toBeNull()
  })

  it('ends a lesson with its grammar questions', () => {
    const quiz = lessonQuiz({ entries: words, dialogue: { title: '', lines }, bank: grammar(3) }, rand)
    expect(quiz).toHaveLength(8 + 2 + LESSON_BANK)
    expect(quiz.slice(-LESSON_BANK).every((q) => q.bank)).toBe(true)
    expect(quiz.slice(0, -LESSON_BANK).some((q) => q.bank)).toBe(false)
  })

  it('makes an exam of twenty with eight of the bank, or all twenty from the lessons without it', () => {
    const many = Array.from({ length: 40 }, (_, i) => word(`w${i}x`, `n${i}`))
    const twice = [...lines, ...lines.map((l) => ({ ...l, en: l.en + '!', vi: l.vi + '!' }))]
    for (const n of [0, 3, 8, 12]) {
      const quiz = examQuiz({ entries: many, lines: twice, bank: grammar(n) }, rand)
      expect(quiz).toHaveLength(EXAM_QUESTIONS)
      expect(quiz.filter((q) => q.bank)).toHaveLength(Math.min(n, EXAM_BANK))
      for (const q of quiz) expect(q.options).toContain(q.answer)
    }
  })

  it('asks two words and two grammar questions a placement block, three words and a line without them', () => {
    const block = placementBlock({ entries: words, lines, bank: grammar(2) }, rand)
    expect(block).toHaveLength(PLACE_BLOCK)
    expect(block.filter((q) => q.bank)).toHaveLength(2)
    const zero = placementBlock({ entries: words, lines, bank: [] }, rand)
    expect(zero).toHaveLength(PLACE_BLOCK)
    expect(zero.some((q) => q.bank)).toBe(false)
  })
})
