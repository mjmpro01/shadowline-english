import type { CSSProperties, ReactNode } from 'react'
import { otherOf } from '../lib/look'
import { ACTIONS, type Span, type Who } from '../lib/lookActions'
import type { LookPicture } from '../repository'
import '../styles/look.css'

/**
 * Nhìn là hiểu's pictures: a person doing something, drawn and moved in SVG.
 *
 * The person is one skeleton for everybody. An angle is from hanging straight
 * down, in degrees, forward (to the right) positive; two angles are the two
 * ends of the movement. lib/lookActions.tsx says how each action bends it and
 * what is around it.
 */

const GROUND = 176
const KID = 0.84

interface Looks {
  skin: string
  hair: string
  top: string
  legs: string
  shoes: string
  /** A dress, down to here from the hip. */
  dress?: number
  kid?: boolean
}

const LOOKS: Record<Who, Looks> = {
  man: { skin: '#eab88f', hair: '#3a2a20', top: '#3f78b5', legs: '#3b4358', shoes: '#2b2019' },
  woman: { skin: '#f0c4a0', hair: '#7a3f22', top: '#c8483f', legs: '#f0c4a0', shoes: '#7c2c28', dress: 26 },
  boy: { skin: '#e2a97e', hair: '#23201f', top: '#4f9a4c', legs: '#8a6438', shoes: '#33445c', kid: true },
  girl: { skin: '#f3cba8', hair: '#d18a28', top: '#8659b8', legs: '#f3cba8', shoes: '#5b3a80', dress: 22, kid: true },
}

const ends = (s: Span): [number, number] => (typeof s === 'number' ? [s, s] : s)

/** Something that turns about its own origin between two angles, clockwise. */
function Turn({ by, x = 0, y = 0, children }: { by: Span; x?: number; y?: number; children?: ReactNode }) {
  const [a, b] = ends(by)
  if (a === b) return <g transform={`translate(${x} ${y}) rotate(${a})`}>{children}</g>
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="lk-move" style={{ '--a': `rotate(${a}deg)`, '--b': `rotate(${b}deg)` } as CSSProperties}>
        {children}
      </g>
    </g>
  )
}

/** Angles added up, end by end. */
const sum = (...all: Span[]): Span => {
  const each = all.map(ends)
  return [each.reduce((n, e) => n + e[0], 0), each.reduce((n, e) => n + e[1], 0)]
}
const minus = (s: Span): Span => [-ends(s)[0], -ends(s)[1]]

/** A skirt hangs half way between the legs. */
const skirt = (one: Span, two: Span): Span => {
  const [a, b] = sum(one, two) as [number, number]
  return [-a / 2, -b / 2]
}

export interface Pose {
  /** Where the hip is, from its place when standing. */
  x?: Span
  y?: Span
  /** The whole body, clockwise. */
  turn?: Span
  lean?: Span
  head?: Span
  /** Shoulder and elbow, hip and knee: the near side, then the far one. */
  arm?: [Span, Span]
  arm2?: [Span, Span]
  leg?: [Span, Span]
  leg2?: [Span, Span]
  face?: 'smile' | 'open' | 'oh' | 'flat' | 'asleep' | 'tight' | 'laugh' | 'sad' | 'yawn'
  /** In the near hand, kept upright, and in the far one. */
  held?: ReactNode
  held2?: ReactNode
  tilt?: Span
}

function Arm({ look, at, bend, body, held, tilt = 0 }: { look: Looks; at: Span; bend: Span; body: Span; held?: ReactNode; tilt?: Span }) {
  return (
    <Turn by={minus(at)} y={-43}>
      <line y2={24} stroke={look.top} strokeWidth={11} />
      <Turn by={minus(bend)} y={24}>
        <line y2={20} stroke={look.skin} strokeWidth={8} />
        {held && (
          <Turn by={sum(at, bend, minus(body), tilt)} y={22}>
            {held}
          </Turn>
        )}
        <circle cy={22} r={5.5} fill={look.skin} />
      </Turn>
    </Turn>
  )
}

