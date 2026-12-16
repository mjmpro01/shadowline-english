import { describe, expect, it } from 'vitest'
import { currentStage, dictationLines, examQuiz, lessonQuiz, lineQuestion, percentRight, starsFor, tipRuns, placementBlock, recommendedStage, PLACE_BLOCK } from '../src/lib/path'
import type { BankWord, PathLine, PathStage } from '../src/repository'

function word(w: string, vi: string): BankWord {
  return { word: w, pos: 'noun', level: 'A1', topic: 'x', rank: 1, meaningVi: vi, example: `I like the ${w} here.`, exampleVi: '…', ipa: '' }
}
const words = ['house', 'bread', 'water', 'coffee', 'tea', 'rice', 'cake', 'milk'].map((w, i) => word(w, `nghĩa ${i}`))
const lines: PathLine[] = [
  { speaker: 'A', en: 'Hi there.', vi: 'Chào bạn.' },
  { speaker: 'B', en: 'I would like a tea.', vi: 'Cho tôi một trà.' },
  { speaker: 'A', en: 'Hot or iced?', vi: 'Nóng hay đá?' },
  { speaker: 'B', en: 'Iced, please.', vi: 'Đá nhé.' },
  { speaker: 'A', en: 'Here you are.', vi: 'Của bạn đây.' },
]
let seed = 1
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

describe('the path', () => {
  it('gives stars by score, none below the pass mark', () => {
    expect([69, 70, 84, 85, 94, 95, 100].map(starsFor)).toEqual([0, 1, 1, 2, 2, 3, 3])
    expect(percentRight(7, 9)).toBe(78)
    expect(percentRight(0, 0)).toBe(0)
  })

  it('asks about each word, then what two lines mean', () => {
    const quiz = lessonQuiz({ entries: words.map((w) => ({ ...w, inline: false })), dialogue: { title: '', lines } }, rand)
    expect(quiz).toHaveLength(10)
    for (const q of quiz) {
      expect(new Set(q.options).size).toBe(q.options.length)
      expect(q.options).toContain(q.answer)
    }
    expect(quiz.slice(8).every((q) => lines.some((l) => l.en === q.prompt))).toBe(true)
  })

  it('needs three other meanings for a line question', () => {
    expect(lineQuestion(lines[0], lines.slice(0, 3), rand)).toBeNull()
    expect(lineQuestion(lines[0], lines, rand)?.answer).toBe('Chào bạn.')
  })

  it('makes an exam of twenty questions', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ ...word(`w${'abcdefghijklmnopqrstuvwxyz0123'[i]}x`, `n${i}`), inline: false }))
    const quiz = examQuiz({ entries: many, lines: [...lines, ...lines.map((l) => ({ ...l, en: l.en + '!', vi: l.vi + '!' }))] }, rand)
    expect(quiz).toHaveLength(20)
  })

  it('opens the map on the stage being walked', () => {
    const s = (id: string, state: PathStage['state']) => ({ id, state }) as PathStage
    expect(currentStage([s('zero', 'skipped'), s('a1', 'current'), s('a2', 'locked')])?.id).toBe('a1')
    expect(currentStage([s('zero', 'locked')])?.id).toBe('zero')
  })

  it('picks the lines to write down', () => {
    expect(dictationLines({ dialogue: { title: '', lines }, dictation: [0, 4, 9] }).map((l) => l.en)).toEqual(['Hi there.', 'Here you are.'])
  })
})

describe('tipRuns', () => {
  it('splits a block into a lead line and its list', () => {
    expect(tipRuns('Hai cách:\n- `a`\n- `b`\n\nCuối.')).toEqual([
      { kind: 'p', lines: ['Hai cách:'] },
      { kind: 'ul', lines: ['`a`', '`b`'] },
      { kind: 'p', lines: ['Cuối.'] },
    ])
  })

  it('reads numbered lists and tables, dropping the rule row', () => {
    expect(tipRuns('1. one\n2. two\n\n| A | B |\n| --- | --- |\n| `go` | `went` |')).toEqual([
      { kind: 'ol', lines: ['one', 'two'] },
      { kind: 'table', rows: [['A', 'B'], ['`go`', '`went`']] },
    ])
  })

  it('keeps paragraph lines together', () => {
    expect(tipRuns('line one\nline two')).toEqual([{ kind: 'p', lines: ['line one', 'line two'] }])
  })
})

describe('the placement test', () => {
  it('asks four questions a stage, each answer among its options', () => {
    let seed = 1
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const block = placementBlock({ entries: words.map((w) => ({ ...w, inline: false })), lines }, rand)
    expect(block).toHaveLength(PLACE_BLOCK)
    for (const q of block) expect(q.options).toContain(q.answer)
  })

  it('recommends the first stage below the mark, as the server does', () => {
    const order = ['zero', 'a1', 'a2', 'b1', 'b2', 'hero']
    expect(recommendedStage(order, { zero: 50 })).toBe('zero')
    expect(recommendedStage(order, { zero: 100, a1: 75, a2: 50 })).toBe('a2')
    expect(recommendedStage(order, { zero: 100, a1: 100, a2: 100, b1: 75, b2: 100, hero: 25 })).toBe('hero')
    expect(recommendedStage(order, { zero: 100, a1: 100 })).toBeUndefined()
  })
})
