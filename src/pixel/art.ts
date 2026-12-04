import { map } from '../world'

// art pixels per meter. the whole map is drawn this small once and then scaled up in whole
// steps, that's what makes it look like an old handheld game
export const A = 3

// the drawn area: the walkable map and the 60 m round it that crop-map keeps
export const EXT = {
  west: map.bounds.west - 60,
  north: map.bounds.north - 60,
  east: map.bounds.east + 60,
  south: map.bounds.south + 60,
}

export const artX = (x: number) => (x - EXT.west) * A
export const artY = (z: number) => (z - EXT.north) * A

export type RGB = [number, number, number]

export const rgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}
export const shade = (c: RGB, f: number): RGB => [
  Math.min(255, c[0] * f),
  Math.min(255, c[1] * f),
  Math.min(255, c[2] * f),
]
export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]

// same numbers in, same noise out, so the map looks the same every load
export function hash(x: number, y: number, seed = 0) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

export const shape = (points: number[][], close = true) => {
  const p = new Path2D()
  points.forEach(([x, z], i) => (i ? p.lineTo(x!, z!) : p.moveTo(x!, z!)))
  if (close) p.closePath()
  return p
}

// draw in meters, keep the pixels that came out more than half covered. no blurry edges
export function mask(
  w: number,
  h: number,
  ox: number,
  oy: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
) {
  const ctx = canvas(w, h).getContext('2d', { willReadFrequently: true })!
  ctx.setTransform(A, 0, 0, A, -EXT.west * A - ox, -EXT.north * A - oy)
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'round'
  draw(ctx)
  const alpha = ctx.getImageData(0, 0, w, h).data
  const out = new Uint8Array(w * h)
  for (let i = 0; i < out.length; i++) out[i] = alpha[i * 4 + 3]! > 127 ? 1 : 0
  return out
}

// a pixel buffer with a put() that takes a color
export function pixels(w: number, h: number) {
  const img = new ImageData(w, h)
  const put = (i: number, c: RGB, a = 255) => {
    img.data[i * 4] = c[0]
    img.data[i * 4 + 1] = c[1]
    img.data[i * 4 + 2] = c[2]
    img.data[i * 4 + 3] = a
  }
  const toCanvas = () => {
    const c = canvas(w, h)
    c.getContext('2d')!.putImageData(img, 0, 0)
    return c
  }
  return { img, put, toCanvas }
}
