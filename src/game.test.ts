import { describe, expect, it } from 'vitest'
import { voiceVolume } from '../shared/protocol'
import { lineBlocked, pointInPolygon, polygon, walk } from './collision'
import { CONNECT_RADIUS, HANGUP_RADIUS, planCalls } from './voice/peers'
import { solid } from './world'

// somewhere on the map, the edges stop you too
const box = polygon([
  [0, 100],
  [10, 100],
  [10, 110],
  [0, 110],
])

describe('walking', () => {
  it("doesn't walk through a building", () => {
    let to = { x: -5, z: 105 }
    for (let i = 0; i < 10; i++) to = walk(to, { x: 1, z: 0 }, 4, 0.3, 0.9, [box])
    expect(to.x).toBeCloseTo(-0.9)
  })

  it('walks just as far on a slow computer', () => {
    const fast = walk({ x: -100, z: 100 }, { x: 0, z: 1 }, 4, 1 / 60, 0.9, [])
    let slow = { x: -100, z: 100 }
    for (let i = 0; i < 6; i++) slow = walk(slow, { x: 0, z: 1 }, 4, 1 / 10, 0.9, [])
    expect(slow.z - 100).toBeCloseTo((fast.z - 100) * 36, 5)
  })

  it('nobody starts inside a building', () => {
    expect(solid.some((b) => pointInPolygon({ x: -70, z: 125 }, b.points))).toBe(false)
  })
})

describe('voice', () => {
  it('gets quieter further away', () => {
    expect(voiceVolume(1)).toBe(1)
    expect(voiceVolume(10)).toBeGreaterThan(voiceVolume(15))
    expect(voiceVolume(25)).toBe(0)
  })

  it('knows when a building is in the way', () => {
    expect(lineBlocked({ x: -5, z: 105 }, { x: 15, z: 105 }, [box])).toBe(true)
    expect(lineBlocked({ x: -5, z: 95 }, { x: 15, z: 95 }, [box])).toBe(false)
  })

  it('calls people who come close and hangs up on people who walk off', () => {
    const plan = planCalls(
      [
        { id: 'near', dist: 5 },
        { id: 'far', dist: CONNECT_RADIUS + 1 },
        { id: 'leaving', dist: HANGUP_RADIUS + 1 },
      ],
      new Set(['leaving', 'gone']),
    )
    expect(plan.call).toEqual(['near'])
    expect(plan.hangUp.sort()).toEqual(['gone', 'leaving'])
  })

  it('keeps to a few calls at once', () => {
    const others = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, dist: i }))
    expect(planCalls(others, new Set()).call).toHaveLength(8)
  })
})
