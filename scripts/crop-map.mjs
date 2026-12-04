// cuts the middle of campus (langdale, the library, the student centers, the rec center)
// out of a bigger map file and writes src/map.json. the source is my campus file from
// openstreetmap, in meters: x east, z south
//   node scripts/crop-map.mjs path/to/campus.json
import { readFileSync, writeFileSync } from 'node:fs'

const src = process.argv[2]
if (!src) {
  console.error('usage: node scripts/crop-map.mjs <campus.json>')
  process.exit(1)
}
const campus = JSON.parse(readFileSync(src, 'utf8'))

// the walkable area. a bit more gets drawn round it so the edge isn't a cliff
const bounds = { west: -240, east: 170, north: 25, south: 310 }
const PAD = 60
const near = ([x, z]) =>
  x > bounds.west - PAD && x < bounds.east + PAD && z > bounds.north - PAD && z < bounds.south + PAD
const keep = (pts) => pts.some(near)
const round = (pts) => pts.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10])

const buildings = []
for (const b of campus.buildings) {
  if (!keep(b.points)) continue
  const out = { points: round(b.points), height: Math.round(b.height ?? 10) }
  const name = b.name ?? b.landmark?.with
  if (name) out.name = name
  if (b.gsu) out.gsu = true
  if (b.deck) out.deck = true
  // a bridge or overhang you walk under
  if (b.minHeight) out.over = true
  // where its door is, drawn on its wall
  if (b.door) out.door = b.door.map((v) => Math.round(v * 100) / 100)
  buildings.push(out)
}

const lines = (list) =>
  list
    .filter((l) => keep(l.points) && !l.inside)
    .map((l) => ({
      width: l.width,
      points: round(l.points),
      ...(l.name && { name: l.name }),
      ...(l.steps && { steps: true }),
    }))

const areas = (list) => list.filter(keep).map(round)

const map = {
  bounds,
  buildings,
  roads: lines(campus.roads),
  paths: lines(campus.paths),
  crossings: lines(campus.crossings),
  parks: areas(campus.parks),
  lawns: areas(campus.lawns),
  plazas: areas(campus.plazas),
  lots: areas(campus.lots),
  pavers: areas(campus.quad.pavers),
  beds: areas([...campus.quad.beds, ...campus.quad.planters]),
  trees: round(campus.trees.filter(near)),
}

writeFileSync(new URL('../src/map.json', import.meta.url), JSON.stringify(map))
console.log(
  `${buildings.length} buildings, ${map.roads.length} roads, ${map.paths.length} paths, ${map.trees.length} trees`,
)