function Leg({ look, at, bend }: { look: Looks; at: Span; bend: Span }) {
  const bare = look.kid && !look.dress
  return (
    <Turn by={minus(at)}>
      <line y2={28} stroke={look.legs} strokeWidth={12} />
      <Turn by={minus(bend)} y={28}>
        <line y2={24} stroke={bare ? look.skin : look.legs} strokeWidth={10} />
        <path d="M-6 30v-7h10q9 1 10 7z" fill={look.shoes} />
      </Turn>
    </Turn>
  )
}

function Head({ who, look, face }: { who: Who; look: Looks; face: Pose['face'] }) {
  const dark = '#33231a'
  return (
    <g transform={`scale(${look.kid ? 1.16 : 1})`}>
      {who === 'woman' && <path d="M-3 -39q-20 2 -17 24q1 14 -4 22q12 3 20 -4z" fill={look.hair} />}
      {who === 'girl' && (
        <g fill={look.hair}>
          <path d="M-13 -26q-16 -2 -15 14q0 8 -3 11q13 1 16 -9q2 -8 6 -9z" />
          <circle cx={-14} cy={-25} r={3} fill="#c8483f" />
        </g>
      )}
      <line y1={4} y2={-8} stroke={look.skin} strokeWidth={9} />
      <circle cx={1} cy={-20} r={16.5} fill={look.skin} />
      <circle cx={18} cy={-17} r={2.8} fill={look.skin} />
      <circle cx={-5} cy={-17} r={3.4} fill={look.skin} stroke="#0002" />
      {who === 'man' && <path d="M-15 -16q-6 -22 14 -24q17 -1 18 12q-12 0 -17 -3q-6 3 -8 15z" fill={look.hair} />}
      {who === 'boy' && <path d="M-15 -17q-5 -21 12 -23l3 -4l3 4q15 1 15 13q-6 0 -9 -4q-4 5 -14 3q-3 3 -4 11z" fill={look.hair} />}
      {(who === 'woman' || who === 'girl') && <path d="M-15 -13q-7 -25 14 -27q18 0 19 14q-14 1 -18 -5q-3 12 -15 18z" fill={look.hair} />}
      {face === 'laugh' ? (
        <path d="M4 -20q2.5 -4 5 0M12 -20q2 -4 4 0" fill="none" stroke={dark} strokeWidth={1.8} />
      ) : face === 'asleep' || face === 'tight' || face === 'yawn' ? (
        <path d={face !== 'tight' ? 'M4 -20q2.5 2.5 5 0M12 -20q2 2 4 0' : 'M4 -23l5 2l-5 2M16 -23l-4 2l4 2'} fill="none" stroke={dark} strokeWidth={1.8} />
      ) : (
        <g fill={dark}>
          <circle cx={7} cy={-21} r={2.1} />
          <circle cx={14} cy={-21} r={2.1} />
        </g>
      )}
      {face === 'yawn' ? (
        <ellipse cx={10} cy={-10} rx={4.6} ry={6.4} fill="#7a2b24" />
      ) : face === 'laugh' ? (
        <path d="M4 -14h12q0 8 -6 8q-6 0 -6 -8" fill="#7a2b24" />
      ) : face === 'open' || face === 'tight' ? (
        <ellipse cx={10} cy={-11} rx={4} ry={4.5} fill="#7a2b24" />
      ) : face === 'oh' ? (
        <ellipse cx={11} cy={-11} rx={2.6} ry={3.2} fill="#7a2b24" />
      ) : (
        <path d={face === 'flat' ? 'M6 -11q2 -2 4 0q2 2 4 0' : face === 'sad' ? 'M5 -9q5 -5 10 0' : 'M5 -13q5 5 10 0'} fill="none" stroke={dark} strokeWidth={1.8} />
      )}
    </g>
  )
}

