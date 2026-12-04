import { BOUNDS, VOICE_MAX_DISTANCE } from '../shared/protocol'
import { INTERP_DELAY, sample } from './interpolation'
import { A, artX, artY } from './pixel/art'
import { makeBuildings, type Sprite } from './pixel/buildings'
import { makeGround } from './pixel/ground'
import { person, tree, type Facing } from './pixel/sprites'
import { game } from './state'
import { map } from './world'

// screen pixels per art pixel. whole numbers only, so every art pixel is the same size
export const view = { zoom: 3 }
const MIN_ZOOM = 1
const MAX_ZOOM = 5

export function zoomBy(steps: number) {
  view.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom + steps))
}

// where a click on the canvas is on the map, in meters
export function toWorld(cssX: number, cssY: number, canvas: HTMLCanvasElement) {
  const s = view.zoom * A
  return {
    x: game.x + (cssX - canvas.clientWidth / 2) / s,
    z: game.z + (cssY - canvas.clientHeight / 2) / s,
  }
}

// building name -> how many board posts are about it, drawn as a pin over its name
export const pins = new Map<string, number>()

const BUBBLE_MS = 6000

// everything that doesn't move is drawn once, here
const ground = makeGround()
const built = makeBuildings()
const sprites = built.map((b) => b.s)
// by the building's place in map.json
const spriteOf = new Map(built.map((b) => [b.i, b.s]))
const trees = [tree(0), tree(1)]

// in front of me means further down the screen in a column the building covers
function behind(s: Sprite, x: number, y: number) {
  const col = Math.round(x) - s.x
  return !s.over && col >= 0 && col < s.front.length && s.front[col]! > y
}

// one name per building, on the roof of its biggest piece
function area(points: number[][]) {
  let a = 0
  for (let i = 0, j = points.length - 1; i < points.length; j = i++)
    a += points[j]![0]! * points[i]![1]! - points[i]![0]! * points[j]![1]!
  return Math.abs(a / 2)
}
const biggest = new Map<string, number>()
map.buildings.forEach((b, i) => {
  if (!b.name || b.over) return
  const had = biggest.get(b.name)
  if (had === undefined || area(b.points) > area(map.buildings[had]!.points)) biggest.set(b.name, i)
})
const labels = [...biggest].map(([name, i]) => {
  const pts = map.buildings[i]!.points
  const x = pts.reduce((a, p) => a + p[0]!, 0) / pts.length
  const z = pts.reduce((a, p) => a + p[1]!, 0) / pts.length
  return { name, x: artX(x), y: artY(z) - spriteOf.get(i)!.wall }
})

// street names along each street's longest straight piece
const short = (name: string) =>
  name
    .replace(/ (Northeast|Northwest|Southeast|Southwest)$/, '')
    .replace(/ Street$/, ' St')
    .replace(/ Avenue$/, ' Ave')
    .replace(/ Boulevard$/, ' Blvd')
    .replace(/ Drive$/, ' Dr')
const streetLabels = new Map<string, { x: number; y: number; angle: number; len: number }>()
for (const r of map.roads) {
  if (!r.name) continue
  for (let i = 1; i < r.points.length; i++) {
    const [ax, az] = r.points[i - 1]!
    const [bx, bz] = r.points[i]!
    const len = Math.hypot(bx! - ax!, bz! - az!)
    const had = streetLabels.get(r.name)
    if (had && had.len >= len) continue
    let angle = Math.atan2(bz! - az!, bx! - ax!)
    // never upside down
    if (angle > Math.PI / 2) angle -= Math.PI
    if (angle < -Math.PI / 2) angle += Math.PI
    streetLabels.set(r.name, { x: artX((ax! + bx!) / 2), y: artY((az! + bz!) / 2), angle, len })
  }
}

// the area you can't walk to, darkened: a big box with the map cut out of it
const outside = new Path2D()
outside.rect(-5000, -5000, 10000 + ground.width, 10000 + ground.height)
outside.rect(
  artX(BOUNDS.west),
  artY(BOUNDS.north),
  (BOUNDS.east - BOUNDS.west) * A,
  (BOUNDS.south - BOUNDS.north) * A,
)

// which way each person faces and how far they've walked, for the walk cycle
const motion = new Map<string, { x: number; z: number; facing: Facing; dist: number; at: number }>()

