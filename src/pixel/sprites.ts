import { canvas, hash, rgb, shade, type RGB } from './art'

// people are 12 by 16 art pixels, about 4 by 5 m. way bigger than real, or you'd lose them

export type Facing = 'down' | 'up' | 'left' | 'right'

// o outline, h hair, s skin, e eye, c shirt, C shirt shade, p pants, b shoes
const HEAD = {
  down: [
    '...oooooo...',
    '..ohhhhhho..',
    '.ohhhhhhhho.',
    '.ohhhhhhhho.',
    '.ohssssssho.',
    '.osesssseso.',
    '..osssssso..',
  ],
  up: [
    '...oooooo...',
    '..ohhhhhho..',
    '.ohhhhhhhho.',
    '.ohhhhhhhho.',
    '.ohhhhhhhho.',
    '.ohhhhhhhho.',
    '..ohhhhhho..',
  ],
  side: [
    '...oooooo...',
    '..ohhhhhho..',
    '.ohhhhhhhho.',
    '.ohhhhhhhho.',
    '.ohhhhsssso.',
    '.ohhhsssseo.',
    '..ohhsssso..',
  ],
}
const BODY = {
  front: ['.occcccccco.', 'osccccccccso', 'osccccccccso', 'osCCCCCCCCso', '.oppppppppo.'],
  side: ['..occcccco..', '..occcscco..', '..occcscco..', '..oCCCsCCo..', '..oppppppo..'],
}
const LEGS = {
  stand: ['.opppoopppo.', '.opppoopppo.', '.obbboobbbo.', '..ooo..ooo..'],
  step: ['.opppoopppo.', '.opppo.obbbo', '.obbbo..ooo.', '..ooo.......'],
  sideStand: ['...oppppo...', '...oppppo...', '...obbbbbo..', '...oooooo...'],
  sideStep: ['..oppoppo...', '.oppo.oppo..', '.obbo.obbbo.', '..oo...ooo..'],
}

const flip = (rows: string[]) => rows.map((r) => [...r].reverse().join(''))

function grid(facing: Facing, frame: number) {
  const side = facing === 'left' || facing === 'right'
  const head = side ? HEAD.side : facing === 'up' ? HEAD.up : HEAD.down
  const body = side ? BODY.side : BODY.front
  // walk cycle: stand, step, stand, the other step
  let legs = side
    ? frame % 2
      ? LEGS.sideStep
      : LEGS.sideStand
    : frame % 2
      ? LEGS.step
      : LEGS.stand
  if (!side && frame === 3) legs = flip(legs)
  const rows = [...head, ...body, ...legs]
  return facing === 'left' ? flip(rows) : rows
}

const HAIR = ['#2d211b', '#18181c', '#5e3b22', '#b98d4c', '#7d3424', '#3d3d48']
const SKIN = ['#f3cba2', '#e0a878', '#b47a4e', '#7f4f30', '#5c3a24']

const made = new Map<string, HTMLCanvasElement>()

export function person(id: string, color: string, facing: Facing, frame: number) {
  const n = [...id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7)
  const key = `${color}|${n}|${facing}|${frame}`
  const had = made.get(key)
  if (had) return had

  const shirt = rgb(color)
  const paint: Record<string, RGB> = {
    o: rgb('#22202a'),
    h: rgb(HAIR[Math.floor(hash(n, 1) * HAIR.length)]!),
    s: rgb(SKIN[Math.floor(hash(n, 2) * SKIN.length)]!),
    e: rgb('#22202a'),
    c: shirt,
    C: shade(shirt, 0.72),
    p: rgb('#3b4766'),
    b: rgb('#2a2a30'),
  }
  const c = canvas(12, 16)
  const ctx = c.getContext('2d')!
  grid(facing, frame).forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const col = paint[ch]
      if (!col) return
      ctx.fillStyle = `rgb(${col.join(',')})`
      ctx.fillRect(x, y, 1, 1)
    }),
  )
  made.set(key, c)
  return c
}

// a round tree: light on the top left, dark on the bottom right, a trunk under it
export function tree(kind: number) {
  const c = canvas(18, 22)
  const ctx = c.getContext('2d')!
  const leaf = rgb(kind ? '#4f9c43' : '#3f8f4a')
  const set = (x: number, y: number, col: RGB) => {
    ctx.fillStyle = `rgb(${col.map(Math.round).join(',')})`
    ctx.fillRect(x, y, 1, 1)
  }
  for (let y = 15; y < 21; y++)
    for (let x = 7; x < 11; x++) {
      const edge = x === 7 || x === 10 || y === 20
      set(x, y, edge ? rgb('#2b1d15') : x === 8 ? rgb('#7a5235') : rgb('#5e3d27'))
    }
  const inside = (x: number, y: number) => {
    const dx = x - 8.5
    const dy = y - 8
    // a bit lumpy so it's not a perfect circle
    return dx * dx + dy * dy * 1.1 < 64 - (hash(x, y, kind) < 0.3 ? 6 : 0)
  }
  for (let y = 0; y < 17; y++)
    for (let x = 0; x < 18; x++) {
      if (!inside(x, y)) {
        if (inside(x - 1, y) || inside(x + 1, y) || inside(x, y - 1) || inside(x, y + 1))
          set(x, y, rgb('#1d3b1f'))
        continue
      }
      const d = x - 8.5 + (y - 8)
      let col = d < -5 ? shade(leaf, 1.35) : d > 4 ? shade(leaf, 0.72) : leaf
      if (hash(x, y, 20 + kind) < 0.18) col = shade(col, 0.82)
      set(x, y, col)
    }
  return c
}
