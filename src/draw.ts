import { BOUNDS, VOICE_MAX_DISTANCE } from '../shared/protocol'
import { INTERP_DELAY, sample } from './interpolation'
import { game } from './state'
import { map, type Line } from './world'

// pixels per meter, the mouse wheel changes it
export const view = { scale: 5 }
export const MIN_SCALE = 2.5
export const MAX_SCALE = 18

// building name -> how many board posts are about it, drawn as a pin over its name
export const pins = new Map<string, number>()

// how big a person is drawn (they'd be a dot at real size)
const BODY = 1.4
const BUBBLE_MS = 6000

const shape = (points: number[][], close = true) => {
  const p = new Path2D()
  points.forEach(([x, z], i) => (i ? p.lineTo(x!, z!) : p.moveTo(x!, z!)))
  if (close) p.closePath()
  return p
}
const shapes = (list: number[][][]) => {
  const p = new Path2D()
  for (const pts of list) p.addPath(shape(pts))
  return p
}

// everything that doesn't move, made once, in meters
const ground = {
  lots: shapes(map.lots),
  green: shapes([...map.parks, ...map.lawns]),
  plazas: shapes([...map.plazas, ...map.pavers]),
  beds: shapes(map.beds),
}
const lines = (list: Line[]) => list.map((l) => ({ ...l, path: shape(l.points, false) }))
const roads = lines(map.roads)
const paths = lines(map.paths)
const crossings = lines(map.crossings)
const buildings = map.buildings.map((b) => ({ ...b, path: shape(b.points) }))

// one label per building, on its biggest piece
function area(points: number[][]) {
  let a = 0
  for (let i = 0, j = points.length - 1; i < points.length; j = i++)
    a += points[j]![0]! * points[i]![1]! - points[i]![0]! * points[j]![1]!
  return Math.abs(a / 2)
}
function centroid(points: number[][]) {
  let x = 0
  let z = 0
  for (const [px, pz] of points) {
    x += px!
    z += pz!
  }
  return { x: x / points.length, z: z / points.length }
}
const biggest = new Map<string, number[][]>()
for (const b of map.buildings) {
  if (!b.name || b.over) continue
  const had = biggest.get(b.name)
  if (!had || area(b.points) > area(had)) biggest.set(b.name, b.points)
}
const labels = [...biggest].map(([name, points]) => ({ name, ...centroid(points) }))

// street names along each street's longest straight piece
const short = (name: string) =>
  name
    .replace(/ (Northeast|Northwest|Southeast|Southwest)$/, '')
    .replace(/ Street$/, ' St')
    .replace(/ Avenue$/, ' Ave')
    .replace(/ Boulevard$/, ' Blvd')
    .replace(/ Drive$/, ' Dr')
const streetLabels = new Map<string, { x: number; z: number; angle: number; len: number }>()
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
    streetLabels.set(r.name, { x: (ax! + bx!) / 2, z: (az! + bz!) / 2, angle, len })
  }
}

// the area you can't walk to, darkened: a big box with the map cut out of it
const outside = new Path2D()
outside.rect(BOUNDS.west - 2000, BOUNDS.north - 2000, 4000 + BOUNDS.east - BOUNDS.west, 4000)
outside.rect(BOUNDS.west, BOUNDS.north, BOUNDS.east - BOUNDS.west, BOUNDS.south - BOUNDS.north)

function strokeLines(ctx: CanvasRenderingContext2D, list: typeof roads, color: string, extra = 0) {
  ctx.strokeStyle = color
  for (const l of list) {
    ctx.lineWidth = l.width + extra
    ctx.stroke(l.path)
  }
}