function stepOf(id: string, x: number, z: number, now: number) {
  let m = motion.get(id)
  if (!m) motion.set(id, (m = { x, z, facing: 'down', dist: 0, at: 0 }))
  const dx = x - m.x
  const dz = z - m.z
  const d = Math.hypot(dx, dz)
  if (d > 0.01) {
    m.facing = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'right' : 'left') : dz > 0 ? 'down' : 'up'
    m.dist += d
    m.at = now
    m.x = x
    m.z = z
  }
  const moving = now - m.at < 150
  return { facing: m.facing, frame: moving ? Math.floor(m.dist / 0.9) % 4 : 0 }
}

type Thing = { y: number; x: number; draw: (ctx: CanvasRenderingContext2D) => void; w: number }

export function drawMap(ctx: CanvasRenderingContext2D, now: number) {
  const { width, height } = ctx.canvas
  const dpr = window.devicePixelRatio || 1
  const z = view.zoom * dpr

  // camera on me, north up, snapped to whole screen pixels
  const tx = Math.round(width / 2 - artX(game.x) * z)
  const ty = Math.round(height / 2 - artY(game.z) * z)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#3a3f4b'
  ctx.fillRect(0, 0, width, height)
  ctx.setTransform(z, 0, 0, z, tx, ty)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(ground, 0, 0)

  const onScreen = (x: number, y: number, w: number, h: number) =>
    x * z + tx < width && (x + w) * z + tx > 0 && y * z + ty < height && (y + h) * z + ty > 0
  for (const s of sprites)
    if (!s.over && onScreen(s.x, s.y, s.canvas.width, s.canvas.height))
      ctx.drawImage(s.canvas, s.x, s.y)

  // trees and people top to bottom, so whoever's lower on the screen is in front
  const things: Thing[] = []
  map.trees.forEach(([x, zz], i) => {
    const ax = Math.round(artX(x!))
    const ay = Math.round(artY(zz!))
    if (onScreen(ax - 9, ay - 21, 18, 22))
      things.push({ x: ax, y: ay, w: 18, draw: (c) => c.drawImage(trees[i % 2]!, ax - 9, ay - 20) })
  })

  const people: { id: string; x: number; z: number; name: string; color: string }[] = []
  for (const [id, buffer] of game.snapshots) {
    const p = sample(buffer, now - INTERP_DELAY)
    const info = game.players.get(id)
    if (p && info) people.push({ id, x: p.x, z: p.z, ...info })
  }
  if (game.me) people.push({ ...game.me, x: game.x, z: game.z })

  const drawn: { p: (typeof people)[number]; x: number; y: number; sprite: HTMLCanvasElement }[] =
    []
  for (const p of people) {
    const x = Math.round(artX(p.x) * z) / z
    const y = Math.round(artY(p.z) * z) / z
    const { facing, frame } = stepOf(p.id, p.x, p.z, now)
    const sprite = person(p.id, p.color, facing, frame)
    drawn.push({ p, x, y, sprite })
    things.push({
      x,
      y,
      w: 12,
      draw: (c) => {
        c.fillStyle = 'rgba(20, 20, 30, 0.28)'
        c.beginPath()
        c.ellipse(x, y, 4.5, 1.6, 0, 0, Math.PI * 2)
        c.fill()
        if (game.speaking.has(p.id)) {
          c.strokeStyle = '#22c55e'
          c.lineWidth = 1
          c.beginPath()
          c.ellipse(x, y, 7 + Math.sin(now / 120), 3, 0, 0, Math.PI * 2)
          c.stroke()
        }
        c.drawImage(sprite, x - 6, y - 15)
      },
    })
  }

  things.sort((a, b) => a.y - b.y)
  for (const t of things) {
    t.draw(ctx)
    // then any building that stands in front of it, over it again
    for (const s of sprites) {
      if (!behind(s, t.x, t.y)) continue
      ctx.save()
      ctx.beginPath()
      ctx.rect(t.x - t.w / 2 - 1, t.y - 22, t.w + 2, 24)
      ctx.clip()
      ctx.drawImage(s.canvas, s.x, s.y)
      ctx.restore()
    }
  }

  // bridges go over everyone
  for (const s of sprites) if (s.over) ctx.drawImage(s.canvas, s.x, s.y)

  // me, faintly, when a building hides me
  const mine = drawn.find((d) => d.p.id === game.me?.id)
  if (mine && sprites.some((s) => behind(s, mine.x, mine.y))) {
    ctx.globalAlpha = 0.45
    ctx.drawImage(mine.sprite, mine.x - 6, mine.y - 15)
    ctx.globalAlpha = 1
  }

  ctx.fillStyle = 'rgba(20, 24, 40, 0.4)'
  ctx.fill(outside, 'evenodd')

  // how far your voice carries
  ctx.beginPath()
  ctx.arc(artX(game.x), artY(game.z), VOICE_MAX_DISTANCE * A, 0, Math.PI * 2)
  ctx.lineWidth = 1
  ctx.setLineDash([3, 3])
  ctx.strokeStyle = 'rgba(37, 99, 235, 0.55)'
  ctx.stroke()
  ctx.setLineDash([])

  // text is drawn in screen pixels, so it stays the same size at any zoom
  const toScreen = (x: number, y: number) => ({ x: tx + x * z, y: ty + y * z })
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const font = (px: number, weight = 700) =>
    `${weight} ${Math.round(px * dpr)}px ui-monospace, Menlo, Consolas, monospace`

  if (view.zoom >= 2) {
    ctx.font = font(11)
    for (const [name, l] of streetLabels) {
      const p = toScreen(l.x, l.y)
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(l.angle)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.fillText(short(name), 0, 0)
      ctx.restore()
    }
  }

  // names on little signs, like the ones by a door in those games
  ctx.font = font(12)
  for (const l of labels) {
    const p = toScreen(l.x, l.y)
    if (p.x < -200 || p.x > width + 200 || p.y < -50 || p.y > height + 50) continue
    const w = ctx.measureText(l.name).width + 12 * dpr
    const h = 18 * dpr
    sign(ctx, p.x - w / 2, p.y - h / 2, w, h, dpr)
    ctx.fillStyle = '#26263a'
    ctx.fillText(l.name, p.x, p.y + dpr)

    const count = pins.get(l.name)
    if (!count) continue
    const s = 16 * dpr
    const px = p.x + w / 2 - 4 * dpr
    const py = p.y - h / 2 - s + 4 * dpr
    ctx.fillStyle = '#22202a'
    ctx.fillRect(px - dpr, py - dpr, s + 2 * dpr, s + 2 * dpr)
    ctx.fillStyle = '#f59e0b'
    ctx.fillRect(px, py, s, s)
    ctx.fillStyle = '#111'
    ctx.font = font(11)
    ctx.fillText(String(count), px + s / 2, py + s / 2 + dpr)
    ctx.font = font(12)
  }

  for (const d of drawn) {
    const p = toScreen(d.x, d.y - 15)
    drawName(ctx, d.p, p, dpr, now, font)
  }
}

