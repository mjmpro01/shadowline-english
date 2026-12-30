import type { CSSProperties, ReactNode } from 'react'
import { Arrow, At, Bag, Ball, Bed, Bike, Box, Cart, Chair, Clock, Crash, Cup, Drops, Flower, Food, Gift, Glasses, Go, Hat, Ladder, Mirror, Motorbike, Notes, Opening, Passing, Picture, Rising, Road, Sink, Steam, Table, Wind } from '../components/LookProps'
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
        <g transform="translate(192 176)">
          <path d="M-22 0q-4 -28 16 -30q18 0 18 30z" fill="#e39a3c" />
          <circle cx={-14} cy={-36} r={13} fill="#e39a3c" />
          <path d="M-25 -42l0 -14l10 7zM-4 -44l1 -13l-10 7z" fill="#e39a3c" />
          <circle cx={-19} cy={-38} r={2} fill="#222" />
          <circle cx={-10} cy={-38} r={2} fill="#222" />
          <path d="M-17 -31l2.5 2l2.5 -2M-26 -33l-8 -2M-26 -30l-8 2" stroke="#222" strokeWidth={1.5} fill="none" />
          <path d="M12 -4q18 2 14 -20" fill="none" stroke="#e39a3c" strokeWidth={6} strokeLinecap="round" />
        </g>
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
}
