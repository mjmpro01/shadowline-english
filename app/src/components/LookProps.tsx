import type { CSSProperties, ReactNode } from 'react'
import { DRINK } from '../lib/look'

/** The things in Nhìn là hiểu's pictures. A thing's own origin is where it is
 *  held or stands. */

const INK = '#4a3728'
const WOOD = '#a9713f'

/** Something that moves with the action. */
export function Go({ from, to, turn = [0, 0], children }: { from: [number, number]; to: [number, number]; turn?: [number, number]; children: ReactNode }) {
  const at = (p: [number, number], r: number) => `translate(${p[0]}px, ${p[1]}px) rotate(${r}deg)`
  return (
    <g className="lk-move" style={{ '--a': at(from, turn[0]), '--b': at(to, turn[1]) } as CSSProperties}>
      {children}
    </g>
  )
}

export const At = ({ x, y, s = 1, r = 0, children }: { x: number; y: number; s?: number; r?: number; children: ReactNode }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>{children}</g>
)

/** Which way it goes, for what looks the same standing still. */
export const Arrow = ({ x, y, r = 0, long = 26 }: { x: number; y: number; r?: number; long?: number }) => (
  <At x={x} y={y} r={r}>
    <path d={`M0 0h${long}m-9 -8l10 8l-10 8`} fill="none" stroke="#d4541e" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
  </At>
)

export const Passing = ({ secs, children }: { secs: number; children: ReactNode }) => (
  <g className="lk-pass" style={{ '--pass': `${secs}s` } as CSSProperties}>
    {children}
  </g>
)
/** The ground going by. */
export const Road = ({ secs }: { secs: number }) => (
  <Passing secs={secs}>
    {[-40, 20, 80, 140, 200, 260, 320].map((x) => (
      <path key={x} d={`M${x} 187h26`} stroke="#0003" strokeWidth={4} strokeLinecap="round" />
    ))}
  </Passing>
)
export const Wind = ({ x, y }: { x: number; y: number }) => (
  <path d={`M${x} ${y}h26M${x - 10} ${y + 22}h30M${x + 2} ${y + 44}h22`} stroke="#0003" strokeWidth={4} strokeLinecap="round" />
)

export const Rising = ({ x, y, late = 0, children }: { x: number; y: number; late?: number; children: ReactNode }) => (
  <g transform={`translate(${x} ${y})`}>
    <g className="lk-rise" style={{ animationDelay: `${-late}s` }}>
      {children}
    </g>
  </g>
)
const Note = () => (
  <path d="M0 0v-16l12 -3v16" fill="none" stroke="#8659b8" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
)
export const Notes = () => (
  <>
    {[
      [170, 60, 0],
      [192, 84, 0.8],
      [52, 66, 1.6],
    ].map(([x, y, late]) => (
      <Rising key={x} x={x} y={y} late={late}>
        <Note />
        <ellipse cx={-3} cy={0} rx={4} ry={3} fill="#8659b8" />
        <ellipse cx={9} cy={-3} rx={4} ry={3} fill="#8659b8" />
      </Rising>
    ))}
  </>
)
export const Steam = ({ x, y }: { x: number; y: number }) => (
  <>
    {[0, 1, 2].map((i) => (
      <Rising key={i} x={x + i * 9} y={y} late={i * 0.8}>
        <path d="M0 0q-5 -6 0 -11q5 -5 0 -10" fill="none" stroke="#9aa5ab" strokeWidth={3} strokeLinecap="round" />
      </Rising>
    ))}
  </>
)
export const Drops = ({ at, colour = '#4c9fd0' }: { at: [number, number][]; colour?: string }) => (
  <>
    {at.map(([x, y], i) => (
      <g key={`${x} ${y}`} transform={`translate(${x} ${y})`}>
        <path className="lk-fall" style={{ animationDelay: `${-i * 0.23}s` }} d="M0 -5q5 6 0 9q-5 -3 0 -9" fill={colour} />
      </g>
    ))}
  </>
)