/** A person, their hip where the group is. */
function Person({ who, pose }: { who: Who; pose: Pose }) {
  const look = LOOKS[who]
  const { turn = 0, lean = 0, head = 0, arm = [12, 14], arm2 = [-8, 14], leg = [3, -3], leg2 = [-5, -3] } = pose
  const body = sum(turn, lean)
  const [x1, x2] = ends(pose.x ?? 0)
  const [y1, y2] = ends(pose.y ?? 0)
  const move = { '--a': `translate(${x1}px, ${y1}px)`, '--b': `translate(${x2}px, ${y2}px)` } as CSSProperties
  return (
    <g className={x1 === x2 && y1 === y2 ? 'lk-still' : 'lk-move'} style={move} strokeLinecap="round">
      <Turn by={turn}>
        <Turn by={lean}>
          <Arm look={look} at={arm2[0]} bend={arm2[1]} body={body} held={pose.held2} />
        </Turn>
        <g className="lk-far">
          <Leg look={look} at={leg2[0]} bend={leg2[1]} />
        </g>
        <Leg look={look} at={leg[0]} bend={leg[1]} />
        {look.dress && (
          <Turn by={skirt(leg[0], leg2[0])}>
            <path d={`M-9 -8h18l9 ${look.dress + 6}q-18 6 -36 0z`} fill={look.top} />
          </Turn>
        )}
        <Turn by={lean}>
          <path d="M-10 2q-3 -26 -9 -40q0 -10 11 -11h8q11 1 11 11q-6 14 -3 40z" fill={look.top} transform="translate(-1 0)" />
          <Turn by={head} y={-46}>
            <Head who={who} look={look} face={pose.face ?? 'smile'} />
          </Turn>
          <Arm look={look} at={arm[0]} bend={arm[1]} body={body} held={pose.held} tilt={pose.tilt} />
        </Turn>
      </Turn>
    </g>
  )
}

const PLACES = {
  in: { wall: '#f7ecd6', floor: '#e2cda6' },
  out: { wall: '#d6ebf2', floor: '#b4d391' },
  cold: { wall: '#cfdcea', floor: '#f4f8fb' },
  road: { wall: '#d6ebf2', floor: '#c9c4ba' },
}

/** One picture. `label` says what is in it, where that gives nothing away;
 *  `fills` cuts its sides to fit where it is. */
export function LookScene({ picture, label = '', fills }: { picture: LookPicture; label?: string; fills?: boolean }) {
  const who = picture.who
  const act = ACTIONS[picture.verb](picture.object, who)
  const place = PLACES[act.place ?? 'in']
  const kid = !!LOOKS[who].kid
  const other = otherOf(who)
  const scale = kid ? KID : 1
  return (
    <svg
      viewBox="0 0 240 200"
      preserveAspectRatio={fills ? 'xMidYMid slice' : undefined}
      className="lk-scene"
      data-beat={act.beat ?? 'swing'}
      style={{ '--t': `${act.secs ?? 0.7}s` } as CSSProperties}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <rect width={240} height={200} fill={place.wall} />
      <rect y={GROUND - 6} width={240} height={40} fill={place.floor} />
      <g transform={`translate(120 ${GROUND}) scale(${scale}) translate(-120 ${-GROUND})`}>
        {act.back}
        {act.with && (
          <g transform={`translate(${act.with.at - (LOOKS[other].kid && !kid ? 14 : 0)} ${GROUND}) scale(${(LOOKS[other].kid ? KID : 1) / scale}) scale(-1 1) translate(0 -58)`}>
            <Person who={other} pose={act.with.pose} />
          </g>
        )}
        <g transform={`translate(${act.at ?? 110} ${GROUND - 58})`}>
          <Person who={who} pose={act.pose} />
        </g>
        {act.front}
      </g>
    </svg>
  )
}
