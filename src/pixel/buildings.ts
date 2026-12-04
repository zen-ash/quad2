import { map, type Building } from '../world'
import { A, artX, artY, hash, mask, mix, pixels, rgb, shade, shape, type RGB } from './art'

// buildings in the old handheld rpg way: the roof seen from above, pushed up the screen, and
// the walls that face you hanging under it. a 42 m tower would cover half the map, so the
// walls are squashed: half the real height and never more than 20 m

export const wallHeight = (height: number) =>
  Math.round(Math.min(20, Math.max(4, height * 0.5)) * A)

type Windows = 'punched' | 'band' | 'glass' | 'deck' | 'blank'
type Look = { wall: string; trim?: string; roof?: string; glass?: string; windows?: Windows }

// wall colors from the photos (the same ones the 3d version uses)
const LOOKS: Record<string, Look> = {
  'Library North': { wall: '#93827d', trim: '#d2d3d1' },
  'Library South': { wall: '#b9ab92', trim: '#c7af90', windows: 'band' },
  'Langdale Hall': { wall: '#5e5354', trim: '#8a817b' },
  'Classroom South': { wall: '#dcd7cc', trim: '#a8957f', windows: 'band' },
  'Student Center West': { wall: '#bfb9ae', trim: '#d9d0bc', windows: 'band' },
  'Student Center East': { wall: '#c8c6c0', trim: '#54463d', glass: '#3d585c', windows: 'band' },
  'Student Recreation Center': {
    wall: '#e3e6e6',
    trim: '#bdb8ad',
    glass: '#5c6a72',
    windows: 'glass',
  },
  'University Bookstore': { wall: '#c2bfb7', trim: '#8f8d88', windows: 'band' },
  'Urban Life Building': { wall: '#776e70', trim: '#a8a39e', glass: '#25272a', windows: 'band' },
  'Arts & Humanities': { wall: '#e4e2dc', trim: '#c9c6bd', glass: '#2f63c8', windows: 'band' },
  'GSU Sports Arena': { wall: '#d5cbb4', trim: '#b5ab94', windows: 'blank' },
  'Courtland North': { wall: '#9f5c43', trim: '#d8cbb4' },
  'Courtland Building': { wall: '#6e3626', trim: '#c9b9a0' },
  'Dahlberg Hall': { wall: '#e9e6df', trim: '#cfc8b8', roof: '#675c4e' },
  'Natural Science Center': { wall: '#6c5d57', trim: '#a39488' },
  'Science Annex': { wall: '#8b4f3c', trim: '#3b424b' },
  'Petit Science Center': { wall: '#545858', trim: '#d4cdbd', windows: 'band' },
  'Practice Facility': { wall: '#8f9597', trim: '#6f7577', roof: '#d9d9d5', windows: 'blank' },
  'University Lofts': { wall: '#d3cfc4', trim: '#b5b0a4', glass: '#17223b' },
  'Research Science Center': {
    wall: '#b3a998',
    trim: '#707478',
    glass: '#26323a',
    windows: 'band',
  },
  'Hurt Building': { wall: '#d6cfbd', trim: '#e4e1d8', glass: '#3c4443' },
}
const DECK: Look = { wall: '#adaeab', trim: '#c4c5c1', windows: 'deck' }
// anything without a look of its own gets one of these, picked by where it is
const OTHERS = ['#b8a48c', '#a46a52', '#c9c2b5', '#8f8478', '#d4ccbc', '#9a7f6a']

function lookOf(b: Building, i: number): Look {
  if (b.deck) return { ...DECK, ...(b.name === 'University Lofts Parking' && { wall: '#9c9e9b' }) }
  if (b.name && LOOKS[b.name]) return LOOKS[b.name]!
  return { wall: OTHERS[Math.floor(hash(i, 7) * OTHERS.length)]! }
}

export type Sprite = {
  canvas: HTMLCanvasElement
  x: number
  y: number
  // per column, how far down the screen the building's footprint reaches. anyone standing
  // above that line in a column the building covers is behind it
  front: Int32Array
  over: boolean
  wall: number
}

const ROOF = rgb('#c4c1b8')
const GLASS = rgb('#34506b')
const DOOR = rgb('#2c2522')

