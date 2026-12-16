import { describe, expect, it } from 'vitest'
import { choiceRight, lineKey, reviewQuiz, sayRight, spellRight } from '../src/lib/mistakeQuiz'
import { lineQuestion, wrongAnswer } from '../src/lib/path'
import { align, missedWords } from '../src/lib/dictation'
import type { Mistake } from '../src/repository'

let next = 1
function mistake(kind: Mistake['kind'], item: string, detail: Mistake['detail'] = {}): Mistake {
  return { id: next++, kind, item, source: 'path', detail, misses: 1, streak: 0, dueAt: '', lastWrongAt: '', resolvedAt: null }
}

const extras = ['apple', 'river', 'window', 'garden', 'yellow', 'market'].map((word, i) => ({ word, meaningVi: `nghĩa ${i}` }))
const seeded = () => {
  let s = 7
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280)
}

describe('the review of mistakes', () => {
  it('asks a word’s meaning, then its sound, turn about, the answer among four', () => {
    const items = [mistake('meaning', 'borrow', { meaningVi: 'mượn' }), mistake('meaning', 'lend', { meaningVi: 'cho mượn' })]
    const [a, b] = reviewQuiz(items, { extras, mic: false, rand: seeded() })
    expect(a.kind === 'choice' && a.q.kind).toBe('meaning')
    expect(b.kind === 'choice' && b.q.kind).toBe('listen')
    if (a.kind !== 'choice' || b.kind !== 'choice') throw new Error('choices')
    expect(a.q.options).toHaveLength(4)
    expect(a.q.options).toContain('mượn')
    expect(new Set(a.q.options).size).toBe(4)
    expect(b.q.options).toContain('lend')
    expect(b.q.say).toBe('lend')
  })

  it('asks a word with no meaning kept by its sound', () => {
    const [q] = reviewQuiz([mistake('meaning', 'borrow')], { extras, mic: false, rand: seeded() })
    expect(q.kind === 'choice' && q.q.kind).toBe('listen')
  })

  it('puts a line back in order, never given already in order, its words as tiles', () => {
    const m = mistake('line', 'Can I borrow your pen?', { vi: 'Mình mượn bút được không?' })
    for (let i = 0; i < 20; i++) {
      const [q] = reviewQuiz([m], { extras, mic: false, rand: seeded() })
      if (q.kind !== 'choice') throw new Error('a choice')
      expect(q.q.kind).toBe('scramble')
      expect(q.q.prompt).toBe('Mình mượn bút được không?')
      expect([...q.q.options].sort()).toEqual(['Can', 'I', 'borrow', 'pen?', 'your'].sort())
      expect(q.q.options.join(' ')).not.toBe(m.item)
      expect(choiceRight(q.q, 'CanIborrowyourpen?')).toBe(true)
      expect(choiceRight(q.q, 'IcanborrowyourPen')).toBe(false)
    }
    expect(lineKey('Can I borrow your pen?')).toBe('caniborrowyourpen')
  })

  it('has a word written, and a word said — or heard, with no microphone', () => {
    const spell = mistake('spell', 'beautiful')
    const say = mistake('say', 'absolutely')
    const withMic = reviewQuiz([spell, say], { extras, mic: true, rand: seeded() })
    expect(withMic.map((q) => q.kind)).toEqual(['spell', 'say'])
    const withoutMic = reviewQuiz([say], { extras, mic: false, rand: seeded() })
    expect(withoutMic[0].kind === 'choice' && withoutMic[0].q.kind).toBe('listen')
    expect(spellRight('  Beautiful ', 'beautiful')).toBe(true)
    expect(spellRight('beatiful', 'beautiful')).toBe(false)
    expect(sayRight('I think absolutely yes', 'absolutely')).toBe(true)
    expect(sayRight('obviously', 'absolutely')).toBe(false)
  })

  it('keeps a lesson’s wrong answer as the word, or the line', () => {
    const lines = [
      { speaker: 'A', en: 'Good morning.', vi: 'Chào buổi sáng.' },
      { speaker: 'B', en: 'How are you?', vi: 'Bạn khỏe không?' },
      { speaker: 'A', en: 'Fine, thanks.', vi: 'Khỏe, cảm ơn.' },
      { speaker: 'B', en: 'See you later.', vi: 'Hẹn gặp lại.' },
    ]
    const q = lineQuestion(lines[1], lines, seeded())
    expect(q && wrongAnswer(q)).toEqual({ kind: 'line', item: 'How are you?' })
    expect(wrongAnswer({ kind: 'listen', prompt: '', word: 'river', answer: 'river', options: [] })).toEqual({ kind: 'meaning', item: 'river' })
  })

  it('takes a dictation’s words written wrong or left out, once each', () => {
    const marks = [align('I like the wether', 'I like the weather'), align('see you', 'see you tomorrow, weather permitting')]
    expect(missedWords(marks)).toEqual(['weather', 'tomorrow', 'permitting'])
  })
})
