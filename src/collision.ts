import { BOUNDS } from '../shared/protocol'

export type Point = { x: number; z: number }
export type Polygon = {
  points: Point[]
  // bounding box so most buildings get skipped without checking every wall
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export function polygon(points: number[][]): Polygon {
  const pts = points.map(([x, z]) => ({ x: x!, z: z! }))
  const xs = pts.map((p) => p.x)
  const zs = pts.map((p) => p.z)
  return {
    points: pts,
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  }
}

export function pointInPolygon(p: Point, points: Point[]) {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i]!
    const b = points[j]!
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) {
      inside = !inside
    }
  }
  return inside
}

export function closestOnSegment(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)),
  )
  return { x: a.x + t * dx, z: a.z + t * dz }
}

// pushes a circle (the player) out of a building if they overlap
export function outOfPolygon(p: Point, radius: number, poly: Polygon): Point {
  if (
    p.x < poly.minX - radius ||
    p.x > poly.maxX + radius ||
    p.z < poly.minZ - radius ||
    p.z > poly.maxZ + radius
  ) {
    return p
  }

  let closest = p
  let best = Infinity
  const pts = poly.points
  for (let i = 0; i < pts.length; i++) {
    const c = closestOnSegment(p, pts[i]!, pts[(i + 1) % pts.length]!)
    const d = Math.hypot(p.x - c.x, p.z - c.z)
    if (d < best) {
      best = d
      closest = c
    }
  }

  const inside = pointInPolygon(p, pts)
  if (!inside && best >= radius) return p
  if (best === 0) return p // exactly on a wall, next frame sorts it out

  // push away from the nearest wall, or through it if we ended up inside
  const dir = inside ? -1 : 1
  return {
    x: closest.x + ((p.x - closest.x) / best) * radius * dir,
    z: closest.z + ((p.z - closest.z) / best) * radius * dir,
  }
}

// do segments ab and cd cross (touching doesn't count)
function crosses(a: Point, b: Point, c: Point, d: Point) {
  const side = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x)
  return side(c, d, a) * side(c, d, b) < 0 && side(a, b, c) * side(a, b, d) < 0
}

/** is there a building between a and b. voices get muffled through one */
export function lineBlocked(a: Point, b: Point, buildings: Polygon[]) {
  const minX = Math.min(a.x, b.x)
  const maxX = Math.max(a.x, b.x)
  const minZ = Math.min(a.z, b.z)
  const maxZ = Math.max(a.z, b.z)
  for (const poly of buildings) {
    if (poly.maxX < minX || poly.minX > maxX || poly.maxZ < minZ || poly.minZ > maxZ) continue
    const pts = poly.points
    for (let e = 0; e < pts.length; e++) {
      if (crosses(a, b, pts[e]!, pts[(e + 1) % pts.length]!)) return true
    }
  }
  return false
}

export function resolveCollisions(p: Point, radius: number, buildings: Polygon[]): Point {
  let out = p
  // twice, since getting pushed out of one building can push you into the one next to it
  for (let pass = 0; pass < 2; pass++) {
    for (const b of buildings) out = outOfPolygon(out, radius, b)
  }
  return {
    x: Math.max(BOUNDS.west + radius, Math.min(BOUNDS.east - radius, out.x)),
    z: Math.max(BOUNDS.north + radius, Math.min(BOUNDS.south - radius, out.z)),
  }
}

// longest single step. bigger frames get split up so you can't skip through a wall
const MAX_STEP = 1 / 30
// after a long pause (tab in the background) just stop instead of replaying it all
const MAX_FRAME = 0.5

/**
 * Moves the player for one frame. On a slow computer frames are long, so this takes
 * several small steps instead of one big one (capping the frame time made people on slow
 * laptops walk in slow motion).
 */
export function walk(
  from: Point,
  dir: Point,
  speed: number,
  delta: number,
  radius: number,
  buildings: Polygon[],
): Point {
  let pos = from
  let left = Math.min(delta, MAX_FRAME)
  while (left > 0) {
    const dt = Math.min(left, MAX_STEP)
    pos = resolveCollisions(
      { x: pos.x + dir.x * speed * dt, z: pos.z + dir.z * speed * dt },
      radius,
      buildings,
    )
    left -= dt
  }
  return pos
}
