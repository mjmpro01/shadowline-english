import { describe, expect, it } from 'vitest'
import { blank, buildQuiz, GAP, dailyClips, nextDailyClip } from '../src/lib/dailyQuiz'
import type { BankWord } from '../src/repository'

const word = (w: string, meaningVi: string, example: string): BankWord => ({
  word: w,
  pos: 'noun',
  level: 'A1',
  topic: 'general',
  rank: 1,
  meaningVi,
  example,
  exampleVi: 'Câu ví dụ.',
  ipa: '',
})

const words = [
  word('apple', 'quả táo', 'I eat an apple every day.'),
  word('dog', 'con chó', 'Our dog loves long walks.'),
  word('flower', 'bông hoa', 'He gave her some flowers.'),
  word('river', 'con sông', 'The river is very wide here.'),
  word('cake', 'bánh ngọt', 'She made a cake for me.'),
]
const extras = [
  { word: 'bread', meaningVi: 'bánh mì' },
  { word: 'rice', meaningVi: 'cơm' },
]

let seed = 1
const rand = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

describe('blank', () => {
  it('blanks the word itself, whatever its case', () => {
    expect(blank('Apple pie is great.', 'apple')).toBe(`${GAP} pie is great.`)
    expect(blank('Look after my cat.', 'look after')).toBe(`${GAP} my cat.`)
  })
  it('refuses another form of it', () => {
    expect(blank('He gave her some flowers.', 'flower')).toBeNull()
    expect(blank('Pineapple is sweet.', 'apple')).toBeNull()
  })
})

describe('buildQuiz', () => {
  it('asks about every word not already known, in turn', () => {
    const quiz = buildQuiz({ words, extras }, new Set(['dog']), rand)
    expect(quiz.map((q) => q.word)).toEqual(['apple', 'flower', 'river', 'cake'])
    expect(quiz.map((q) => q.kind)).toEqual(['meaning', 'listen', 'cloze', 'meaning'])
    expect(quiz[1].say).toBe('flower')
    expect(quiz[2].prompt).toBe(`The ${GAP} is very wide here.`)
    expect(quiz[2].hint).toBe('Câu ví dụ.')
  })

  it('falls back to the meaning when the example has another form', () => {
    const quiz = buildQuiz({ words: [words[1], words[0], words[2]], extras }, new Set(), rand)
    expect(quiz[2]).toMatchObject({ kind: 'meaning', prompt: 'flower', answer: 'bông hoa' })
  })

  it('gives four different options with the answer among them', () => {
    for (const q of buildQuiz({ words, extras }, new Set(), rand)) {
      expect(q.options).toHaveLength(4)
      expect(new Set(q.options).size).toBe(4)
      expect(q.options).toContain(q.answer)
    }
  })
})

describe('the day’s sentences to shadow', () => {
  const words = [{ clipId: 'a' }, { clipId: null }, { clipId: 'c' }, {}, { clipId: 'e' }]

  it('goes through the ones read aloud, in the day’s order', () => {
    expect(dailyClips(words)).toEqual(['a', 'c', 'e'])
    expect(nextDailyClip(words, 'a')).toBe('c')
    expect(nextDailyClip(words, 'c')).toBe('e')
  })

  it('has nothing after the last, nor after a clip that is not the day’s', () => {
    expect(nextDailyClip(words, 'e')).toBeNull()
    expect(nextDailyClip(words, 'zzz')).toBeNull()
    expect(nextDailyClip([], 'a')).toBeNull()
  })
})
