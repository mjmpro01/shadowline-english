import type { CSSProperties, ReactNode } from 'react'
import {
  Arrow,
  At,
  Bag,
  Ball,
  Balloon,
  Bed,
  Bike,
  Bowl,
  Box,
  BusStop,
  Camera,
  Candles,
  Cart,
  Cat,
  Chair,
  Chicken,
  Clock,
  Cloth,
  Crash,
  Cup,
  Dog,
  Drops,
  Drum,
  Flame,
  Flower,
  Food,
  Gift,
  Glasses,
  Go,
  Guitar,
  Hat,
  Ladder,
  Laptop,
  Leaf,
  Mirror,
  Motorbike,
  Notes,
  Opening,
  Passing,
  Phone,
  Piano,
  Picture,
  Rising,
  Road,
  Sapling,
  Shine,
  Sink,
  Sofa,
  Soil,
  Steam,
  Stick,
  Table,
  Tree,
  Wind,
} from '../components/LookProps'
import type { Pose } from '../components/LookScene'
import { DRINK } from './look'

/** Nhìn là hiểu: how each action looks. LookScene.tsx draws it. The ground is
 *  at 176, and the hip of somebody standing at 118, 110 from the left. */

export type Who = 'man' | 'woman' | 'boy' | 'girl'
/** Still, or the two ends of a movement. */
export type Span = number | [number, number]

export interface Action {
  pose: Pose
  /** Where they stand. */
  at?: number
  place?: 'in' | 'out' | 'cold' | 'road'
  /** once: from the first end to the second, then again. */
  beat?: 'swing' | 'once'
  secs?: number
  back?: ReactNode
  front?: ReactNode
  /** Somebody else, facing them. */
  with?: { at: number; pose: Pose }
}

/** Sitting on that chair. */
const SEATED: Pose = { y: 27, leg: [84, -84], leg2: [80, -80] }
const WOOD = '#a9713f'

const WALK: Pose = {
  leg: [[-26, 28], [-26, -6]],
  leg2: [[28, -26], [-6, -26]],
  arm: [[28, -26], 18],
  arm2: [[-26, 28], 18],
}
/** To the mouth, and away from it. */
const TO_MOUTH: [Span, Span] = [[46, 62], [82, 112]]