export function makeBuilding(b: Building, index: number): Sprite {
  const look = lookOf(b, index)
  const wall = rgb(look.wall)
  const trim = rgb(look.trim ?? look.wall)
  const glass = look.glass ? rgb(look.glass) : GLASS
  const style = look.windows ?? 'punched'
  // a bridge floats over the path, only its edge shows
  const W = b.over ? 9 : wallHeight(b.height)

  const xs = b.points.map((p) => artX(p[0]!))
  const ys = b.points.map((p) => artY(p[1]!))
  const ox = Math.floor(Math.min(...xs)) - 2
  const oy = Math.floor(Math.min(...ys)) - W - 2
  const w = Math.ceil(Math.max(...xs)) - ox + 3
  const h = Math.ceil(Math.max(...ys)) - oy + 3
  const foot = mask(w, h, ox, oy, (ctx) => ctx.fill(shape(b.points)))
  const at = (x: number, y: number) => y * w + x
  const roof = new Uint8Array(w * h)
  for (let y = 0; y + W < h; y++) for (let x = 0; x < w; x++) roof[at(x, y)] = foot[at(x, y + W)]!

  // for every wall pixel, the bottom of the wall it's on (from the bottom up per column)
  const base = new Int32Array(w * h).fill(-1)
  const front = new Int32Array(w).fill(-1)
  for (let x = 0; x < w; x++) {
    let bottom = -1
    for (let y = h - 1; y >= 0; y--) {
      const inFoot = foot[at(x, y)]
      if (inFoot && (y === h - 1 || !foot[at(x, y + 1)])) bottom = y
      if (inFoot && front[x] === -1) front[x] = y + oy
      if (bottom >= 0 && bottom - y < W && !roof[at(x, y)]) base[at(x, y)] = bottom
    }
  }

  const { put, toCanvas } = pixels(w, h)
  const filled = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < h && (roof[at(x, y)] || base[at(x, y)]! >= 0)
  const isRoof = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && roof[at(x, y)]
  const rim = (x: number, y: number) =>
    !isRoof(x - 1, y) || !isRoof(x + 1, y) || !isRoof(x, y - 1) || !isRoof(x, y + 1)

  // roof: a parapet round the edge, a shadow inside it, gravel in the middle
  // a grey roof leaning toward the wall's color, so you can tell buildings apart from above
  const top = b.deck || b.over ? rgb('#b9bab6') : look.roof ? rgb(look.roof) : mix(ROOF, wall, 0.3)
  const used = new Uint8Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!isRoof(x, y)) continue
      const i = at(x, y)
      const near = rim(x - 1, y) || rim(x + 1, y) || rim(x, y - 1) || rim(x, y + 1)
      if (rim(x, y)) put(i, shade(trim, 1.1))
      else if (near && !b.deck) put(i, wall)
      else if (near || rim(x - 2, y) || rim(x, y - 2)) put(i, shade(top, 0.8))
      else if (b.deck && (x + ox) % 6 === 0 && (y + oy) % 18 > 3 && (y + oy) % 18 < 11)
        put(i, rgb('#ecebe4'))
      // seams between the roof's sheets
      else if ((x + ox) % 12 === 0 || (y + oy) % 16 === 0) put(i, shade(top, 0.95))
      else put(i, hash(x + ox, y + oy, 9) < 0.08 ? shade(top, 0.93) : top)
      if (rim(x, y) || near || rim(x - 2, y) || rim(x, y - 2)) used[i] = 1
    }

  // boxes on the roof (air handlers and the like), more on a bigger roof
  if (!b.deck && !b.over) {
    let area = 0
    for (const v of roof) area += v
    const want = Math.min(6, Math.floor(area / 700))
    for (let tries = 0, made = 0; tries < 40 && made < want; tries++) {
      const bw = 5 + Math.floor(hash(index, tries, 11) * 5)
      const bh = 4 + Math.floor(hash(index, tries, 12) * 3)
      const bx = Math.floor(hash(index, tries, 13) * (w - bw))
      const by = Math.floor(hash(index, tries, 14) * (h - bh))
      let fits = true
      for (let y = by - 1; y <= by + bh && fits; y++)
        for (let x = bx - 1; x <= bx + bw + 1 && fits; x++)
          if (!isRoof(x, y) || used[at(x, y)]) fits = false
      if (!fits) continue
      made++
      for (let y = by - 1; y <= by + bh; y++)
        for (let x = bx - 1; x <= bx + bw + 1; x++) {
          const i = at(x, y)
          used[i] = 1
          const edge = x === bx - 1 || x === bx + bw || y === by - 1 || y === by + bh
          if (x === bx + bw + 1) put(i, shade(top, 0.75))
          else if (edge) put(i, rgb('#55575d'))
          else put(i, y >= by + bh - 2 ? rgb('#8c8e93') : rgb('#b6b8bb'))
        }
    }
  }

  // walls: shaded by which way they face, windows floor by floor
  const floors = Math.max(1, Math.round(b.height / 3.5))
  const rows = Math.max(1, Math.min(floors, Math.floor((W - 2) / 4)))
  const pitch = (W - 2) / rows
  const door =
    b.door && b.door[3]! > 0.15 && !b.over
      ? { x: Math.round(artX(b.door[0]!)) - ox, y: Math.round(artY(b.door[1]!)) - oy }
      : null

  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = at(x, y)
      const bottom = base[i]!
      if (bottom < 0) continue
      const t = bottom - y
      if (b.over && t < W - 3) continue

      // which way: walls going down to the right face south west, into the light
      const l = x > 0 ? base[at(x - 1, y)]! : -1
      const r = x < w - 1 ? base[at(x + 1, y)]! : -1
      const slope = l >= 0 && r >= 0 ? r - l : 0
      const lit = slope > 0 ? 1.04 : slope < 0 ? 0.88 : 0.96
      let color = shade(wall, lit)

      const f = ((t - 1) % pitch) / pitch
      const row = Math.floor((t - 1) / pitch)
      const wx = x + ox
      const pane = (on: boolean) => {
        if (on) color = shade(f > 0.55 ? mix(glass, rgb('#a9c4d8'), 0.35) : glass, lit)
      }
      if (t >= 1 && t <= W - 2 && !b.over) {
        if (style === 'punched') pane(f >= 0.2 && f < 0.75 && wx % 4 > 0 && wx % 4 < 3)
        else if (style === 'band') pane(f >= 0.25 && f < 0.75 && wx % 6 !== 0)
        else if (style === 'glass') pane(f >= 0.15 && wx % 5 !== 0)
        else if (style === 'blank')
          pane(row === 0 && f >= 0.2 && f < 0.8 && wx % 12 > 4 && wx % 12 < 9)
        else if (style === 'deck') {
          if (f >= 0.25 && f < 0.85 && wx % 10 !== 0) color = shade(rgb('#3d3f44'), lit)
        }
        // shop windows along the ground floor
        if (row === 0 && style !== 'deck' && style !== 'blank' && rows > 1)
          pane(f >= 0.15 && f < 0.9 && wx % 6 !== 0)
      }
      if (style !== 'deck' && row >= 0 && f < 0.12 && t > 1 && t < W - 2)
        color = shade(trim, lit * 0.95)
      if (
        door &&
        Math.abs(x - door.x) <= 3 &&
        Math.abs(bottom - door.y) <= 4 &&
        t < Math.min(7, W - 2)
      )
        color = Math.abs(x - door.x) === 3 || t === Math.min(7, W - 2) - 1 ? shade(trim, 1) : DOOR
      // a dark line under the roof edge and along the ground
      if (isRoof(x, y - 1)) color = shade(color, 0.62)
      else if (t === 0) color = shade(color, 0.78)
      put(i, color)
    }

  // a dark outline all the way round
  const line = shade(wall, 0.32)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (filled(x, y)) continue
      if (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))
        put(at(x, y), line)
    }

  return { canvas: toCanvas(), x: ox, y: oy, front, over: !!b.over, wall: W }
}

// back to front, so a building further down the screen covers the one behind it
export const makeBuildings = () =>
  map.buildings
    .map((b, i) => makeBuilding(b, i))
    .map((s, i) => ({ s, i, bottom: Math.max(...s.front) }))
    .sort((a, b) => a.bottom - b.bottom)