export const Table = ({ x = 134, w = 92, y = 122 }: { x?: number; w?: number; y?: number }) => (
  <g>
    <path d={`M${x + 8} ${y}v${176 - y}M${x + w - 8} ${y}v${176 - y}`} stroke="#8a5a30" strokeWidth={7} />
    <rect x={x} y={y - 4} width={w} height={9} rx={3} fill={WOOD} />
  </g>
)
export const Chair = ({ x = 92, y = 150 }: { x?: number; y?: number }) => (
  <g stroke={WOOD} strokeWidth={6} strokeLinecap="round" fill="none">
    <path d={`M${x} ${y}v-46M${x} ${y}h34M${x} ${y}v26M${x + 32} ${y}v26`} />
    <path d={`M${x} ${y - 38}h4M${x} ${y - 22}h4`} />
  </g>
)

export const Bed = () => (
  <g>
    <path d="M22 176v-66M218 176v-36" stroke="#8a5a30" strokeWidth={9} strokeLinecap="round" />
    <rect x={22} y={146} width={196} height={16} fill={WOOD} />
    <rect x={26} y={130} width={188} height={18} rx={6} fill="#fffaf0" />
    <rect x={30} y={114} width={44} height={20} rx={9} fill="#fff" stroke="#0002" />
  </g>
)

export const Leaf = ({ door }: { door: boolean }) =>
  door ? (
    <g>
      <rect width={56} height={108} fill="#b5763e" stroke={INK} strokeWidth={3} />
      <rect x={9} y={10} width={38} height={36} fill="#c88a50" />
      <rect x={9} y={58} width={38} height={40} fill="#c88a50" />
      <circle cx={8} cy={54} r={4} fill="#f3c64d" />
    </g>
  ) : (
    <g>
      <rect width={56} height={62} fill="#cfe8f3cc" stroke="#fff" strokeWidth={7} />
      <path d="M28 0v62M0 31h56" stroke="#fff" strokeWidth={4} />
    </g>
  )
/** A door, a window or a box, opening from shut or the other way round. */
export function Opening({ object, shut }: { object: string; shut: boolean }) {
  if (object === 'box')
    return (
      <g>
        <rect x={152} y={122} width={58} height={54} fill="#d29a57" stroke={INK} strokeWidth={3} />
        <path d="M181 122v54" stroke="#b67f40" strokeWidth={6} />
        <g transform="translate(210 121)">
          <Go from={[0, 0]} to={[0, 0]} turn={shut ? [105, 0] : [0, 105]}>
            <rect x={-62} y={-9} width={64} height={10} fill="#e0ad6c" stroke={INK} strokeWidth={3} />
          </Go>
        </g>
        <Arrow x={shut ? 206 : 160} y={shut ? 62 : 100} r={shut ? 130 : -50} long={24} />
      </g>
    )
  const door = object === 'door'
  const y = door ? 68 : 52
  const scale = (n: number) => `scaleX(${n})`
  const ends = shut ? [0.22, 1] : [1, 0.22]
  return (
    <g>
      <rect x={158} y={y} width={56} height={door ? 108 : 62} fill={door ? '#5b4a63' : '#8ecbe6'} />
      {!door && <circle cx={196} cy={y + 16} r={9} fill="#ffd34d" />}
      <g transform={`translate(214 ${y})`}>
        <g className="lk-move" style={{ '--a': scale(ends[0]), '--b': scale(ends[1]) } as CSSProperties}>
          <g transform="translate(-56 0)">
            <Leaf door={door} />
          </g>
        </g>
      </g>
      <rect x={156} y={y - 2} width={60} height={door ? 110 : 66} fill="none" stroke={INK} strokeWidth={5} />
      <Arrow x={shut ? 200 : 174} y={y - 16} r={shut ? 180 : 0} />
    </g>
  )
}

