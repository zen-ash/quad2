import { polygon, type Polygon } from './collision'
import data from './map.json'

export type Line = { width: number; points: number[][]; name?: string; steps?: boolean }
export type Building = {
  points: number[][]
  height: number
  // x, z and which way it faces
  door?: number[]
  name?: string
  gsu?: boolean
  deck?: boolean
  over?: boolean
}

export const map = data as {
  bounds: { west: number; east: number; north: number; south: number }
  buildings: Building[]
  roads: Line[]
  paths: Line[]
  crossings: Line[]
  parks: number[][][]
  lawns: number[][][]
  plazas: number[][][]
  lots: number[][][]
  pavers: number[][][]
  beds: number[][][]
  trees: number[][]
}

// what you bump into. bridges and overhangs you walk under don't count
export const solid: Polygon[] = map.buildings.filter((b) => !b.over).map((b) => polygon(b.points))
