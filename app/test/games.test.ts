import { describe, expect, it } from 'vitest'
import { catchLanes, clash, driftMs, fallMs, matchBoards, patienceMs, scoreGame, sentenceTiles } from '../src/lib/games'
import type { BankWord } from '../src/repository'

const word = (w: string, meaningVi: string, ipa = ''): BankWord => ({
  word: w, pos: 'n', level: 'A1', topic: 'general', rank: 1, meaningVi, example: '', exampleVi: '', ipa,
})
const answers = (marks: string) => [...marks].map((m, i) => ({ word: String(i), right: m === '+' }))

describe('the games', () => {
  // The same sheets as server/internal/api/games_test.go.
  it('scores as the server does', () => {
    expect(scoreGame(answers('+++++-+'))).toEqual({ score: 80, streak: 5, run: 1 })
    expect(scoreGame(answers('++++++++++'))).toEqual({ score: 220, streak: 10, run: 10 })
    expect(scoreGame(answers('+'.repeat(16))).score).toBe(500)
    expect(scoreGame([])).toEqual({ score: 0, streak: 0, run: 0 })
  })

  it('falls faster as the run grows, down to a limit', () => {
    expect(fallMs(4)).toBeLessThan(fallMs(0))
    expect(fallMs(100)).toBe(2800)
  })

  it('leaves longer to read a longer sentence, and never too little', () => {
    expect(driftMs(10, 0)).toBeGreaterThan(driftMs(5, 0))
    expect(driftMs(8, 3)).toBeLessThan(driftMs(8, 0))
    expect(driftMs(6, 100)).toBeGreaterThan(5000)
  })

  it('has a customer wait longer for a longer order', () => {
    expect(patienceMs('A coffee, please.', 3, 0)).toBeLessThan(patienceMs('A large coffee with oat milk, please.', 3, 0))
    expect(patienceMs('A coffee, please.', 3, 0)).toBeLessThan(patienceMs('A coffee, please.', 5, 0))
    expect(patienceMs('A coffee, please.', 3, 99)).toBeGreaterThan(6000)
  })

  it('knows two words that could both be right', () => {
    expect(clash(word('sea', 'biển'), word('see', 'nhìn thấy'))).toBe(true)
    expect(clash(word('big', 'to; lớn'), word('large', 'lớn, rộng'))).toBe(true)
    expect(clash(word('knight', 'hiệp sĩ', 'naɪt'), word('night', 'đêm', 'naɪt'))).toBe(true)
    expect(clash(word('big', 'to; lớn'), word('small', 'nhỏ'))).toBe(false)
  })

  it('drops the word said with ones like it, never one that sounds the same', () => {
    const words = ['see', 'sea', 'sun', 'tree', 'computer', 'elephant'].map((w) => word(w, `nghĩa ${w}`))
    for (let i = 0; i < 20; i++) {
      const lanes = catchLanes(words, 0).map((w) => w.word)
      expect(new Set(lanes).size).toBe(4)
      expect(lanes).toEqual(expect.arrayContaining(['see', 'sun', 'tree']))
      expect(lanes).not.toContain('sea')
    }
  })

  it('mixes a sentence up', () => {
    const tiles = sentenceTiles('I like it here.', () => 0.999)
    expect(tiles.join(' ')).not.toBe('I like it here.')
    expect([...tiles].sort()).toEqual(['I', 'here.', 'it', 'like'])
  })

  it('makes whole boards with no meaning twice', () => {
    const words = Array.from({ length: 12 }, (_, i) => word(`w${i}`, i < 2 ? 'lớn' : `nghĩa ${i}`))
    const boards = matchBoards(words)
    expect(boards.map((b) => b.length)).toEqual([5, 5])
    for (const b of boards) expect(new Set(b.map((w) => w.meaningVi)).size).toBe(5)
  })
})