export const Box = ({ s = 1 }: { s?: number }) => (
  <g transform={`scale(${s})`}>
    <rect x={0} y={-52} width={56} height={52} fill="#d29a57" stroke={INK} strokeWidth={3} />
    <path d="M28 -52v52M0 -34h56" stroke="#b67f40" strokeWidth={5} />
  </g>
)
export const Cart = () => (
  <g fill="none" stroke="#5f6b76" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round">
    <path d="M0 -70h10l8 40h42l8 -30h-54" />
    <path d="M22 -46h42M30 -60l4 30M48 -60v30" strokeWidth={2.5} />
    <rect x={26} y={-76} width={18} height={18} fill="#c8483f" stroke="none" />
    <rect x={46} y={-70} width={14} height={12} fill="#f3c64d" stroke="none" />
    <path d="M20 -30l-2 14h46" />
    <circle cx={24} cy={-7} r={6} fill="#333" />
    <circle cx={58} cy={-7} r={6} fill="#333" />
  </g>
)
export const Bag = () => (
  <g>
    <path d="M-8 6q0 -12 8 -12q8 0 8 12" fill="none" stroke="#6d3d1c" strokeWidth={4} />
    <rect x={-17} y={4} width={34} height={30} rx={5} fill="#a5562a" stroke="#6d3d1c" strokeWidth={3} />
  </g>
)

const FOODS: Record<string, ReactNode> = {
  apple: (
    <g>
      <path d="M0 -8q-11 -5 -12 6q0 12 12 12q12 0 12 -12q-1 -11 -12 -6z" fill="#d8392f" />
      <path d="M0 -8q0 -5 3 -8" stroke="#5a3a1c" strokeWidth={2.5} fill="none" />
      <path d="M3 -12q8 -5 10 1q-6 4 -10 -1" fill="#5aa04a" />
    </g>
  ),
  banana: <path d="M-12 -6q6 16 24 10q3 -4 0 -6q-12 3 -19 -8q-5 -2 -5 4z" fill="#f4cd3a" stroke="#a98514" strokeWidth={1.5} />,
  bread: (
    <g>
      <path d="M-13 9v-13q-6 -9 5 -10h16q11 1 5 10v13z" fill="#f0cf97" stroke="#a9672c" strokeWidth={3} />
    </g>
  ),
  cake: (
    <g>
      <path d="M-14 8v-16l28 -5v21z" fill="#f6dcae" stroke="#a9672c" strokeWidth={1.5} />
      <path d="M-14 -8l28 -5v6l-28 5z" fill="#ef8fa5" />
      <circle cx={2} cy={-15} r={4} fill="#d8392f" />
    </g>
  ),
}
export const Food = ({ of }: { of: string }) => <>{FOODS[of]}</>
export const Cup = ({ of }: { of: string }) =>
  of === 'coffee' ? (
    <g>
      <path d="M10 -6q9 0 8 6q-1 5 -8 5" fill="none" stroke="#c8483f" strokeWidth={3} />
      <rect x={-9} y={-10} width={19} height={20} rx={4} fill="#c8483f" />
      <rect x={-7} y={-10} width={15} height={4} fill={DRINK.coffee} />
    </g>
  ) : (
    <g>
      <path d="M-9 -13h18l-3 25h-12z" fill="#ffffffaa" stroke="#7b98a6" strokeWidth={2} />
      <path d="M-8 -7h16l-2.5 18h-11z" fill={DRINK[of]} stroke={of === 'milk' ? '#c9d2d6' : 'none'} />
    </g>
  )

