import { describe, expect, it } from 'vitest'
import type { ServerMessage } from '../shared/protocol'
import { CALL_DISTANCE, Room, SPAWN } from './room'

function inbox() {
  const got: ServerMessage[] = []
  return { got, send: (msg: ServerMessage) => got.push(msg) }
}

describe('Room', () => {
  it('welcomes a new player with everyone already there', () => {
    const room = new Room()
    const a = inbox()
    const b = inbox()
    room.join('a', 'Alex', '#2563eb', a.send)
    room.join('b', 'Sam', '#dc2626', b.send)

    const welcome = b.got[0]
    expect(welcome?.type).toBe('welcome')
    if (welcome?.type !== 'welcome') return
    expect(welcome.players.map((p) => p.name)).toEqual(['Alex'])
    expect(a.got.at(-1)).toMatchObject({ type: 'player-joined', player: { name: 'Sam' } })
  })

  it('starts people near the spawn, or where they were after a reconnect', () => {
    const room = new Room()
    const first = room.join('a', 'Alex', '#2563eb', () => {})
    expect(Math.hypot(first.x - SPAWN.x, first.z - SPAWN.z)).toBeLessThan(4)
    const back = room.join('b', 'Sam', '#dc2626', () => {}, { x: 0, z: 200 })
    expect(back).toMatchObject({ x: 0, z: 200 })
    // somewhere off the map is ignored
    const off = room.join('c', 'Jo', '#16a34a', () => {}, { x: 5000, z: 0 })
    expect(Math.hypot(off.x - SPAWN.x, off.z - SPAWN.z)).toBeLessThan(4)
  })

  it('syncs movement between two players', () => {
    const room = new Room()
    const a = inbox()
    const b = inbox()
    room.join('a', 'Alex', '#2563eb', a.send)
    room.join('b', 'Sam', '#dc2626', b.send)
    room.move('a', -50, 120)
    room.tick()

    expect(b.got.at(-1)).toEqual({ type: 'state', players: [['a', -50, 120]] })
    // nobody gets their own position back
    expect(a.got.some((m) => m.type === 'state')).toBe(false)
  })

  it('ignores moves off the map', () => {
    const room = new Room()
    room.join('a', 'Alex', '#2563eb', () => {})
    expect(room.move('a', 9999, 0)).toBe(false)
  })

  it('only passes call setup between people close enough to hear each other', () => {
    const room = new Room()
    const b = inbox()
    room.join('a', 'Alex', '#2563eb', () => {}, { x: -70, z: 125 })
    room.join('b', 'Sam', '#dc2626', b.send, { x: -70, z: 130 })
    const offer = { kind: 'description' as const, description: { type: 'offer', sdp: '' } }
    expect(room.relaySignal('a', 'b', offer)).toBe(true)

    room.move('b', -70, 125 + CALL_DISTANCE + 5)
    expect(room.relaySignal('a', 'b', offer)).toBe(false)
    // hanging up always gets through
    expect(room.relaySignal('a', 'b', { kind: 'bye' })).toBe(true)
  })

  it('drops chat from someone spamming', () => {
    const room = new Room()
    room.join('a', 'Alex', '#2563eb', () => {})
    const sent = Array.from({ length: 8 }, (_, i) => room.chat('a', `hi ${i}`, 1000 + i))
    expect(sent.filter(Boolean)).toHaveLength(5)
    expect(room.chat('a', 'later', 7000)).toBe(true)
  })

  it('tells everyone when someone leaves', () => {
    const room = new Room()
    const a = inbox()
    room.join('a', 'Alex', '#2563eb', a.send)
    room.join('b', 'Sam', '#dc2626', () => {})
    room.leave('b')
    expect(a.got.at(-1)).toEqual({ type: 'player-left', id: 'b' })
    expect(room.size).toBe(1)
  })
})