export const ACTIONS: Record<string, (object: string, who: Who) => Action> = {
  // Moving
  walk: () => ({ place: 'out', secs: 0.65, pose: WALK, back: <Road secs={1.4} /> }),
  run: () => ({
    place: 'out',
    secs: 0.28,
    at: 118,
    pose: {
      y: [-2, -9],
      lean: 14,
      face: 'open',
      leg: [[-42, 62], [-68, -28]],
      leg2: [[62, -42], [-28, -68]],
      arm: [[52, -52], 92],
      arm2: [[-52, 52], 92],
    },
    back: (
      <>
        <Road secs={0.4} />
        <Wind x={36} y={78} />
      </>
    ),
  }),
  jump: () => ({
    place: 'out',
    secs: 0.5,
    pose: {
      y: [10, -40],
      face: 'open',
      leg: [[48, 14], [-82, -30]],
      leg2: [[44, -14], [-78, -30]],
      arm: [[-36, 150], 10],
      arm2: [[-40, 165], 10],
    },
    back: (
      <>
        <ellipse cx={112} cy={180} rx={30} ry={5} fill="#0002" />
        <Arrow x={176} y={130} r={-90} long={40} />
      </>
    ),
  }),
  sit: () => ({
    secs: 1.6,
    pose: { ...SEATED, head: [-2, 5], arm: [34, 34], arm2: [30, 34] },
    back: <Chair />,
  }),
  sleep: () => ({
    secs: 1.8,
    at: 122,
    pose: { y: [12, 10], turn: -90, face: 'asleep', arm: [10, 6], arm2: [6, 6], leg: [0, 0], leg2: [0, 0] },
    back: (
      <>
        <rect x={150} y={28} width={54} height={50} fill="#2f3f66" stroke="#fff" strokeWidth={5} />
        <path d="M184 40a13 13 0 1 0 6 20a11 11 0 0 1 -6 -20" fill="#ffe28a" />
        <Bed />
      </>
    ),
    front: (
      <>
        <path d="M104 116q50 -10 108 2v32h-108z" fill="#6f8fc4" />
        <path d="M104 116q8 -2 14 -3v37h-14z" fill="#dfe8f6" />
        {[0, 1, 2].map((i) => (
          <Rising key={i} x={72 + i * 15} y={92 - i * 16} late={i * 0.7}>
            <path d="M0 0h10l-10 12h10" fill="none" stroke="#5a6f9c" strokeWidth={3.5} strokeLinejoin="round" />
          </Rising>
        ))}
      </>
    ),
  }),

  // Food and drink
  eat: (object) => ({
    secs: 0.9,
    at: 104,
    pose: { face: 'open', arm: TO_MOUTH, arm2: [20, 50], held: <At x={2} y={-2}><Food of={object} /></At> },
    back: (
      <>
        <Table />
        <ellipse cx={180} cy={116} rx={24} ry={5} fill="#fff" stroke="#9fb0b8" strokeWidth={2} />
        <At x={180} y={106}><Food of={object} /></At>
      </>
    ),
  }),
  drink: (object) => ({
    secs: 1.1,
    at: 104,
    pose: {
      face: 'oh',
      head: [2, -14],
      arm: [[46, 62], [82, 104]],
      arm2: [6, 20],
      tilt: [0, -62],
      held: <At x={4} y={-2} s={1.15}><Cup of={object} /></At>,
    },
    back: <Table />,
  }),
  cut: (object) => ({
    secs: 0.35,
    at: 104,
    pose: {
      lean: 8,
      head: 14,
      arm: [[34, 42], [50, 34]],
      arm2: [44, 36],
      held: (
        <g>
          <path d="M0 0h10" stroke="#3b2a1e" strokeWidth={6} strokeLinecap="round" />
          <path d="M10 -3h30q-4 10 -14 10h-16z" fill="#dfe6ea" stroke="#7d8a92" strokeWidth={1.5} />
        </g>
      ),
    },
    back: (
      <>
        <Table />
        <rect x={146} y={113} width={62} height={6} rx={2} fill="#e6c48f" />
        <At x={170} y={103} s={1.2}><Food of={object} /></At>
        <At x={198} y={106} s={0.8}><Food of={object} /></At>
      </>
    ),
  }),
  pour: (object) => ({
    secs: 1.3,
    at: 100,
    pose: {
      head: 10,
      arm: [[68, 74], 20],
      arm2: [10, 20],
      tilt: [66, 78],
      held: (
        <g transform="translate(8 -2)">
          <path d="M-13 -16h22l6 -5l-3 12v25h-25z" fill="#ffffffcc" stroke="#7b98a6" strokeWidth={2.5} />
          <path d="M-12 -6h23v21h-23z" fill={DRINK[object]} />
        </g>
      ),
    },
    back: (
      <>
        <Table />
        <path d="M175 88v26" stroke={object === 'milk' ? '#fff' : DRINK[object]} strokeWidth={6} strokeLinecap="round" />
        <At x={176} y={105}><Cup of={object} /></At>
      </>
    ),
  }),
  cook: (object) => ({
    secs: 0.55,
    at: 98,
    pose: {
      head: 10,
      arm: [[46, 58], [44, 30]],
      arm2: [10, 24],
      held: <path d="M0 2l26 14m0 -4l10 6l-5 6l-9 -6" stroke="#5f6b76" strokeWidth={5} fill="#5f6b76" strokeLinecap="round" />,
    },
    back: (
      <>
        <rect x={138} y={122} width={86} height={54} fill="#e9edf0" stroke="#9fb0b8" strokeWidth={3} />
        <rect x={152} y={136} width={58} height={28} rx={4} fill="#59636b" />
        <path d="M160 119q6 -9 11 0q6 -10 11 0q6 -9 12 0" fill="#ef7d2b" />
        {object === 'soup' ? (
          <>
            <path d="M154 90h50v26h-50z" fill="#5f6b76" />
            <ellipse cx={179} cy={90} rx={25} ry={5} fill="#e88a3a" />
            <path d="M146 98h8M204 98h8" stroke="#3b444b" strokeWidth={5} strokeLinecap="round" />
          </>
        ) : (
          <>
            <path d="M150 104h54l-5 11h-44zM204 106h24" fill="#3b444b" stroke="#3b444b" strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
            {object === 'fish' ? (
              <path d="M160 100q16 -13 30 0l9 -7v13l-9 -5q-14 9 -30 -1z" fill="#6fa3b8" stroke="#3f6f84" strokeWidth={1.5} />
            ) : (
              <>
                <ellipse cx={177} cy={101} rx={18} ry={4} fill="#fff" />
                <ellipse cx={177} cy={98} rx={7} ry={4.5} fill="#f7b52b" />
              </>
            )}
          </>
        )}
        <Steam x={166} y={84} />
      </>
    ),
  }),

  // Things
  open: (object) => ({
    beat: 'once',
    secs: 2.2,
    at: 108,
    pose: { arm: object === 'box' ? [[48, 100], [22, 6]] : [[72, 56], [6, 40]], arm2: [6, 14], leg: [10, -4], leg2: [-10, -4] },
    back: <Opening object={object} shut={false} />,
  }),
  close: (object) => ({
    beat: 'once',
    secs: 2.2,
    at: 108,
    pose: { arm: object === 'box' ? [[100, 48], [6, 22]] : [[56, 72], [40, 6]], arm2: [6, 14], leg: [10, -4], leg2: [-10, -4] },
    back: <Opening object={object} shut />,
  }),
  push: (object) => ({
    beat: 'once',
    secs: 2,
    at: 88,
    pose: {
      x: [-28, 22],
      y: 6,
      lean: 26,
      face: 'flat',
      arm: [90, 8],
      arm2: [84, 8],
      leg: [[34, 6], [-28, -14]],
      leg2: [[-24, -38], [-10, -8]],
    },
    back: <Arrow x={76} y={20} long={84} />,
    front: (
      <Go from={[118, 176]} to={[168, 176]}>
        {object === 'cart' ? <Cart /> : <g transform="translate(0 0) scale(1.15 1.5)"><Box /></g>}
      </Go>
    ),
  }),
  pull: (object) => ({
    beat: 'once',
    secs: 2,
    at: 88,
    pose: {
      x: [22, -28],
      y: 8,
      lean: -24,
      face: 'flat',
      arm: [58, 6],
      arm2: [54, 6],
      leg: [[34, 44], [-10, -26]],
      leg2: [[-4, 14], [-34, -20]],
    },
    back: <Arrow x={160} y={20} r={180} long={84} />,
    front: (
      <Go from={[168, 176]} to={[118, 176]}>
        {object !== 'cart' && <path d="M-26 -80L4 -36" stroke="#8a6a3c" strokeWidth={4} strokeLinecap="round" />}
        {object === 'cart' ? <g transform="translate(-26 0)"><Cart /></g> : <g transform="scale(1.1)"><Box /></g>}
      </Go>
    ),
  }),
  carry: (object) => ({
    secs: 0.6,
    pose:
      object === 'bag'
        ? { ...WALK, lean: 5, arm: [8, 4], held: <Bag /> }
        : { ...WALK, lean: -6, arm: [30, 62], arm2: [34, 60], held2: <g transform="translate(-14 12)"><Box s={0.9} /></g> },
    back: <Road secs={1.4} />,
  }),

  // The morning
  wake: () => ({
    beat: 'once',
    secs: 2.8,
    at: 120,
    pose: {
      y: 14,
      lean: [-84, -6],
      face: 'open',
      leg: [88, 0],
      leg2: [88, 0],
      arm: [[10, 158], [6, 24]],
      arm2: [[6, 172], [6, 20]],
    },
    back: (
      <>
        <rect x={156} y={26} width={58} height={52} fill="#bfe6f5" stroke="#fff" strokeWidth={5} />
        <circle cx={186} cy={54} r={13} fill="#ffc93a" />
        <path d="M186 34v-4M186 78v-4M166 54h-4M210 54h-4M172 40l-3 -3M200 40l3 -3" stroke="#ffc93a" strokeWidth={3} strokeLinecap="round" />
        <Bed />
      </>
    ),
    front: (
      <>
        <path d="M112 118q50 -8 100 2v30h-100z" fill="#6f8fc4" />
        <path d="M112 118q8 -2 14 -3v35h-14z" fill="#dfe8f6" />
        <Arrow x={62} y={74} r={-60} long={26} />
      </>
    ),
  }),
  brush: (object) => ({
    secs: 0.22,
    pose:
      object === 'hair'
        ? {
            arm: [[126, 136], [86, 100]],
            arm2: [4, 14],
            held: (
              <g transform="rotate(18)">
                <rect x={-14} y={-5} width={24} height={9} rx={4} fill="#8659b8" />
                <path d="M-11 5v6M-6 5v6M-1 5v6M4 5v6" stroke="#4e3270" strokeWidth={2} />
              </g>
            ),
          }
        : {
            face: 'open',
            arm: [[78, 72], [100, 108]],
            arm2: [4, 14],
            held: (
              <g transform="translate(0 -3)">
                <path d="M10 0h-24" stroke="#2f9ec4" strokeWidth={4} strokeLinecap="round" />
                <rect x={-15} y={-7} width={9} height={7} fill="#fff" stroke="#9fb0b8" />
                <circle cx={-14} cy={-9} r={3.5} fill="#fff" stroke="#bcd" />
                <circle cx={-9} cy={-11} r={2.5} fill="#fff" stroke="#bcd" />
              </g>
            ),
          },
    at: 112,
    back: <Mirror />,
  }),
  wash: (object) => ({
    secs: 0.35,
    at: 100,
    pose:
      object === 'face'
        ? { lean: 16, head: 8, face: 'asleep', arm: [[84, 92], [112, 104]], arm2: [[92, 84], [104, 112]] }
        : {
            lean: 12,
            head: 14,
            arm: [[42, 52], [38, 26]],
            arm2: [[52, 42], [26, 38]],
            held2: object === 'plate' ? <ellipse cx={6} cy={0} rx={9} ry={17} fill="#fff" stroke="#4c9fd0" strokeWidth={3} /> : undefined,
          },
    back: <Sink />,
    front: (
      <>
        {object === 'face' ? (
          <Drops at={[[128, 72], [142, 62], [146, 82], [136, 92]]} />
        ) : (
          <g fill="#ffffffdd" stroke="#a8c8d6">
            <circle cx={156} cy={98} r={5} />
            <circle cx={176} cy={100} r={4} />
            <circle cx={148} cy={108} r={4} />
            <circle cx={182} cy={110} r={5} />
          </g>
        )}
      </>
    ),
  }),
  puton: (object) => ({
    beat: 'once',
    secs: 2.2,
    pose:
      object === 'hat'
        ? { arm: [[56, 150], [30, 60]], arm2: [4, 14], held: <Hat /> }
        : { arm: [[56, 95], [30, 118]], arm2: [4, 14], held: <Glasses /> },
    back: (
      <>
        <Mirror />
        <Arrow x={158} y={92} r={-120} long={24} />
      </>
    ),
  }),
  takeoff: (object) => ({
    beat: 'once',
    secs: 2.2,
    pose:
      object === 'hat'
        ? { arm: [[150, 56], [60, 30]], arm2: [4, 14], held: <Hat /> }
        : { arm: [[95, 56], [118, 30]], arm2: [4, 14], held: <Glasses /> },
    back: (
      <>
        <Mirror />
        <Arrow x={142} y={44} r={50} long={24} />
      </>
    ),
  }),

  // Free time
  read: (object) => ({
    secs: 1.8,
    pose: {
      ...SEATED,
      head: [10, 15],
      arm: [42, 56],
      arm2: [44, 60],
      held:
        object === 'book' ? (
          <g transform="translate(6 -8) rotate(-20)">
            <path d="M0 0l-15 -13v20l15 11l15 -11v-20z" fill="#c8483f" stroke="#7c2c28" strokeWidth={2.5} strokeLinejoin="round" />
            <path d="M0 0v18" stroke="#7c2c28" strokeWidth={2.5} />
          </g>
        ) : (
          <g transform="translate(6 -8) rotate(-14)">
            <rect x={-18} y={-22} width={36} height={42} fill="#f6f4ee" stroke="#777" strokeWidth={2} />
            <path d="M-13 -15h26" stroke="#333" strokeWidth={5} />
            <path d="M-13 -6h11M-13 0h11M-13 6h11M-13 12h11M3 6h10M3 12h10" stroke="#999" strokeWidth={2} />
            <rect x={3} y={-7} width={10} height={9} fill="#999" />
          </g>
        ),
    },
    back: <Chair />,
  }),
  write: () => ({
    secs: 0.45,
    at: 98,
    pose: {
      ...SEATED,
      lean: 12,
      head: 14,
      arm: [[44, 54], [40, 32]],
      arm2: [30, 56],
      held: <path d="M-2 10l9 -26" stroke="#2f5fa8" strokeWidth={4.5} strokeLinecap="round" />,
    },
    back: (
      <>
        <Chair x={80} />
        <Table x={122} y={134} w={100} />
        <path d="M134 129l8 -8h48l8 8z" fill="#fff" stroke="#9fb0b8" strokeWidth={2} />
        <path d="M148 125h22M162 128h20" stroke="#2f5fa8" strokeWidth={1.8} />
        <rect x={200} y={117} width={20} height={13} fill="#fff" stroke="#c8483f" strokeWidth={2} />
        <path d="M200 117l10 8l10 -8" fill="none" stroke="#c8483f" strokeWidth={2} />
      </>
    ),
  }),
  paint: (object) => ({
    secs: 0.6,
    at: 96,
    pose: {
      arm: object === 'wall' ? [[76, 128], [16, 8]] : [[66, 84], [22, 26]],
      arm2: [18, 60],
      held:
        object === 'wall' ? (
          <g>
            <path d="M0 0h16" stroke="#5f6b76" strokeWidth={4} />
            <rect x={14} y={-14} width={11} height={28} rx={4} fill="#e8577e" />
          </g>
        ) : (
          <g>
            <path d="M-6 3l22 -9" stroke={WOOD} strokeWidth={4} strokeLinecap="round" />
            <path d="M15 -6l8 -4" stroke="#e8577e" strokeWidth={6} strokeLinecap="round" />
          </g>
        ),
      held2: object === 'wall' ? undefined : (
        <g>
          <ellipse rx={15} ry={8} fill="#d9a868" />
          <circle cx={-7} cy={-2} r={3} fill="#c8483f" />
          <circle cx={1} cy={-4} r={3} fill="#4c9fd0" />
          <circle cx={8} cy={-1} r={3} fill="#5aa04a" />
        </g>
      ),
    },
    back:
      object === 'wall' ? (
        <>
          <rect x={160} y={0} width={80} height={170} fill="#f3a6ba" />
          <path d="M160 0v170" stroke="#0002" strokeWidth={3} />
          <path d="M160 0h-9v44h9M160 60h-12v36h12" fill="#f3a6ba" />
          <path d="M196 152h30v24h-30z" fill="#e8577e" stroke="#7c2c4a" strokeWidth={3} />
        </>
      ) : (
        <>
          <path d="M164 176l20 -124l20 124M184 90v80" stroke={WOOD} strokeWidth={5} strokeLinecap="round" fill="none" />
          <rect x={152} y={52} width={66} height={62} fill="#fff" stroke="#b5763e" strokeWidth={4} />
          <path d="M156 110l18 -24l13 13l9 -9l18 20z" fill="#5aa04a" />
          <circle cx={200} cy={68} r={7} fill="#ffd34d" />
        </>
      ),
  }),
  sing: () => ({
    secs: 0.8,
    pose: {
      head: [-6, 8],
      face: 'open',
      arm: [76, 118],
      arm2: [[40, 80], 20],
      held: (
        <g transform="translate(-1 -3) rotate(24)">
          <path d="M0 16V0" stroke="#333" strokeWidth={6} strokeLinecap="round" />
          <circle cy={-4} r={6.5} fill="#8a8f98" stroke="#333" strokeWidth={2} />
        </g>
      ),
    },
    back: <Notes />,
  }),
  dance: () => ({
    secs: 0.42,
    pose: {
      x: [-10, 10],
      y: [0, -5],
      lean: [-14, 14],
      head: [10, -10],
      face: 'open',
      arm: [[60, 158], [70, 20]],
      arm2: [[-158, -60], [-20, -70]],
      leg: [[8, 46], [-4, -74]],
      leg2: [[-24, -8], [-4, -4]],
    },
    back: <Notes />,
  }),

  // Outside
  ride: (object) =>
    object === 'bike'
      ? {
          place: 'road',
          secs: 0.5,
          at: 92,
          pose: { y: -10, lean: 26, arm: [60, 6], arm2: [54, 8], leg: [[72, 30], [-78, -22]], leg2: [[30, 72], [-22, -78]] },
          back: (
            <>
              <Road secs={0.7} />
              <At x={116} y={180}><Bike /></At>
            </>
          ),
        }
      : {
          place: 'road',
          secs: 0.2,
          at: 92,
          pose: { y: [4, 3], lean: 6, arm: [64, 10], arm2: [58, 12], leg: [72, -62], leg2: [68, -60] },
          back: (
            <>
              <Road secs={0.35} />
              <Wind x={14} y={86} />
              <At x={114} y={180}><Motorbike /></At>
            </>
          ),
        },
  throw: () => ({
    place: 'out',
    beat: 'once',
    secs: 1.6,
    at: 76,
    pose: { lean: [-14, 14], arm: [[196, 84], [40, 4]], arm2: [[60, -20], 20], leg: [[24, 30], -14], leg2: [[-8, -26], -8] },
    front: (
      <>
        <Go from={[58, 34]} to={[212, 62]}><Ball /></Go>
        <Arrow x={142} y={32} r={8} long={44} />
      </>
    ),
  }),
  catch: () => ({
    place: 'out',
    beat: 'once',
    secs: 1.6,
    at: 76,
    pose: { lean: [-4, -8], face: 'open', arm: [[96, 74], [6, 34]], arm2: [[104, 84], [6, 30]], leg: [16, -14], leg2: [-20, -8] },
    front: (
      <>
        <Go from={[222, 30]} to={[122, 72]}><Ball /></Go>
        <Arrow x={212} y={76} r={157} long={44} />
      </>
    ),
  }),
  kick: () => ({
    place: 'out',
    beat: 'once',
    secs: 1.4,
    at: 78,
    pose: { lean: [8, -14], arm: [[40, -40], 20], arm2: [[-40, 60], 20], leg: [[-48, 74], [-62, -4]], leg2: [-4, -6] },
    front: (
      <>
        <Go from={[108, 166]} to={[214, 116]} turn={[0, 200]}><Ball /></Go>
        <Arrow x={158} y={116} r={-24} long={36} />
      </>
    ),
  }),
  swim: () => ({
    place: 'out',
    secs: 0.7,
    at: 92,
    pose: { y: [20, 24], turn: 80, head: -56, face: 'open', arm: [[196, 60], 6], arm2: [[60, 190], 6], leg: [[-14, 14], -8], leg2: [[14, -14], -8] },
    back: <rect y={112} width={280} height={100} x={-20} fill="#5fb4dd" />,
    front: (
      <>
        <rect y={146} width={280} height={60} x={-20} fill="#5fb4ddcc" />
        <Passing secs={1.6}>
          {[-30, 30, 90, 150, 210, 270].map((x) => (
            <path key={x} d={`M${x} 146q15 -12 30 0q15 12 30 0`} fill="none" stroke="#fff" strokeWidth={5} />
          ))}
        </Passing>
        <Drops at={[[196, 116], [206, 126], [30, 134], [22, 124]]} />
      </>
    ),
  }),

  // Jobs at home
  sweep: () => ({
    secs: 0.6,
    at: 100,
    pose: {
      lean: 12,
      head: 10,
      arm: [[26, 50], [30, 24]],
      arm2: [[42, 66], [50, 40]],
      tilt: [16, -16],
      held: (
        <g>
          <path d="M-2 -40v74" stroke={WOOD} strokeWidth={5} strokeLinecap="round" />
          <path d="M-8 34h12l7 24h-26z" fill="#e0b04a" stroke="#a97c1c" strokeWidth={2} />
        </g>
      ),
    },
    back: (
      <g fill="#b9a688">
        <circle cx={182} cy={170} r={5} />
        <circle cx={194} cy={164} r={4} />
        <circle cx={204} cy={171} r={6} />
        <circle cx={190} cy={173} r={4} />
      </g>
    ),
  }),
  water: () => ({
    secs: 1.2,
    place: 'out',
    at: 84,
    pose: {
      head: 12,
      arm: [[60, 66], 20],
      arm2: [4, 14],
      tilt: [16, 26],
      held: (
        <g>
          <path d="M-14 4q0 -14 14 -12" fill="none" stroke="#2c6d96" strokeWidth={4} />
          <path d="M-8 2h28v24h-28z" fill="#4c9fd0" stroke="#2c6d96" strokeWidth={2.5} />
          <path d="M20 20l20 -16m-5 -5l11 11" stroke="#2c6d96" strokeWidth={5} strokeLinecap="round" />
        </g>
      ),
    },
    front: (
      <>
        <Drops at={[[172, 116], [180, 126], [188, 118], [194, 130], [182, 138]]} />
        {[164, 186, 208].map((x) => (
          <At key={x} x={x} y={178}><Flower s={0.95} /></At>
        ))}
      </>
    ),
  }),
  hang: (object) => ({
    beat: 'once',
    secs: 2.2,
    at: 126,
    pose: { head: -14, arm: [[84, 132], [30, 10]], arm2: [[96, 146], [30, 10]], y: [0, -4] },
    back: <circle cx={177} cy={40} r={3.5} fill="#5f6b76" />,
    front: (
      <>
        <Go from={[178, 92]} to={[178, 60]}>
          <path d="M-14 -18l14 -9l14 9" fill="none" stroke="#5f6b76" strokeWidth={2.5} />
          {object === 'clock' ? <Clock /> : <Picture />}
        </Go>
        <Arrow x={220} y={98} r={-90} long={34} />
      </>
    ),
  }),
  fix: (object) => ({
    secs: 0.3,
    at: 74,
    pose: {
      y: 28,
      lean: 16,
      head: 8,
      leg: [86, -86],
      leg2: [-2, -84],
      arm: object === 'bike' ? [[52, 62], [30, 12]] : [[70, 50], [60, 20]],
      arm2: [44, 26],
      held:
        object === 'bike' ? (
          <path d="M-2 4l18 -10m6 -8q-8 2 -6 9q5 5 11 0" fill="none" stroke="#6d7a84" strokeWidth={5} strokeLinecap="round" />
        ) : (
          <g>
            <path d="M-4 4l22 -8" stroke={WOOD} strokeWidth={5} strokeLinecap="round" />
            <path d="M14 -14l8 18" stroke="#4d5860" strokeWidth={10} />
          </g>
        ),
    },
    back: object === 'bike' ? <At x={176} y={178} s={0.92}><Bike still /></At> : <Chair x={146} />,
    front: (
      <g>
        <path d="M14 176v-14h34v14z" fill="#c8483f" />
        <path d="M22 162q0 -9 9 -9q9 0 9 9" fill="none" stroke="#7c2c28" strokeWidth={4} />
      </g>
    ),
  }),
  climb: (object) => ({
    place: 'out',
    secs: 0.8,
    at: 138,
    pose: {
      y: [8, -18],
      arm: [[96, 150], [40, 14]],
      arm2: [[150, 100], [14, 40]],
      leg: [[70, 22], [-70, -20]],
      leg2: [[22, 66], [-20, -64]],
    },
    back:
      object === 'tree' ? (
        <>
          <path d="M160 178q8 -60 2 -130h32q-6 70 6 130z" fill="#8a5a30" />
          <path d="M170 160q3 -40 0 -80M184 168q-3 -30 0 -60" stroke="#6d4320" strokeWidth={3} fill="none" />
          <g fill="#5aa04a">
            <circle cx={150} cy={24} r={30} />
            <circle cx={186} cy={14} r={34} />
            <circle cx={214} cy={34} r={28} />
          </g>
          <Arrow x={106} y={90} r={-90} long={40} />
        </>
      ) : (
        <>
          <Ladder />
          <Arrow x={96} y={90} r={-90} long={40} />
        </>
      ),
  }),

  // Oh no
  drop: (object) => ({
    beat: 'once',
    secs: 1.6,
    at: 92,
    pose: { face: 'oh', lean: [0, 8], head: [0, 16], arm: [[62, 70], [28, 10]], arm2: [[56, 78], [30, 6]] },
    front: (
      <>
        <Go from={[142, 86]} to={[152, 166]} turn={[0, 70]}>
          {object === 'phone' ? (
            <g>
              <rect x={-9} y={-16} width={18} height={32} rx={4} fill="#26303a" />
              <rect x={-6} y={-11} width={12} height={21} fill="#7cc4ea" />
            </g>
          ) : (
            <g>
              <ellipse rx={20} ry={8} fill="#fff" stroke="#4c9fd0" strokeWidth={3} />
              <ellipse rx={10} ry={4} fill="none" stroke="#4c9fd0" strokeWidth={1.5} />
            </g>
          )}
        </Go>
        <Arrow x={196} y={90} r={90} long={48} />
        <Crash x={140} y={156} />
      </>
    ),
  }),
  slip: () => ({
    beat: 'once',
    secs: 1.5,
    at: 100,
    pose: {
      x: [-10, 6],
      y: [0, 22],
      turn: [0, -46],
      face: 'open',
      arm: [[20, 120], 10],
      arm2: [[-20, -110], 10],
      leg: [[16, 62], [-6, -8]],
      leg2: [[-14, 30], [-8, -12]],
    },
    front: (
      <>
        <Go from={[118, 172]} to={[186, 164]} turn={[0, 40]}>
          <path d="M0 -10l-16 12q-2 6 4 4l12 -7l-2 10q4 5 6 0l0 -10l12 8q7 1 4 -5z" fill="#f4cd3a" stroke="#a98514" strokeWidth={2} strokeLinejoin="round" />
        </Go>
        <Arrow x={56} y={70} r={125} long={34} />
      </>
    ),
  }),
  spill: (object) => ({
    beat: 'once',
    secs: 1.8,
    at: 96,
    pose: { face: 'oh', head: [0, 10], arm: [[50, 66], [44, 16]], arm2: [[20, 120], [30, 40]] },
    back: <Table />,
    front: (
      <>
        <g transform="translate(166 117)">
          <g className="lk-move" style={{ '--a': 'scale(0.1, 1)', '--b': 'scale(1, 1)' } as CSSProperties}>
            <path d="M0 0q8 -8 26 -6q26 -1 30 6v34q-4 8 -8 0v-28h-46z" fill={DRINK[object]} stroke={object === 'milk' ? '#9fb0b8' : 'none'} strokeWidth={2} />
          </g>
        </g>
        <Go from={[160, 105]} to={[168, 110]} turn={[0, 88]}><Cup of={object} /></Go>
        <Drops at={[[212, 156], [216, 166]]} colour={DRINK[object]} />
      </>
    ),
  }),
  sneeze: () => ({
    beat: 'once',
    secs: 1.3,
    pose: {
      lean: [-10, 24],
      head: [-18, 18],
      face: 'tight',
      arm: [[70, 84], [90, 108]],
      arm2: [[10, -20], 24],
      held: <path d="M-4 -10l16 -2l-3 20l-14 -2z" fill="#fff" stroke="#9fb0b8" strokeWidth={2} />,
    },
    front: (
      <g transform="translate(160 84)">
        <g className="lk-move" style={{ '--a': 'scale(0)', '--b': 'scale(1)' } as CSSProperties}>
          <path d="M0 0l34 -14M2 8h40M0 16l34 14" stroke="#d4541e" strokeWidth={4} strokeLinecap="round" />
          <circle cx={48} cy={-14} r={3} fill="#4c9fd0" />
          <circle cx={54} cy={8} r={4} fill="#4c9fd0" />
          <circle cx={46} cy={34} r={3} fill="#4c9fd0" />
        </g>
      </g>
    ),
  }),
  shiver: () => ({
    place: 'cold',
    secs: 0.07,
    pose: {
      x: [-2.5, 2.5],
      lean: 10,
      head: 10,
      face: 'flat',
      arm: [34, 122],
      arm2: [44, 116],
      leg: [12, -22],
      leg2: [4, -20],
    },
    back: (
      <>
        <path d="M150 76q10 8 0 16M158 72q14 12 0 24M78 80q-10 8 0 16M70 76q-14 12 0 24" fill="none" stroke="#5a83ad" strokeWidth={4} strokeLinecap="round" />
        {[
          [40, 40], [196, 34], [176, 128], [30, 118], [214, 86], [120, 22],
        ].map(([x, y]) => (
          <path key={x} d={`M${x - 8} ${y}h16M${x} ${y - 8}v16M${x - 6} ${y - 6}l12 12M${x + 6} ${y - 6}l-12 12`} stroke="#fff" strokeWidth={3} strokeLinecap="round" />
        ))}
      </>
    ),
  }),

  // People
  wave: () => ({ secs: 0.35, place: 'out', pose: { face: 'open', arm: [136, [-34, 28]], arm2: [-6, 10] }, back: (
    <path d="M172 26q12 8 10 22M184 16q18 12 16 32" fill="none" stroke="#d4541e" strokeWidth={4} strokeLinecap="round" />
  ) }),
  point: (object) => ({
    place: 'out',
    secs: 0.7,
    at: 84,
    pose: {
      head: object === 'bird' ? -12 : 10,
      face: 'oh',
      arm: object === 'bird' ? [[106, 112], 4] : [[56, 62], 4],
      arm2: [4, 14],
      held: <path d={object === 'bird' ? 'M0 0l12 -5' : 'M0 0l11 6'} stroke={'#d99f74'} strokeWidth={5} strokeLinecap="round" />,
    },
    back:
      object === 'bird' ? (
        <g transform="translate(196 38)">
          <path d="M-18 4q10 -14 24 -4l10 2l-9 4q-8 12 -20 6l-12 4z" fill="#3f78b5" />
          <path d="M-6 2q-2 -18 -14 -20q0 14 6 21z" fill="#2c5a8c" />
          <circle cx={6} cy={1} r={2} fill="#fff" />
          <path d="M14 1l9 2l-9 3z" fill="#f49a2b" />
        </g>
      ) : (
        <At x={192} y={176}><Cat /></At>
      ),
  }),
  give: (object) => ({
    secs: 2,
    beat: 'once',
    at: 70,
    pose: { arm: [[30, 68], [70, 16]], arm2: [4, 14], held: object === 'flower' ? <Flower s={0.9} /> : <Gift /> },
    with: { at: 174, pose: { face: 'open', arm: [58, 26], arm2: [48, 30] } },
    back: <Arrow x={104} y={36} long={34} />,
  }),
  hug: () => ({
    secs: 1.2,
    at: 100,
    pose: { lean: [6, 9], face: 'asleep', arm: [70, 24], arm2: [58, 24], x: 2 },
    with: { at: 132, pose: { lean: [6, 9], face: 'asleep', arm: [64, 34], arm2: [50, 24] } },
    back: (
      <Rising x={116} y={26}>
        <path d="M0 6q-14 -10 -8 -17q5 -4 8 2q3 -6 8 -2q6 7 -8 17" fill="#e0405f" />
      </Rising>
    ),
  }),
  shake: () => ({
    secs: 0.3,
    at: 74,
    pose: { arm: [[46, 58], [32, 18]], arm2: [-4, 12] },
    with: { at: 166, pose: { arm: [[46, 58], [32, 18]], arm2: [-4, 12] } },
    back: <path d="M110 62q10 -7 20 0M110 128q10 7 20 0" fill="none" stroke="#d4541e" strokeWidth={4} strokeLinecap="round" />,
  }),

  // At school
  listen: () => ({
    secs: 0.7,
    pose: { face: 'asleep', arm: [[10, 22], [20, 34]], arm2: [[6, -8], 16], leg2: [-5, [-3, -14]] },
    back: <Notes />,
    front: (
      <g fill="none" stroke="#26303a" strokeLinecap="round">
        <path d="M105 52q-6 -26 9 -24" strokeWidth={5} />
        <ellipse cx={106} cy={54} rx={5} ry={9} fill="#c8483f" strokeWidth={3} />
      </g>
    ),
  }),
  think: () => ({
    secs: 1.6,
    pose: { face: 'flat', head: [-6, 0], arm: [44, [138, 142]], arm2: [52, 84] },
    back: (
      <g fill="#fff" stroke="#9fb0b8" strokeWidth={2.5}>
        <circle cx={138} cy={62} r={4} />
        <circle cx={150} cy={50} r={6} />
        <path d="M164 52q-12 -8 -3 -18q2 -14 18 -12q12 -10 22 2q16 2 12 16q6 14 -10 16q-10 10 -20 1q-12 5 -19 -5" />
        <path d="M181 32q2 -7 9 -5q7 4 0 10q-4 2 -4 6M186 50v1" fill="none" stroke="#d4541e" strokeWidth={4} strokeLinecap="round" />
      </g>
    ),
  }),
  type: () => ({
    secs: 0.14,
    at: 98,
    pose: { ...SEATED, lean: 8, head: 8, arm: [44, [38, 46]], arm2: [50, [40, 32]] },
    back: (
      <>
        <Chair x={80} />
        <Table x={122} y={134} w={96} />
        <At x={156} y={128} s={1.2}><Laptop /></At>
      </>
    ),
  }),
  raise: () => ({
    secs: 0.5,
    at: 88,
    pose: { ...SEATED, face: 'open', arm: [140, [2, 14]], arm2: [46, 40] },
    back: (
      <>
        <rect x={140} y={24} width={84} height={56} fill="#3f6b58" stroke={WOOD} strokeWidth={5} />
        <path d="M152 44h30M152 58h46" stroke="#fffc" strokeWidth={3} strokeLinecap="round" />
        <Chair x={70} />
        <Table x={118} y={136} w={70} />
      </>
    ),
  }),
  play: (object) =>
    object === 'guitar'
      ? {
          secs: 0.26,
          at: 100,
          pose: { head: 8, face: 'open', arm: [[8, 22], [62, 70]], arm2: [66, 12] },
          back: (
            <>
              <Notes />
              <At x={124} y={104}><Guitar /></At>
            </>
          ),
        }
      : object === 'piano'
        ? {
            secs: 0.24,
            at: 92,
            pose: { ...SEATED, y: 20, head: [0, 8], arm: [[52, 46], 28], arm2: [[46, 54], 30] },
            back: (
              <>
                <Piano />
                <Chair x={74} y={144} />
                <At x={24} y={-16}><Notes /></At>
              </>
            ),
          }
        : {
            secs: 0.18,
            at: 100,
            pose: { face: 'open', arm: [[48, 70], [30, 44]], arm2: [[74, 50], [44, 28]], held: <Stick />, held2: <Stick /> },
            back: (
              <>
                <Drum />
                <path d="M206 92l10 -8M170 92v-13M190 94l6 -12" stroke="#d4541e" strokeWidth={4} strokeLinecap="round" />
              </>
            ),
          },

  // In town
  wait: () => ({
    place: 'road',
    secs: 0.9,
    pose: {
      face: 'flat',
      head: [4, 16],
      arm: [46, 92],
      arm2: [-10, 20],
      leg: [8, [-4, -10]],
      held: <g transform="translate(-9 -2)"><circle r={6} fill="#fff" stroke="#26303a" strokeWidth={3} /></g>,
    },
    back: <BusStop />,
  }),
  phone: () => ({
    place: 'road',
    secs: 0.7,
    pose: {
      face: 'open',
      arm: [96, 134],
      arm2: [[24, 40], [50, 84]],
      held: <g transform="translate(-2 -2) rotate(14)"><Phone /></g>,
    },
    back: <path d="M150 58q7 8 0 16M160 50q13 16 0 32" fill="none" stroke="#d4541e" strokeWidth={4} strokeLinecap="round" />,
  }),
  photo: (object) => ({
    place: 'out',
    secs: 1,
    at: 84,
    pose: { lean: 10, head: 4, arm: [[74, 78], 42], arm2: [70, 46], leg: [16, -16], held: <Camera /> },
    back: (
      <>
        {object === 'cat' ? <At x={192} y={176}><Cat /></At> : <At x={190} y={178}><Flower s={1.7} /></At>}
        <Rising x={156} y={74}>
          <path d="M0 -14v-8M12 -9l6 -6M16 2h9M12 13l6 6" stroke="#ffb52b" strokeWidth={5} strokeLinecap="round" />
        </Rising>
      </>
    ),
  }),
  pay: () => ({
    beat: 'once',
    secs: 2,
    at: 66,
    pose: {
      arm: [[20, 62], [70, 16]],
      arm2: [4, 14],
      held: (
        <g transform="translate(8 -2)">
          <rect x={-14} y={-8} width={30} height={16} fill="#9fce8f" stroke="#3f7a34" strokeWidth={2} />
          <circle cx={1} r={4} fill="#3f7a34" />
        </g>
      ),
    },
    with: { at: 194, pose: { arm: [52, 26], arm2: [40, 40] } },
    front: (
      <>
        <Table x={114} y={134} w={62} />
        <At x={156} y={120}><Food of="bread" /></At>
        <Arrow x={104} y={40} long={34} />
      </>
    ),
  }),
  smell: () => ({
    place: 'out',
    secs: 1.2,
    pose: { face: 'asleep', head: [2, 14], lean: [0, 6], arm: [62, 78], arm2: [4, 14], held: <g transform="translate(2 8)"><Flower s={1.1} /></g> },
    back: (
      <Rising x={164} y={62}>
        <path d="M0 0q8 -8 0 -16M12 4q8 -8 0 -16" fill="none" stroke="#e8577e" strokeWidth={3} strokeLinecap="round" />
      </Rising>
    ),
  }),

  // A birthday
  mix: () => ({
    secs: 0.3,
    at: 104,
    pose: {
      lean: 6,
      head: 12,
      arm: [[60, 74], [38, 12]],
      arm2: [42, 40],
      held: (
        <g fill="none" stroke="#5f6b76" strokeWidth={3}>
          <path d="M0 -6v22" strokeWidth={5} stroke={WOOD} />
          <path d="M0 14q-9 10 0 18q9 -8 0 -18v18" />
        </g>
      ),
    },
    back: (
      <>
        <Table />
        <rect x={196} y={88} width={22} height={30} fill="#fff" stroke="#c9b88f" strokeWidth={2} />
        <path d="M200 100h14" stroke="#c8483f" strokeWidth={4} />
      </>
    ),
    front: <Bowl x={166} y={118} of="#f6dc8e" />,
  }),
  taste: () => ({
    secs: 1.1,
    at: 104,
    pose: {
      face: 'oh',
      arm: [[52, 64], [52, 112]],
      arm2: [36, 50],
      held: (
        <g>
          <path d="M8 6l-18 -8" stroke="#8a949c" strokeWidth={4} strokeLinecap="round" />
          <ellipse cx={-13} cy={-5} rx={7} ry={5} fill="#fff" stroke="#8a949c" strokeWidth={2} />
        </g>
      ),
    },
    back: (
      <>
        <Table />
        <Bowl x={176} y={118} of="#fff" />
      </>
    ),
  }),
  light: () => ({
    secs: 0.9,
    at: 96,
    pose: {
      head: 8,
      arm: [[86, 92], [8, 12]],
      arm2: [4, 14],
      held: (
        <g transform="translate(2 -2)">
          <path d="M0 0l12 2" stroke={WOOD} strokeWidth={4} strokeLinecap="round" />
          <Flame x={15} y={1} />
        </g>
      ),
    },
    back: (
      <>
        <Table />
        <Candles lit={2} />
      </>
    ),
  }),
  blow: () => ({
    beat: 'once',
    secs: 1.7,
    at: 88,
    pose: { lean: [-8, 24], head: [-6, 2], face: 'oh', arm: [[10, 30], 30], arm2: [[-6, -20], 14] },
    back: (
      <>
        <Table />
        <Candles lit={0} />
        {[164, 180, 196].map((x, i) => (
          <Rising key={x} x={x} y={62} late={i * 0.5}>
            <path d="M0 6q-6 -6 0 -12q6 -6 0 -12" fill="none" stroke="#8a949c" strokeWidth={3} strokeLinecap="round" />
          </Rising>
        ))}
      </>
    ),
    front: (
      <g transform="translate(130 70)">
        <Go from={[-6, 0]} to={[8, 0]}>
          <path d="M0 0h20M-2 9h26M0 18h18" stroke="#4c9fd0" strokeWidth={4} strokeLinecap="round" />
        </Go>
      </g>
    ),
  }),
  wipe: (object) => ({
    secs: 0.45,
    at: object === 'window' ? 98 : 104,
    pose:
      object === 'window'
        ? { arm: [[74, 116], [10, 16]], arm2: [4, 14], held: <Cloth /> }
        : { lean: 18, head: 8, arm: [[40, 66], [40, 8]], arm2: [10, 30], held: <g transform="translate(0 2)"><Cloth /></g> },
    back:
      object === 'window' ? (
        <>
          <rect x={146} y={34} width={72} height={82} fill="#bfe6f5" stroke={WOOD} strokeWidth={6} />
          <path d="M182 34v82M146 75h72" stroke={WOOD} strokeWidth={4} />
          <Shine x={202} y={54} />
          <Shine x={200} y={96} />
        </>
      ) : (
        <>
          <Table y={128} />
          <Shine x={204} y={112} />
          <Shine x={216} y={98} />
        </>
      ),
  }),

  // On the farm
  dig: () => ({
    place: 'out',
    secs: 0.7,
    at: 92,
    pose: {
      lean: [14, 30],
      head: 8,
      arm: [[40, 60], [34, 14]],
      arm2: [[60, 80], [30, 10]],
      leg: [18, -16],
      leg2: [-16, -8],
      tilt: [-34, -16],
      held: (
        <g>
          <path d="M0 -34v62M-7 -34h14" stroke={WOOD} strokeWidth={5} strokeLinecap="round" />
          <path d="M-9 26h18v14q-9 12 -18 0z" fill="#8a949c" stroke="#5f6b76" strokeWidth={2} />
        </g>
      ),
    },
    back: <Soil x={166} />,
    front: <Drops at={[[184, 150], [196, 158], [204, 148]]} colour="#6d4320" />,
  }),
  plant: () => ({
    place: 'out',
    beat: 'once',
    secs: 2.2,
    at: 86,
    pose: { y: 28, lean: 20, head: 8, leg: [86, -86], leg2: [-2, -84], arm: [[74, 54], 20], arm2: [[82, 62], 16] },
    back: <Soil x={154} />,
    front: (
      <>
        <Go from={[154, 146]} to={[154, 174]}><Sapling /></Go>
        <Arrow x={200} y={96} r={90} long={34} />
      </>
    ),
  }),
  pick: (object) =>
    object === 'apple'
      ? {
          place: 'out',
          beat: 'once',
          secs: 2.2,
          at: 96,
          pose: {
            head: [-12, 6],
            arm: [[126, 50], [10, 40]],
            arm2: [10, 20],
            held: <At x={4} y={-6} s={0.95}><Food of="apple" /></At>,
          },
          back: (
            <>
              <Tree x={184} />
              <Arrow x={138} y={84} r={90} long={28} />
            </>
          ),
          front: (
            <g>
              <path d="M132 150h40l-6 28h-28z" fill="#d9a868" stroke="#8a5a30" strokeWidth={3} />
              <path d="M136 148q16 -14 32 0" fill="#d8392f" />
            </g>
          ),
        }
      : {
          place: 'out',
          beat: 'once',
          secs: 2.2,
          at: 86,
          pose: {
            lean: [58, 12],
            leg: [22, -30],
            leg2: [-6, -20],
            y: 4,
            arm: [[58, 66], [2, 60]],
            arm2: [20, 40],
            held: <g transform="translate(3 14)"><Flower s={0.9} /></g>,
          },
          back: (
            <>
              {[172, 192, 212].map((x) => (
                <At key={x} x={x} y={180}><Flower s={0.9} /></At>
              ))}
              <Arrow x={160} y={112} r={-90} long={34} />
            </>
          ),
        },
  feed: (object) => ({
    place: 'out',
    secs: 0.7,
    at: 74,
    pose:
      object === 'dog'
        ? {
            lean: 14,
            arm: [[50, 58], 14],
            arm2: [4, 14],
            held: (
              <g transform="translate(8 0)" fill="#fffaf0" stroke="#b9a688" strokeWidth={1.5}>
                <path d="M-8 -3a4 4 0 1 1 3 -4a4 4 0 1 1 3 4h12a4 4 0 1 1 5 2a4 4 0 1 1 -5 4h-13a4 4 0 1 1 -5 2a4 4 0 1 1 0 -8" />
              </g>
            ),
          }
        : { head: 10, arm: [[44, 66], [30, 16]], arm2: [40, 80], held2: <g transform="translate(6 2)"><Bowl x={0} y={12} of="#f3c64d" /></g> },
    back:
      object === 'dog' ? (
        <At x={184} y={177} s={1.15}><Dog /></At>
      ) : (
        <>
          {[152, 182, 210].map((x, i) => (
            <At key={x} x={x} y={178 - (i % 2) * 7} s={1.05}><Chicken /></At>
          ))}
        </>
      ),
    front: object === 'dog' ? undefined : <Drops at={[[124, 118], [132, 130], [122, 144], [134, 152]]} colour="#e0a32e" />,
  }),
  chop: () => ({
    place: 'out',
    beat: 'once',
    secs: 1.3,
    at: 84,
    pose: {
      lean: [-8, 20],
      arm: [[158, 70], [20, 8]],
      arm2: [[164, 78], [16, 4]],
      leg: [16, -10],
      leg2: [-16, -8],
      tilt: [-50, 78],
      held: (
        <g>
          <path d="M0 14v-46" stroke={WOOD} strokeWidth={5} strokeLinecap="round" />
          <path d="M-3 -38h8l12 -5v20l-12 -5h-8z" fill="#9aa5ab" stroke="#5f6b76" strokeWidth={2} />
        </g>
      ),
    },
    back: (
      <>
        <path d="M156 146h40v32h-40z" fill="#8a5a30" />
        <ellipse cx={176} cy={146} rx={20} ry={5} fill="#d9a868" />
        <path d="M164 144l4 -26h8l-3 26zM180 144l1 -26h8l2 26z" fill="#c88a50" stroke="#6d4320" strokeWidth={2} />
        <path d="M206 176h26M210 168h20" stroke="#a9713f" strokeWidth={8} strokeLinecap="round" />
      </>
    ),
  }),

  // Getting fit
  lift: () => ({
    beat: 'once',
    secs: 2,
    pose: {
      face: 'flat',
      y: [10, 0],
      arm: [[40, 164], [128, 14]],
      arm2: [[46, 172], [124, 10]],
      leg: [[34, 12], [-50, -4]],
      leg2: [[10, -14], [-50, -6]],
      held: (
        <g>
          <path d="M-46 0h92" stroke="#8a949c" strokeWidth={5} strokeLinecap="round" />
          <path d="M-38 -17v34M38 -17v34" stroke="#26303a" strokeWidth={11} strokeLinecap="round" />
          <path d="M-28 -10v20M28 -10v20" stroke="#c8483f" strokeWidth={7} strokeLinecap="round" />
        </g>
      ),
    },
    back: <Arrow x={202} y={112} r={-90} long={42} />,
  }),
  stretch: () => ({
    secs: 1.5,
    pose: { lean: [-20, 34], head: [-4, 6], face: 'asleep', arm: [174, 4], arm2: [166, 6], leg: [14, -4], leg2: [-16, -4] },
    back: <path d="M54 182h116" stroke="#8659b8" strokeWidth={8} strokeLinecap="round" />,
  }),
  skip: () => ({
    secs: 0.34,
    pose: { y: [-15, 0], face: 'open', arm: [34, 50], arm2: [-34, -40], leg: [[20, 6], [-34, -8]], leg2: [[12, -2], [-30, -8]] },
    front: (
      <g transform="translate(110 106)">
        <g className="lk-move" style={{ '--a': 'scaleY(1)', '--b': 'scaleY(-1.08)' } as CSSProperties}>
          <path d="M-30 -4C-62 100 62 100 32 -4" fill="none" stroke="#d4541e" strokeWidth={4} strokeLinecap="round" />
        </g>
      </g>
    ),
  }),
  hit: () => ({
    place: 'out',
    beat: 'once',
    secs: 1.3,
    at: 98,
    pose: {
      lean: [-10, 10],
      arm: [[-70, 80], [-10, 10]],
      arm2: [[50, -10], 30],
      leg: [[24, 32], -14],
      leg2: [[-8, -26], -8],
      tilt: [-60, 40],
      held: (
        <g>
          <path d="M0 4v-20" stroke="#26303a" strokeWidth={6} strokeLinecap="round" />
          <ellipse cy={-32} rx={12} ry={16} fill="#fffc" stroke="#c8483f" strokeWidth={4} />
          <path d="M-5 -45v26M5 -45v26M-10 -36h20M-10 -28h20" stroke="#9fb0b8" strokeWidth={1.2} />
        </g>
      ),
    },
    front: (
      <>
        <Go from={[162, 66]} to={[222, 44]}><circle r={7} fill="#d8e84a" stroke="#93a11c" strokeWidth={2} /></Go>
        <Arrow x={160} y={96} r={-16} long={40} />
      </>
    ),
  }),
  pushups: () => ({
    secs: 0.8,
    at: 92,
    pose: {
      y: [32, 46],
      turn: [62, 82],
      head: [-40, -54],
      face: 'flat',
      arm: [[62, 12], [0, 130]],
      arm2: [[62, 14], [0, 126]],
      leg: [0, 0],
      leg2: [2, 0],
    },
    back: (
      <>
        <path d="M22 183h154" stroke="#8659b8" strokeWidth={8} strokeLinecap="round" />
        <Arrow x={196} y={150} r={-90} long={34} />
        <Arrow x={214} y={116} r={90} long={34} />
      </>
    ),
  }),

  // Clothes and floors
  iron: () => ({
    secs: 0.8,
    at: 96,
    pose: {
      lean: 8,
      head: 12,
      arm: [[34, 58], [44, 22]],
      arm2: [20, 50],
      held: (
        <g transform="translate(4 2)">
          <path d="M-12 8h32q-4 -14 -18 -14h-14z" fill="#4c9fd0" stroke="#2c6d96" strokeWidth={2} />
          <path d="M-12 9h33" stroke="#8a949c" strokeWidth={4} />
        </g>
      ),
    },
    back: (
      <>
        <path d="M146 130l44 46M190 130l-44 46" stroke="#8a949c" strokeWidth={5} strokeLinecap="round" />
        <path d="M122 126h100q8 0 6 -6h-106z" fill="#fffaf0" stroke="#9fb0b8" strokeWidth={2} />
        <path d="M130 120q30 -8 76 -2v20h-20v-14h-56z" fill="#7cc4ea" stroke="#2c6d96" strokeWidth={2} />
        <Steam x={186} y={106} />
      </>
    ),
  }),
  fold: () => ({
    beat: 'once',
    secs: 1.8,
    at: 96,
    pose: { lean: 6, head: 14, arm: [[70, 44], [6, 34]], arm2: [[62, 48], [16, 30]] },
    back: (
      <>
        <Table x={126} w={98} />
        <path d="M188 114h30M188 106h30M188 98h30" stroke="#e8577e" strokeWidth={7} strokeLinecap="round" />
        <path d="M188 106h30" stroke="#f3c64d" strokeWidth={7} strokeLinecap="round" />
        <rect x={130} y={110} width={26} height={7} fill="#7cc4ea" stroke="#2c6d96" strokeWidth={2} />
      </>
    ),
    front: (
      <>
        <g transform="translate(156 113)">
          <Go from={[0, 0]} to={[0, 0]} turn={[0, -172]}>
            <rect y={-4} width={26} height={7} fill="#a8dcf0" stroke="#2c6d96" strokeWidth={2} />
          </Go>
        </g>
        <path d="M176 78q-14 -20 -32 -4m0 -9v10h10" fill="none" stroke="#d4541e" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  }),
  sew: () => ({
    secs: 0.8,
    at: 98,
    pose: {
      ...SEATED,
      head: 16,
      arm: [[40, 72], [74, 78]],
      arm2: [36, 60],
      held: (
        <g>
          <path d="M2 0l-14 8" stroke="#5f6b76" strokeWidth={3} strokeLinecap="round" />
          <path d="M4 -1q14 14 -14 24" fill="none" stroke="#d8392f" strokeWidth={2} />
        </g>
      ),
      held2: undefined,
    },
    back: <Chair x={80} />,
    front: (
      <g transform="translate(132 122)">
        <path d="M-12 -10q14 -8 28 0l4 40q-18 8 -36 0z" fill="#3f78b5" stroke="#274f7a" strokeWidth={2} />
        <circle cx={4} cy={4} r={7} fill="#f3c64d" stroke="#b67c14" strokeWidth={2} />
        <circle cx={2} cy={3} r={1.4} fill="#7a4f08" />
        <circle cx={6} cy={3} r={1.4} fill="#7a4f08" />
      </g>
    ),
  }),
  vacuum: () => ({
    secs: 0.8,
    at: 84,
    pose: { lean: 10, head: 8, arm: [[30, 56], [40, 16]], arm2: [4, 14], leg: [16, -10], leg2: [-14, -8] },
    back: (
      <g fill="#b9a688">
        <circle cx={206} cy={172} r={4} />
        <circle cx={218} cy={166} r={5} />
        <circle cx={228} cy={173} r={4} />
      </g>
    ),
    front: (
      <Go from={[118, 106]} to={[134, 104]}>
        <path d="M0 0l26 62" stroke="#5f6b76" strokeWidth={6} strokeLinecap="round" />
        <path d="M4 14l12 -5l14 34l-14 6z" fill="#c8483f" stroke="#7c2c28" strokeWidth={2} />
        <path d="M14 62h40v10h-40z" fill="#c8483f" stroke="#7c2c28" strokeWidth={2} />
        <path d="M62 52l9 -5M64 62h10" stroke="#d4541e" strokeWidth={3.5} strokeLinecap="round" />
      </Go>
    ),
  }),
  tie: () => ({
    secs: 0.5,
    at: 98,
    pose: { y: 28, lean: 46, head: 12, leg: [86, -86], leg2: [-2, -84], arm: [[42, 48], [8, 20]], arm2: [[54, 48], [18, 6]] },
    front: (
      <g transform="translate(134 164)" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round">
        <path d="M0 0q-14 -12 -13 0q3 6 13 0q14 -12 13 0q-3 6 -13 0M0 0l-7 9M0 0l8 9" stroke="#d4541e" />
      </g>
    ),
  }),

  // Feelings
  laugh: () => ({
    secs: 0.24,
    pose: { lean: [-4, -12], head: [-6, -14], face: 'laugh', arm: [30, 92], arm2: [36, 88] },
    back: (
      <g fill="#d4541e" fontFamily="sans-serif" fontWeight={800} fontSize={19}>
        <Rising x={146} y={54}><text>Ha!</text></Rising>
        <Rising x={172} y={82} late={0.8}><text>Ha!</text></Rising>
        <Rising x={48} y={60} late={1.6}><text>Ha!</text></Rising>
      </g>
    ),
  }),
  cry: () => ({
    secs: 0.5,
    pose: { lean: 6, head: [12, 18], face: 'sad', arm: [30, [118, 124]], arm2: [4, 14], held: <path d="M-7 -8l14 -2l2 16l-15 2z" fill="#fff" stroke="#9fb0b8" strokeWidth={2} /> },
    front: <Drops at={[[126, 62], [134, 64], [127, 78], [136, 84], [130, 98]]} />,
  }),
  yawn: () => ({
    secs: 1.5,
    pose: { head: [-4, -16], face: 'yawn', arm: [[64, 72], [96, 104]], arm2: [[150, 172], 12] },
    back: (
      <>
        <rect x={160} y={28} width={54} height={50} fill="#2f3f66" stroke="#fff" strokeWidth={5} />
        <path d="M194 40a13 13 0 1 0 6 20a11 11 0 0 1 -6 -20" fill="#ffe28a" />
      </>
    ),
  }),
  whisper: () => ({
    secs: 1,
    at: 84,
    pose: { lean: [12, 16], face: 'oh', arm: [62, 104], arm2: [-4, 14] },
    with: { at: 157, pose: { lean: 6, head: 8, face: 'oh', arm: [6, 14], arm2: [-6, 14] } },
    back: (
      <g fill="none" stroke="#d4541e" strokeWidth={3} strokeLinecap="round" strokeDasharray="1 6">
        <path d="M116 30q8 -8 16 0M108 20q16 -14 32 0" />
      </g>
    ),
  }),
  clap: () => ({
    secs: 0.17,
    pose: { face: 'open', arm: [[44, 60], [66, 44]], arm2: [[82, 64], [20, 40]] },
    back: (
      <path d="M160 72l10 -8M164 86h13M160 100l10 8M146 62l4 -12" stroke="#d4541e" strokeWidth={4} strokeLinecap="round" />
    ),
  }),

  // A surprise
  tiptoe: () => ({
    secs: 0.9,
    pose: {
      y: [-6, -10],
      lean: 12,
      face: 'oh',
      arm: [70, 112],
      arm2: [[-20, 10], 30],
      leg: [[58, -6], [-66, -4]],
      leg2: [[-6, 58], [-4, -66]],
      held: <path d="M0 0v-9" stroke="#d99f74" strokeWidth={5} strokeLinecap="round" />,
    },
    back: (
      <>
        <Road secs={2.6} />
        <g fill="#d4541e" fontFamily="sans-serif" fontWeight={800} fontSize={17}>
          <Rising x={152} y={62}><text>Shh!</text></Rising>
        </g>
      </>
    ),
  }),
  hide: () => ({
    secs: 1.3,
    at: 118,
    pose: { y: [36, 18], face: 'oh', arm: [40, 60], arm2: [36, 60], leg: [90, -172], leg2: [86, -172] },
    front: <Sofa />,
  }),
  reach: () => ({
    secs: 0.6,
    at: 104,
    pose: { y: [0, -9], lean: 6, head: -18, face: 'oh', arm: [[146, 152], 4], arm2: [-14, 14], leg: [6, -6], leg2: [-6, -6] },
    back: <At x={166} y={16}><Balloon /></At>,
  }),
  crawl: () => ({
    secs: 0.6,
    at: 94,
    pose: { y: 30, lean: 68, head: -46, arm: [[52, 84], 4], arm2: [[84, 52], 4], leg: [[-10, 22], -86], leg2: [[22, -10], -86] },
    front: (
      <g>
        <path d="M44 84v92M206 84v92" stroke="#8a5a30" strokeWidth={8} />
        <rect x={32} y={76} width={186} height={11} rx={3} fill={WOOD} />
      </g>
    ),
  }),
  knock: () => ({
    secs: 0.17,
    at: 104,
    pose: { arm: [74, [56, 28]], arm2: [4, 14] },
    back: (
      <>
        <g transform="translate(152 54) scale(1.1 1.13)"><Leaf door /></g>
        <path d="M150 62l-9 -7M146 74h-10M160 46l0 -11" stroke="#d4541e" strokeWidth={4} strokeLinecap="round" transform="translate(-2 -6)" />
      </>
    ),
  }),
}
