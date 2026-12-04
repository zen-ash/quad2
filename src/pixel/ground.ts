import { map, type Line } from '../world'
import { A, EXT, hash, mask, pixels, rgb, shade, shape, type RGB } from './art'
import { wallHeight } from './buildings'

// every flat thing on the map, painted pixel by pixel once at load

const c = {
  walk: rgb('#e2ddd0'),
  joint: rgb('#cdc6b4'),
  grass: rgb('#84c75c'),
  tuft: rgb('#62a846'),
  grassEdge: rgb('#4c8a3a'),
  bed: rgb('#4f9a44'),
  leaf: rgb('#6dbb55'),
  bedEdge: rgb('#2f6230'),
  flowers: [rgb('#e65a50'), rgb('#f3d34c'), rgb('#f7f5ee'), rgb('#d977b5')],
  brick: rgb('#e2d2b4'),
  brick2: rgb('#dbc8a7'),
  mortar: rgb('#cfbb98'),
  brickEdge: rgb('#a68d6a'),
  lot: rgb('#9b9b9e'),
  lot2: rgb('#929295'),
  lotEdge: rgb('#77777b'),
  curb: rgb('#cfcabd'),
  road: rgb('#6c6e76'),
  road2: rgb('#65676f'),
  line: rgb('#ecd15a'),
  zebra: rgb('#f3f2ea'),
  path: rgb('#ede2c6'),
  path2: rgb('#e3d6b6'),
  pathEdge: rgb('#c4b48d'),
  step: rgb('#ab9d7d'),
}

const fill = (list: number[][][]) => (ctx: CanvasRenderingContext2D) => {
  for (const pts of list) ctx.fill(shape(pts))
}
const stroke =
  (list: Line[], extra = 0, dash: number[] = []) =>
  (ctx: CanvasRenderingContext2D) => {
    ctx.setLineDash(dash)
    for (const l of list) {
      ctx.lineWidth = l.width + extra
      ctx.stroke(shape(l.points, false))
    }
  }

export function makeGround() {
  const w = Math.round((EXT.east - EXT.west) * A)
  const h = Math.round((EXT.south - EXT.north) * A)
  const { img, put, toCanvas } = pixels(w, h)
  const at = (x: number, y: number) => y * w + x

  // big concrete slabs everywhere nothing else is
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const joint = x % 6 === 0 || y % 6 === 0
      put(at(x, y), joint ? c.joint : hash(x, y) < 0.04 ? shade(c.walk, 0.96) : c.walk)
    }

  // paints one layer, with a darker rim where it meets whatever is round it
  function layer(m: Uint8Array, paint: (x: number, y: number) => RGB, edge?: RGB) {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = at(x, y)
        if (!m[i]) continue
        const rim =
          edge &&
          (x === 0 ||
            y === 0 ||
            x === w - 1 ||
            y === h - 1 ||
            !m[i - 1] ||
            !m[i + 1] ||
            !m[i - w] ||
            !m[i + w])
        put(i, rim ? edge : paint(x, y))
      }
  }
  const layerOf = (draw: (ctx: CanvasRenderingContext2D) => void) => mask(w, h, 0, 0, draw)

  layer(layerOf(fill(map.lots)), (x, y) => (hash(x, y, 1) < 0.15 ? c.lot2 : c.lot), c.lotEdge)

  // grass with little tufts, one maybe in each 8 by 8 square
  layer(
    layerOf(fill([...map.parks, ...map.lawns])),
    (x, y) => {
      const cx = Math.floor(x / 8)
      const cy = Math.floor(y / 8)
      if (hash(cx, cy, 2) < 0.45) {
        const tx = x - cx * 8
        const ty = y - cy * 8
        if ((ty === 4 && (tx === 2 || tx === 4)) || (ty === 5 && tx === 3)) return c.tuft
      }
      return hash(x, y, 3) < 0.03 ? c.tuft : c.grass
    },
    c.grassEdge,
  )

  // brick pavers in a running bond
  layer(
    layerOf(fill([...map.plazas, ...map.pavers])),
    (x, y) => {
      const row = Math.floor(y / 3)
      const bx = x + (row % 2) * 3
      if (y % 3 === 0 || bx % 6 === 0) return c.mortar
      return hash(Math.floor(bx / 6), row, 4) < 0.3 ? c.brick2 : c.brick
    },
    c.brickEdge,
  )

  // bushes, a flower here and there
  layer(
    layerOf(fill(map.beds)),
    (x, y) => {
      const r = hash(x, y, 5)
      if (r < 0.012) return c.flowers[Math.floor(hash(x, y, 6) * 4)]!
      return (x + y * 3) % 5 === 0 || r > 0.85 ? c.leaf : c.bed
    },
    c.bedEdge,
  )

  // curb under the road, the road over it leaves a rim
  layer(layerOf(stroke(map.roads, 1.2)), () => c.curb)
  layer(layerOf(stroke(map.roads)), (x, y) => (hash(x, y, 7) < 0.12 ? c.road2 : c.road))
  // a dashed middle line on the wide streets: the road's own line made 0.4 m wide
  const wide = map.roads.filter((r) => r.name && r.width >= 9)
  layer(
    layerOf((ctx) => {
      ctx.setLineDash([3, 2.5])
      ctx.lineWidth = 0.4
      for (const r of wide) ctx.stroke(shape(r.points, false))
    }),
    () => c.line,
  )
  layer(layerOf(stroke(map.crossings, 0, [1, 1])), () => c.zebra)

  const walks = map.paths.filter((p) => !p.steps)
  const steps = map.paths.filter((p) => p.steps)
  layer(layerOf(stroke(walks)), (x, y) => (hash(x, y, 8) < 0.1 ? c.path2 : c.path), c.pathEdge)
  layer(layerOf(stroke(steps)), (x, y) => ((x + y) % 4 < 2 ? c.step : c.path), c.pathEdge)

  // shadows: each building's to the east, the bridges' straight down, a blob under each tree
  const dark = layerOf((ctx) => {
    for (const b of map.buildings) {
      if (b.over) continue
      const off = wallHeight(b.height) / A
      ctx.save()
      ctx.translate(off * 0.55, -off * 0.35)
      ctx.fill(shape(b.points))
      ctx.restore()
    }
    for (const b of map.buildings) if (b.over) ctx.fill(shape(b.points))
    for (const [x, z] of map.trees) {
      ctx.beginPath()
      ctx.ellipse(x! + 0.5, z! + 0.2, 2.6, 1.3, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  for (let i = 0; i < dark.length; i++) {
    if (!dark[i]) continue
    for (let k = 0; k < 3; k++) img.data[i * 4 + k] = img.data[i * 4 + k]! * 0.8
  }
  return toCanvas()
}
