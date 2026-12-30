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

/** Actions that one picture may show both of: somebody reading is sitting. The
 *  two are never set against each other. */
const BOTH: [string, string][] = [
  ...['read', 'write', 'type', 'sew', 'raise', 'play'].map((v): [string, string] => ['sit', v]),
  ...['carry', 'tiptoe', 'push', 'pull'].map((v): [string, string] => ['walk', v]),
  ['jump', 'skip'],
  ['pick', 'smell'],
  ['hide', 'crawl'],
  ['sing', 'play'],
  ['eat', 'taste'],
  ['cut', 'chop'],
  ['cook', 'mix'],
  ['give', 'pay'],
  ['wave', 'raise'],
  ['wake', 'yawn'],
  ['wake', 'stretch'],
  ['yawn', 'stretch'],
  ['wash', 'wipe'],
  ['listen', 'dance'],
]
const apart = (a: string, b: string) => a !== b && !BOTH.some(([x, y]) => (x === a && y === b) || (x === b && y === a))

/** What questions are made of, from a list of actions to choose others from. */
function maker(all: LookVerb[], random: Random) {
  const any = <T,>(list: T[]) => list[Math.floor(random() * list.length)]
  const objects = (v: LookVerb) => Object.keys(v.objects)
  /** A picture of an action, of somebody and something else than `not`. */
  const of = (v: LookVerb, not?: LookPicture): LookPicture => {
    const who = WHO.filter((w) => w !== not?.who)
    const what = objects(v).filter((o) => o !== not?.object)
    return { who: any(who), verb: v.id, object: any(what.length ? what : objects(v)) }
  }
  const others = (verb: LookVerb, n: number) => shuffled(all.filter((v) => apart(v.id, verb.id)), random).slice(0, n)
  const pick = (verb: LookVerb, right: LookPicture, wrong: LookPicture[]): Step => {
    const options = shuffled([right, ...wrong], random)
    return { kind: 'pick', verb: verb.id, text: sentence(verb, right), options, answer: options.indexOf(right) }
  }
  /** One of four pictures, which takes the whole sentence to tell apart. */
  const four = (verb: LookVerb, not?: LookPicture): Step => {
    const right = of(verb, not)
    const other = any(objects(verb).filter((o) => o !== right.object))
    const near: LookPicture =
      other === undefined ? { ...right, who: any(WHO.filter((w) => w !== right.who)) } : { ...right, object: other }
    return pick(verb, right, [near, ...others(verb, 2).map((v, i) => (i ? of(v) : { ...of(v), who: right.who }))])
  }
  const say = (verb: LookVerb, picture: LookPicture, text: string, options: string[], right: string): Step => ({
    kind: 'say',
    verb: verb.id,
    picture,
    text,
    options,
    answer: options.indexOf(right),
    told: `${capital(pronoun(picture.who))} is ${doing(verb, picture)}.`,
  })
  /** What else somebody might be said to be doing. */
  const wrongly = (verb: LookVerb, picture: LookPicture, n: number) =>
    others(verb, n).map((v) => doing(v, { ...of(v), who: picture.who }))
  const yesNo = (verb: LookVerb, yes: boolean): Step => {
    const picture = of(verb)
    const he = pronoun(picture.who)
    const options = [`Yes, ${he} is.`, `No, ${he} isn’t.`]
    return say(verb, picture, `Is the ${picture.who} ${yes ? doing(verb, picture) : wrongly(verb, picture, 1)[0]}?`, options, options[yes ? 0 : 1])
  }
  const either = (verb: LookVerb): Step => {
    const picture = of(verb)
    const right = doing(verb, picture)
    const two = shuffled([right, ...wrongly(verb, picture, 1)], random)
    return say(verb, picture, `Is ${pronoun(picture.who)} ${two[0]} or ${two[1]}?`, two.map((o) => `${capital(o)}.`), `${capital(right)}.`)
  }
  /** What somebody is doing, or for an action done to several things, to what. */
  const what = (verb: LookVerb): Step => {
    const picture = of(verb)
    const thing = (object: string) => `${capital(doing(verb, { ...picture, object }).slice(verb.ing.length + 1))}.`
    // "What is he eating?", but not "What is he pointing?".
    if (objects(verb).length > 1 && objects(verb).every((o) => /^(a|an|the|some|\{poss\}) /.test(verb.objects[o]))) {
      const options = shuffled(objects(verb).map(thing), random)
      return say(verb, picture, `What is the ${picture.who} ${verb.ing}?`, options, thing(picture.object))
    }
    const right = doing(verb, picture)
    const options = shuffled([right, ...wrongly(verb, picture, 2)], random)
    return say(verb, picture, `What is the ${picture.who} doing?`, options.map((o) => `${capital(o)}.`), `${capital(right)}.`)
  }
  return { any, of, pick, four, yesNo, either, what }
}

/** How many questions a round of practice has. */
export const PRACTICE = 15

/** Questions on actions learnt before, always other ones. */
export function practiceOf(verbs: LookVerb[], random: Random = Math.random): Step[] {
  const make = maker(verbs, random)
  const asked: LookVerb[] = []
  while (asked.length < PRACTICE) asked.push(...shuffled(verbs, random))
  return asked.slice(0, PRACTICE).map((verb, i) => {
    // Half of them by ear, the others taking turns.
    if (i % 2 === 0) return make.four(verb)
    const turn = ((i - 1) / 2) % 3
    return turn === 0 ? make.what(verb) : turn === 1 ? make.yesNo(verb, random() < 0.5) : make.either(verb)
  })
}

export function stepsOf(unit: LookUnit, random: Random = Math.random): Step[] {
  if (!unit.story.length) return practiceOf(unit.verbs, random)
  const mine = maker(unit.verbs, random)
  const all = maker([...unit.verbs, ...unit.known], random)

  const steps: Step[] = []
  const met: LookVerb[] = []
  const last = new Map<string, LookPicture>()
  for (const verb of unit.verbs) {
    const one = mine.of(verb)
    const two = mine.of(verb, one)
    last.set(verb.id, two)
    steps.push({ kind: 'meet', verb, picture: one, text: sentence(verb, one) }, { kind: 'meet', verb, picture: two, text: sentence(verb, two) })
    // Two pictures of one person, so that only the action tells them apart.
    const before = met.at(-1) ?? mine.any(unit.known.filter((v) => apart(v.id, verb.id)))
    if (before) {
      const right = mine.of(verb, two)
      steps.push(mine.pick(verb, right, [{ ...mine.of(before), who: right.who }]))
    }
    met.push(verb)
  }

  // Of everything met, by ear.
  for (const verb of shuffled(unit.verbs, random)) steps.push(all.four(verb, last.get(verb.id)))

  // Yes or no, one or the other, and what: two of each.
  const yesFirst = random() < 0.5
  const turns = [...shuffled(unit.verbs, random), mine.any(unit.verbs)]
  turns.forEach((verb, i) => {
    steps.push(i < 2 ? mine.yesNo(verb, (i === 0) === yesFirst) : i < 4 ? mine.either(verb) : mine.what(verb))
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
 *  straight after where it was asked in it; last, where there is none. */
export function askedAgain(steps: Step[], at: number): Step[] {
  const q = steps[at] as Question
  if (q.again) return steps
  const story = steps.findIndex((s) => s.kind === 'story')
  const to = story < 0 ? steps.length : at < story ? story : at + 1
  return [...steps.slice(0, to), { ...q, again: true }, ...steps.slice(to)]
}
