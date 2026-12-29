import type { Mock, MockMark, MockPaper, MockSection } from '../repository'

/** A writing test under way, kept on this device: the section, when its time
 *  is up, and what has been written, by question number. */
export interface WritingRun {
  section: number
  endsAt: number
  texts: Record<number, string>
}

const runKey = (paper: string) => `shadowline.mock.${paper}`

export function startRun(paper: MockPaper, now: number): WritingRun {
  return { section: 0, endsAt: now + paper.sections[0].seconds * 1000, texts: {} }
}

export function loadRun(paper: string): WritingRun | null {
  try {
    const run = JSON.parse(localStorage.getItem(runKey(paper)) ?? 'null') as WritingRun | null
    return run && typeof run.section === 'number' && typeof run.endsAt === 'number' && run.texts ? run : null
  } catch {
    return null
  }
}

/** Keeps a run, or forgets it when it is null. */
export function saveRun(paper: string, run: WritingRun | null) {
  try {
    if (run) localStorage.setItem(runKey(paper), JSON.stringify(run))
    else localStorage.removeItem(runKey(paper))
  } catch {
    // Storage full or off: the test goes on, without outliving a reload.
  }
}

/** The run on to its next section, the clock starting at `from`; past the last
 *  section it is over (runOver). */
export function nextSection(paper: MockPaper, run: WritingRun, from: number): WritingRun {
  const section = run.section + 1
  return { ...run, section, endsAt: from + (paper.sections[section]?.seconds ?? 0) * 1000 }
}

/** The run as the clock has it now: the exam does not wait for a closed tab,
 *  so every section whose time is up is behind it. */
export function catchUp(paper: MockPaper, run: WritingRun, now: number): WritingRun {
  while (!runOver(paper, run) && now >= run.endsAt) run = nextSection(paper, run, run.endsAt)
  return run
}

export function runOver(paper: MockPaper, run: WritingRun): boolean {
  return run.section >= paper.sections.length
}

/** The section a question is in. */
export function sectionOf(paper: MockPaper, number: number): MockSection | undefined {
  return paper.sections.find((s) => number >= s.first && number <= s.last)
}

/** The question a speaking test goes on from: after the last one answered. */
export function resumeAt(mock: Mock): number {
  return mock.answers.reduce((n, a) => Math.max(n, a.number), 0) + 1
}

/** The points of each kind of question, in the order they were asked. */
export function byKind(items: MockMark[]): { kind: MockMark['kind']; score: number; max: number }[] {
  const out: { kind: MockMark['kind']; score: number; max: number }[] = []
  for (const m of items) {
    if (m.missing === 'failed') continue
    let row = out.find((r) => r.kind === m.kind)
    if (!row) out.push((row = { kind: m.kind, score: 0, max: 0 }))
    row.score += m.score
    row.max += m.max
  }
  return out
}