export const Hat = () => (
  <g transform="translate(0 9)">
    <path d="M-15 0v-13q15 -9 30 0v13z" fill="#e0a32e" />
    <path d="M-24 0h48" stroke="#b67c14" strokeWidth={6} strokeLinecap="round" />
    <path d="M-15 -5h30" stroke="#c8483f" strokeWidth={5} />
  </g>
)
export const Glasses = () => (
  <g transform="translate(-1 -8)" fill="#a8dcf088" stroke="#222" strokeWidth={2.5}>
    <circle cx={-5} r={6} />
    <circle cx={8} r={6} />
    <path d="M-11 0h-11" />
  </g>
)
export const Mirror = ({ x = 186 }: { x?: number }) => (
  <g>
    <rect x={x} y={44} width={38} height={56} rx={18} fill="#cfe8f3" stroke={WOOD} strokeWidth={5} />
    <path d={`M${x + 12} 76l14 -16`} stroke="#fff" strokeWidth={4} strokeLinecap="round" />
  </g>
)
export const Sink = () => (
  <g>
    <path d="M172 134v42h22v-42z" fill="#d7dde0" />
    <path d="M136 116h92q-4 22 -24 22h-44q-20 0 -24 -22z" fill="#f7fafb" stroke="#9fb0b8" strokeWidth={3} />
    <path d="M206 116v-26q0 -9 -10 -9h-24q-6 0 -6 9" fill="none" stroke="#8c9aa1" strokeWidth={7} strokeLinecap="round" />
    <path d="M165 94v20" stroke="#7cc4ea" strokeWidth={6} strokeLinecap="round" />
  </g>
)

const Wheel = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <g className="lk-spin">
      <circle r={r} fill="none" stroke="#2f2f35" strokeWidth={5} />
      <path d={`M${-r} 0h${2 * r}M0 ${-r}v${2 * r}`} stroke="#8a8f98" strokeWidth={1.5} />
    </g>
  </g>
)
export const Bike = ({ still = false }: { still?: boolean }) => (
  <g className={still ? 'lk-halt' : undefined}>
    <Wheel x={-36} y={-22} r={20} />
    <Wheel x={42} y={-22} r={20} />
    <path d="M-36 -22l14 -34h44l-22 34zM-22 -56l22 34M42 -22l-22 -40l-2 -12h12M-22 -56l-4 -10m-9 0h18" fill="none" stroke="#c8483f" strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
  </g>
)
export const Motorbike = () => (
  <g>
    <Wheel x={-36} y={-18} r={16} />
    <Wheel x={48} y={-18} r={16} />
    <path d="M48 -18l-14 -46h-10" fill="none" stroke="#555f69" strokeWidth={6} strokeLinecap="round" />
    <path d="M-54 -40q10 -12 26 -8h24l10 14h16l14 -22l6 4l-10 34h-46q-6 -18 -24 -14z" fill="#2f7fb8" />
    <path d="M-50 -46h42" stroke="#2b2b30" strokeWidth={9} strokeLinecap="round" />
    <circle cx={40} cy={-52} r={6} fill="#ffe28a" stroke="#555f69" strokeWidth={2} />
  </g>
)
export const Ball = ({ r = 11 }: { r?: number }) => (
  <g>
    <circle r={r} fill="#fff" stroke="#333" strokeWidth={2} />
    <path d={`M0 ${-r / 2}l${r / 2} ${r / 3}l${-r / 5} ${r / 2}h${-r * 0.6}l${-r / 5} ${-r / 2}z`} fill="#333" />
  </g>
)
export const Picture = () => (
  <g>
    <rect x={-22} y={-18} width={44} height={36} fill="#cfe8f3" stroke="#b5763e" strokeWidth={5} />
    <path d="M-19 15l12 -16l9 9l6 -6l11 13z" fill="#5aa04a" />
    <circle cx={9} cy={-8} r={4} fill="#ffd34d" />
  </g>
)
export const Clock = () => (
  <g>
    <circle r={20} fill="#fff" stroke="#b5763e" strokeWidth={5} />
    <path d="M0 -12v12l9 5" fill="none" stroke="#333" strokeWidth={3} strokeLinecap="round" />
  </g>
)
export const Flower = ({ s = 1 }: { s?: number }) => (
  <g transform={`scale(${s})`}>
    <path d="M0 0v-24M0 -8q9 -2 10 -9" fill="none" stroke="#4d8d3f" strokeWidth={3.5} strokeLinecap="round" />
    {[0, 72, 144, 216, 288].map((r) => (
      <circle key={r} cx={0} cy={-34} r={5.5} fill="#e8577e" transform={`rotate(${r} 0 -28)`} />
    ))}
    <circle cy={-28} r={4.5} fill="#ffd34d" />
  </g>
)
export const Gift = () => (
  <g>
    <rect x={-15} y={-22} width={30} height={26} fill="#4c9fd0" stroke="#2c6d96" strokeWidth={2} />
    <path d="M0 -22v26M-15 -10h30M0 -22q-12 -12 -12 -2q4 4 12 2q8 2 12 -2q0 -10 -12 2" fill="none" stroke="#f3c64d" strokeWidth={4} />
  </g>
)
export const Ladder = () => (
  <g stroke={WOOD} strokeWidth={6} strokeLinecap="round">
    <path d="M146 180L162 16M176 180L192 16" />
    {[158, 136, 114, 92, 70, 48, 28].map((y) => (
      <path key={y} d={`M${146 + (180 - y) * 0.1} ${y}h30`} />
    ))}
  </g>
)
export const Crash = ({ x, y }: { x: number; y: number }) => (
  <path d={`M${x} ${y}l-10 -8M${x + 12} ${y - 6}l0 -13M${x + 24} ${y}l10 -8`} stroke="#d4541e" strokeWidth={4} strokeLinecap="round" />
)

