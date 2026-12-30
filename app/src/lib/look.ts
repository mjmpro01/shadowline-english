import type { LookPicture, LookUnit, LookVerb } from '../repository'

/**
 * Nhìn là hiểu: a lesson's steps, made from its actions and its story.
 *
 * Comprehensible input: every sentence is heard with a moving picture that
 * shows what it means, and heard again of somebody else and something else
 * before anything is asked. The learner answers by pointing at a picture, then
 * with a word or two, and never has to make a sentence. Actions of the lessons
 * before come back among the pictures.
 */

export type Step =
  | { kind: 'meet'; verb: LookVerb; picture: LookPicture; text: string }
  /** A sentence heard, and the picture it is about. */
  | { kind: 'pick'; verb: string; text: string; options: LookPicture[]; answer: number; story?: boolean; again?: boolean }
  /** A picture asked about; `told` is what it shows, said after the answer. */
  | { kind: 'say'; verb: string; picture: LookPicture; text: string; options: string[]; answer: number; told: string; again?: boolean }
  | { kind: 'story'; picture: LookPicture; text: string }

export type Question = Extract<Step, { kind: 'pick' | 'say' }>
type Who = LookPicture['who']

const WHO: Who[] = ['man', 'woman', 'boy', 'girl']
const TO: Record<Who, Who> = { man: 'woman', woman: 'girl', boy: 'man', girl: 'boy' }
/** Who somebody does things with. */
export const otherOf = (who: Who): Who => TO[who]

/** The colour of what is in a cup. */
export const DRINK: Record<string, string> = { water: '#7cc4ea', milk: '#ffffff', coffee: '#6f4426', juice: '#f49a2b' }

const male = (who: Who) => who === 'man' || who === 'boy'
const pronoun = (who: Who) => (male(who) ? 'he' : 'she')
const capital = (s: string) => s[0].toUpperCase() + s.slice(1)

/** "eating an apple": what is done in a picture. */
export function doing(verb: LookVerb, picture: LookPicture): string {
  const object = verb.objects[picture.object]
    .replace('{poss}', male(picture.who) ? 'his' : 'her')
    .replace('{to}', `the ${otherOf(picture.who)}`)
  return object ? `${verb.ing} ${object}` : verb.ing
}

export const sentence = (verb: LookVerb, picture: LookPicture) => `The ${picture.who} is ${doing(verb, picture)}.`

type Random = () => number

function shuffled<T>(list: T[], random: Random): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const same = (a: LookPicture, b: LookPicture) => a.who === b.who && a.verb === b.verb && a.object === b.object

export function stepsOf(unit: LookUnit, random: Random = Math.random): Step[] {
  const any = <T,>(list: T[]) => list[Math.floor(random() * list.length)]
  const objects = (v: LookVerb) => Object.keys(v.objects)
  const of = (v: LookVerb, not?: LookPicture): LookPicture => {
    const who = WHO.filter((w) => w !== not?.who)
    const what = objects(v).filter((o) => o !== not?.object)
    return { who: any(who), verb: v.id, object: any(what.length ? what : objects(v)) }
  }
  const pick = (verb: LookVerb, right: LookPicture, wrong: LookPicture[]): Step => {
    const options = shuffled([right, ...wrong], random)
    return { kind: 'pick', verb: verb.id, text: sentence(verb, right), options, answer: options.indexOf(right) }
  }

  const steps: Step[] = []
  const met: LookVerb[] = []
  const last = new Map<string, LookPicture>()
  for (const verb of unit.verbs) {
    const one = of(verb)
    const two = of(verb, one)
    last.set(verb.id, two)
    steps.push({ kind: 'meet', verb, picture: one, text: sentence(verb, one) }, { kind: 'meet', verb, picture: two, text: sentence(verb, two) })
    // Two pictures of one person, so that only the action tells them apart.
    const before = met.at(-1) ?? any([...unit.known, verb])
    if (before !== verb) {
      const right = of(verb, two)
      steps.push(pick(verb, right, [{ ...of(before), who: right.who }]))
    }
    met.push(verb)
  }

  // Of everything met: four pictures, which take the whole sentence to tell
  // apart.
  const all = [...unit.verbs, ...unit.known]
  for (const verb of shuffled(unit.verbs, random)) {
    const right = of(verb, last.get(verb.id))
    const other = any(objects(verb).filter((o) => o !== right.object))
    const near: LookPicture =
      other === undefined ? { ...right, who: any(WHO.filter((w) => w !== right.who)) } : { ...right, object: other }
    const others = shuffled(all.filter((v) => v !== verb), random).slice(0, 2)
    steps.push(pick(verb, right, [near, ...others.map((v, i) => (i ? of(v) : { ...of(v), who: right.who }))]))
  }

  // Yes or no, twice, then one or the other, twice.
  const asked = shuffled(unit.verbs, random).slice(0, 4)
  const yesFirst = random() < 0.5
  asked.forEach((verb, i) => {
    const picture = of(verb)
    const he = pronoun(picture.who)
    const told = `${capital(he)} is ${doing(verb, picture)}.`
    const wrong = any(unit.verbs.filter((v) => v !== verb))
    const wrongDoing = doing(wrong, { ...of(wrong), who: picture.who })
    if (i < 2) {
      const yes = (i === 0) === yesFirst
      steps.push({
        kind: 'say',
        verb: verb.id,
        picture,
        text: `Is the ${picture.who} ${yes ? doing(verb, picture) : wrongDoing}?`,
        options: [`Yes, ${he} is.`, `No, ${he} isn’t.`],
        answer: yes ? 0 : 1,
        told,
      })
    } else {
      const options = shuffled([doing(verb, picture), wrongDoing], random)
      steps.push({
        kind: 'say',
        verb: verb.id,
        picture,
        text: `Is ${he} ${options[0]} or ${options[1]}?`,
        options: options.map((o) => `${capital(o)}.`),
        answer: options.indexOf(doing(verb, picture)),
        told,
      })
    }
  })

  for (const line of unit.story) {
    steps.push({ kind: 'story', picture: line.picture, text: line.text })
    if (line.ask) {
      const options = shuffled([line.ask.right, line.ask.wrong], random)
      steps.push({
        kind: 'pick',
        verb: line.ask.right.verb,
        text: line.ask.q,
        options,
        answer: options.findIndex((o) => same(o, line.ask!.right)),
        story: true,
      })
    }
  }
  return steps
}

/** The steps with a missed question to come once more: before the story, or
 *  straight after where it was asked in it. */
export function askedAgain(steps: Step[], at: number): Step[] {
  const q = steps[at] as Question
  if (q.again) return steps
  const story = steps.findIndex((s) => s.kind === 'story')
  const to = at < story ? story : at + 1
  return [...steps.slice(0, to), { ...q, again: true }, ...steps.slice(to)]
}