// a white box with a dark double edge
function sign(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  dpr: number,
) {
  ctx.fillStyle = '#22202a'
  ctx.fillRect(x - dpr, y - dpr, w + 2 * dpr, h + 2 * dpr)
  ctx.fillStyle = '#fbf8ee'
  ctx.fillRect(x, y, w, h)
  ctx.strokeStyle = '#9aa3b8'
  ctx.lineWidth = dpr
  ctx.strokeRect(x + 2 * dpr, y + 2 * dpr, w - 4 * dpr, h - 4 * dpr)
}

function drawName(
  ctx: CanvasRenderingContext2D,
  p: { id: string; name: string },
  at: { x: number; y: number },
  dpr: number,
  now: number,
  font: (px: number, weight?: number) => string,
) {
  ctx.font = font(11)
  const nameY = at.y - 9 * dpr
  ctx.lineWidth = 3 * dpr
  ctx.strokeStyle = 'rgba(20, 20, 30, 0.85)'
  ctx.strokeText(p.name, at.x, nameY)
  ctx.fillStyle = '#fff'
  ctx.fillText(p.name, at.x, nameY)

  const said = game.said.get(p.id)
  if (!said || now - said.at > BUBBLE_MS) return
  const text = said.text.length > 60 ? said.text.slice(0, 57) + '...' : said.text
  ctx.font = font(12, 500)
  const w = ctx.measureText(text).width + 16 * dpr
  const h = 24 * dpr
  const y = nameY - 10 * dpr - h
  // a little tail pointing down at whoever said it
  ctx.fillStyle = '#22202a'
  ctx.fillRect(at.x - 3 * dpr, y + h, 6 * dpr, 5 * dpr)
  sign(ctx, at.x - w / 2, y, w, h, dpr)
  ctx.fillStyle = '#fbf8ee'
  ctx.fillRect(at.x - 2 * dpr, y + h - dpr, 4 * dpr, 4 * dpr)
  ctx.fillStyle = '#26263a'
  ctx.fillText(text, at.x, y + h / 2 + dpr)
}