export function drawMap(ctx: CanvasRenderingContext2D, now: number) {
  const { width, height } = ctx.canvas
  const dpr = window.devicePixelRatio || 1
  const s = view.scale * dpr

  // camera on me, north up
  ctx.setTransform(s, 0, 0, s, width / 2 - game.x * s, height / 2 - game.z * s)
  ctx.fillStyle = '#d8d4cc'
  ctx.fillRect(game.x - width / s, game.z - height / s, (2 * width) / s, (2 * height) / s)

  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.fillStyle = '#c4c1ba'
  ctx.fill(ground.lots)
  ctx.fillStyle = '#a7c48b'
  ctx.fill(ground.green)
  ctx.fillStyle = '#e9e1d2'
  ctx.fill(ground.plazas)
  ctx.fillStyle = '#86ad69'
  ctx.fill(ground.beds)

  // curbs first, then the asphalt over them
  strokeLines(ctx, roads, '#b3aea4', 1.2)
  strokeLines(ctx, roads, '#55595f')
  ctx.setLineDash([0.6, 0.6])
  strokeLines(ctx, crossings, 'rgba(255,255,255,0.85)')
  ctx.setLineDash([])
  strokeLines(
    ctx,
    paths.filter((p) => !p.steps),
    '#eeeae2',
  )
  ctx.setLineDash([0.3, 0.35])
  strokeLines(
    ctx,
    paths.filter((p) => p.steps),
    '#cfc8bb',
  )
  ctx.setLineDash([])

  // buildings with a bit of shadow to the south east, so they stand up off the ground
  ctx.save()
  ctx.translate(1.6, 1.6)
  ctx.fillStyle = 'rgba(40, 40, 50, 0.22)'
  for (const b of buildings) if (!b.over) ctx.fill(b.path)
  ctx.restore()
  ctx.lineWidth = 0.35
  for (const b of buildings) {
    if (b.over) continue
    ctx.fillStyle = b.deck ? '#bfc3c9' : b.gsu ? '#dfe6f2' : '#cfccc6'
    ctx.strokeStyle = b.gsu ? '#2f4f80' : '#8d8a85'
    ctx.fill(b.path)
    ctx.stroke(b.path)
  }

  for (const [x, z] of map.trees) {
    ctx.beginPath()
    ctx.arc(x!, z!, 3.2, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(92, 138, 70, 0.85)'
    ctx.fill()
  }

  // bridges and overhangs: you walk under them
  ctx.setLineDash([0.8, 0.6])
  for (const b of buildings) {
    if (!b.over) continue
    ctx.fillStyle = 'rgba(47, 79, 128, 0.18)'
    ctx.strokeStyle = '#2f4f80'
    ctx.fill(b.path)
    ctx.stroke(b.path)
  }
  ctx.setLineDash([])

  ctx.fillStyle = 'rgba(20, 24, 32, 0.35)'
  ctx.fill(outside, 'evenodd')

  // how far your voice carries
  ctx.beginPath()
  ctx.arc(game.x, game.z, VOICE_MAX_DISTANCE, 0, Math.PI * 2)
  ctx.lineWidth = 0.25
  ctx.setLineDash([1, 1])
  ctx.strokeStyle = 'rgba(37, 99, 235, 0.45)'
  ctx.stroke()
  ctx.setLineDash([])

  // text is drawn in screen pixels, so it stays the same size at any zoom
  const toScreen = (x: number, z: number) => ({
    x: width / 2 + (x - game.x) * s,
    y: height / 2 + (z - game.z) * s,
  })
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'

  if (view.scale > 3.5) {
    ctx.font = `italic ${11 * dpr}px system-ui, sans-serif`
    for (const [name, l] of streetLabels) {
      const p = toScreen(l.x, l.z)
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(l.angle)
      ctx.fillStyle = '#f3f1ec'
      ctx.fillText(short(name), 0, 0)
      ctx.restore()
    }
  }

  ctx.font = `600 ${12 * dpr}px system-ui, sans-serif`
  ctx.lineWidth = 3 * dpr
  for (const l of labels) {
    const p = toScreen(l.x, l.z)
    if (p.x < -200 || p.x > width + 200 || p.y < -50 || p.y > height + 50) continue
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'
    ctx.strokeText(l.name, p.x, p.y)
    ctx.fillStyle = '#1f2d45'
    ctx.fillText(l.name, p.x, p.y)

    const count = pins.get(l.name)
    if (!count) continue
    const y = p.y - 20 * dpr
    ctx.beginPath()
    ctx.arc(p.x, y, 9 * dpr, 0, Math.PI * 2)
    ctx.fillStyle = '#f59e0b'
    ctx.fill()
    ctx.lineWidth = 2 * dpr
    ctx.strokeStyle = '#fff'
    ctx.stroke()
    ctx.fillStyle = '#111'
    ctx.fillText(String(count), p.x, y + 0.5 * dpr)
    ctx.lineWidth = 3 * dpr
  }

  // everyone else where they were a moment ago (see interpolation.ts), me on top
  const people: { id: string; x: number; z: number; name: string; color: string }[] = []
  for (const [id, buffer] of game.snapshots) {
    const p = sample(buffer, now - INTERP_DELAY)
    const info = game.players.get(id)
    if (p && info) people.push({ id, x: p.x, z: p.z, ...info })
  }
  if (game.me) people.push({ ...game.me, x: game.x, z: game.z })

  for (const p of people) drawPerson(ctx, p, toScreen(p.x, p.z), s, dpr, now)
}

function drawPerson(
  ctx: CanvasRenderingContext2D,
  p: { id: string; name: string; color: string },
  at: { x: number; y: number },
  s: number,
  dpr: number,
  now: number,
) {
  // never smaller than a few pixels, zoomed out you'd lose them
  const r = Math.max(BODY * s, 6 * dpr)
  const talking = game.speaking.has(p.id)

  if (talking) {
    ctx.beginPath()
    ctx.arc(at.x, at.y, r + (4 + 2 * Math.sin(now / 120)) * dpr, 0, Math.PI * 2)
    ctx.strokeStyle = '#22c55e'
    ctx.lineWidth = 3 * dpr
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.arc(at.x, at.y, r, 0, Math.PI * 2)
  ctx.fillStyle = p.color
  ctx.fill()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2 * dpr
  ctx.stroke()

  ctx.font = `600 ${12 * dpr}px system-ui, sans-serif`
  const nameY = at.y - r - 10 * dpr
  ctx.lineWidth = 3 * dpr
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'
  ctx.strokeText(p.name, at.x, nameY)
  ctx.fillStyle = '#fff'
  ctx.fillText(p.name, at.x, nameY)

  const said = game.said.get(p.id)
  if (!said || now - said.at > BUBBLE_MS) return
  const text = said.text.length > 60 ? said.text.slice(0, 57) + '...' : said.text
  ctx.font = `${13 * dpr}px system-ui, sans-serif`
  const w = ctx.measureText(text).width + 16 * dpr
  const h = 24 * dpr
  const y = nameY - 12 * dpr - h
  ctx.fillStyle = 'rgba(255,255,255,0.95)'
  ctx.beginPath()
  ctx.roundRect(at.x - w / 2, y, w, h, 8 * dpr)
  ctx.fill()
  ctx.fillStyle = '#111'
  ctx.fillText(text, at.x, y + h / 2)
}