export const Laptop = () => (
  <g>
    <path d="M22 0l12 -30" stroke="#5f6b76" strokeWidth={5} strokeLinecap="round" />
    <path d="M-10 0h32" stroke="#8a949c" strokeWidth={6} strokeLinecap="round" />
  </g>
)
export const Guitar = () => (
  <g transform="rotate(-24)">
    <path d="M14 0h52" stroke="#5f3a1c" strokeWidth={7} strokeLinecap="round" />
    <path d="M-24 0q0 -18 16 -16q8 2 12 5q12 -3 12 11q0 14 -12 11q-4 3 -12 5q-16 2 -16 -16" fill="#d98a36" stroke="#8a4f1c" strokeWidth={3} />
    <circle cx={2} r={5} fill="#5f3a1c" />
    <path d="M-14 0h80" stroke="#fff8" strokeWidth={1.5} />
  </g>
)
export const Piano = () => (
  <g>
    <path d="M146 72h70v104h-70z" fill="#4b3226" />
    <path d="M132 116h20v12h-20z" fill="#fff" stroke="#4b3226" strokeWidth={3} />
    <path d="M136 128v46" stroke="#4b3226" strokeWidth={6} />
    <path d="M154 84h26v20h-26z" fill="#fffaf0" />
    <path d="M158 90h18M158 97h18" stroke="#999" strokeWidth={2} />
  </g>
)
export const Drum = () => (
  <g>
    <path d="M150 134l-10 42M190 134l10 42M170 140v36" stroke="#5f6b76" strokeWidth={4} strokeLinecap="round" />
    <path d="M140 110v26q30 14 60 0v-26z" fill="#c8483f" stroke="#7c2c28" strokeWidth={3} />
    <ellipse cx={170} cy={110} rx={30} ry={8} fill="#fffaf0" stroke="#7c2c28" strokeWidth={3} />
  </g>
)
export const Stick = () => <path d="M-6 4l24 -8" stroke="#a9713f" strokeWidth={4} strokeLinecap="round" />
export const BusStop = () => (
  <g>
    <path d="M196 176v-120" stroke="#5f6b76" strokeWidth={6} strokeLinecap="round" />
    <rect x={172} y={30} width={48} height={42} rx={6} fill="#2f7fb8" />
    <rect x={180} y={40} width={32} height={19} rx={4} fill="#fff" />
    <path d="M184 45h7v6h-7zM193 45h7v6h-7zM202 45h7v6h-7z" fill="#2f7fb8" />
    <circle cx={188} cy={61} r={4} fill="#fff" />
    <circle cx={204} cy={61} r={4} fill="#fff" />
  </g>
)
export const Phone = () => (
  <g>
    <rect x={-6} y={-12} width={12} height={24} rx={3} fill="#26303a" />
  </g>
)
export const Camera = () => (
  <g>
    <path d="M-10 -10h7l3 -5h9l3 5h4v18h-26z" fill="#3b444b" />
    <circle cx={14} cy={-1} r={6} fill="#7cc4ea" stroke="#222" strokeWidth={2} />
  </g>
)
export const Cat = () => (
  <g>
    <path d="M12 -4q18 2 14 -20" fill="none" stroke="#e39a3c" strokeWidth={6} strokeLinecap="round" />
    <path d="M-22 0q-4 -28 16 -30q18 0 18 30z" fill="#e39a3c" />
    <circle cx={-14} cy={-36} r={13} fill="#e39a3c" />
    <path d="M-25 -42l0 -14l10 7zM-4 -44l1 -13l-10 7z" fill="#e39a3c" />
    <circle cx={-19} cy={-38} r={2} fill="#222" />
    <circle cx={-10} cy={-38} r={2} fill="#222" />
    <path d="M-17 -31l2.5 2l2.5 -2M-26 -33l-8 -2M-26 -30l-8 2" stroke="#222" strokeWidth={1.5} fill="none" />
  </g>
)
export const Dog = () => (
  <g>
    <path d="M16 -6q14 -4 14 -18" fill="none" stroke="#8a5a30" strokeWidth={6} strokeLinecap="round" />
    <path d="M-16 0v-24q0 -12 14 -12q20 2 20 36z" fill="#8a5a30" />
    <path d="M-16 0v-22h9v22z" fill="#6d4320" />
    <path d="M-30 -38q-2 -8 8 -9q2 -9 12 -9q12 2 11 16q-1 11 -13 11q-16 1 -18 -9" fill="#8a5a30" />
    <path d="M-6 -55q12 2 9 20q-8 2 -11 -8z" fill="#5f3a1c" />
    <circle cx={-15} cy={-46} r={2.2} fill="#222" />
    <circle cx={-30} cy={-41} r={3.4} fill="#222" />
    <path d="M-22 -31q0 9 5 8q4 -2 2 -8" fill="#e8577e" />
  </g>
)
export const Chicken = () => (
  <g>
    <path d="M-2 0v-8M5 0v-8" stroke="#d9822b" strokeWidth={3} strokeLinecap="round" />
    <path d="M-14 -20q-4 -12 -10 -8q0 24 22 20q18 0 18 -16l-10 -4q-8 10 -20 8" fill="#fff" stroke="#c9bfae" strokeWidth={1.5} transform="scale(-1 1)" />
    <circle cx={-14} cy={-26} r={7} fill="#fff" stroke="#c9bfae" strokeWidth={1.5} />
    <path d="M-18 -32q2 -6 4 -1q3 -5 5 1z" fill="#d8392f" />
    <path d="M-21 -27l-7 3l7 2z" fill="#f49a2b" />
    <circle cx={-16} cy={-27} r={1.5} fill="#222" />
  </g>
)
/** A birthday cake, its candles burning, being lit, or just blown out. */
export const Candles = ({ lit }: { lit: number }) => (
  <g>
    <path d="M150 118v-24q30 -10 60 0v24z" fill="#f6dcae" stroke="#a9672c" strokeWidth={2} />
    <path d="M150 94q30 -10 60 0v7q-5 6 -10 0q-5 6 -10 0q-5 6 -10 0q-5 6 -10 0q-5 6 -10 0q-5 6 -10 0z" fill="#ef8fa5" />
    {[164, 180, 196].map((x, i) => (
      <g key={x}>
        <path d={`M${x} 91v-15`} stroke={['#4c9fd0', '#5aa04a', '#8659b8'][i]} strokeWidth={5} strokeLinecap="round" />
        {i < lit && <Flame x={x} y={70} />}
      </g>
    ))}
  </g>
)
export const Flame = ({ x, y }: { x: number; y: number }) => (
  <path d={`M${x} ${y - 10}q8 9 0 14q-8 -5 0 -14`} fill="#ffb52b" stroke="#ef7d2b" strokeWidth={1.5} />
)
export const Bowl = ({ x, y, of }: { x: number; y: number; of: string }) => (
  <g transform={`translate(${x} ${y})`}>
    <ellipse cy={-22} rx={24} ry={6} fill={of} />
    <path d="M-25 -22q2 22 16 22h18q14 0 16 -22q-25 8 -50 0" fill="#4c9fd0" stroke="#2c6d96" strokeWidth={2} />
  </g>
)
export const Cloth = () => <path d="M-10 -6q10 -6 20 0l3 13q-13 5 -26 0z" fill="#f3c64d" stroke="#b67c14" strokeWidth={2} />
export const Shine = ({ x, y }: { x: number; y: number }) => (
  <path d={`M${x} ${y - 9}l3 6l6 3l-6 3l-3 6l-3 -6l-6 -3l6 -3z`} fill="#fff" stroke="#f3c64d" strokeWidth={1.5} />
)
export const Tree = ({ x }: { x: number }) => (
  <g transform={`translate(${x} 0)`}>
    <path d="M-9 178q5 -40 0 -80h18q-5 40 0 80z" fill="#8a5a30" />
    <g fill="#5aa04a">
      <circle cx={-26} cy={68} r={24} />
      <circle cx={24} cy={66} r={26} />
      <circle cx={0} cy={42} r={30} />
    </g>
    <g transform="translate(14 46) scale(0.7)"><Food of="apple" /></g>
    <g transform="translate(28 78) scale(0.7)"><Food of="apple" /></g>
    <g transform="translate(-10 28) scale(0.7)"><Food of="apple" /></g>
  </g>
)
export const Sapling = () => (
  <g>
    <path d="M0 6v-44M0 -18q12 -2 14 -12M0 -24q-12 -2 -14 -12" fill="none" stroke="#6d4320" strokeWidth={4} strokeLinecap="round" />
    <g fill="#5aa04a">
      <ellipse cx={15} cy={-34} rx={6} ry={9} />
      <ellipse cx={-15} cy={-40} rx={6} ry={9} />
      <ellipse cy={-46} rx={7} ry={11} />
    </g>
  </g>
)
export const Soil = ({ x }: { x: number }) => (
  <g>
    <ellipse cx={x} cy={179} rx={22} ry={6} fill="#5f3a1c" />
    <path d={`M${x + 22} 178q14 -24 30 0z`} fill="#8a5a30" />
  </g>
)
export const Sofa = () => (
  <g fill="#5a8f86" stroke="#335c55" strokeWidth={3}>
    <path d="M50 176v-50q0 -12 14 -12h116q14 0 14 12v50z" />
    <path d="M40 176v-32q0 -10 11 -10t11 10v32zM182 176v-32q0 -10 11 -10t11 10v32z" />
    <path d="M122 116v58" fill="none" />
  </g>
)
export const Balloon = () => (
  <g>
    <path d="M0 24q-6 16 0 30" fill="none" stroke="#777" strokeWidth={2} />
    <ellipse rx={18} ry={22} fill="#e0405f" />
    <path d="M-4 26l4 -5l4 5z" fill="#e0405f" />
    <path d="M-8 -8q2 -7 8 -8" fill="none" stroke="#fff9" strokeWidth={4} strokeLinecap="round" />
  </g>
)
