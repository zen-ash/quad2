import {
  MAX_PLAYERS,
  onMap,
  VOICE_MAX_DISTANCE,
  type Player,
  type PlayerUpdate,
  type ServerMessage,
  type SignalData,
} from '../shared/protocol'

type Send = (msg: ServerMessage) => void

type Member = {
  info: Player
  send: Send
  moved: boolean
  // when their recent chat messages were sent, for the rate limit
  chatTimes: number[]
}

// on the quad in front of library north
export const SPAWN = { x: -70, z: 125 }
const SPAWN_RADIUS = 3

// at most this many chat messages per window, the rest are dropped
const CHAT_LIMIT = 5
const CHAT_WINDOW = 5000

// a call is only set up between people about near enough to hear each other. setting one
// up tells each browser the other's ip address, and that's not for everyone who's on
export const CALL_DISTANCE = VOICE_MAX_DISTANCE * 3

const cm = (n: number) => Math.round(n * 100) / 100
const update = ({ id, x, z }: Player): PlayerUpdate => [id, cm(x), cm(z)]

function spawnPoint() {
  const angle = Math.random() * Math.PI * 2
  return {
    x: SPAWN.x + Math.cos(angle) * SPAWN_RADIUS,
    z: SPAWN.z + Math.sin(angle) * SPAWN_RADIUS,
  }
}

/**
 * Everyone on the map. Doesn't know about sockets, it just gets a send function per
 * player, which makes it easy to test.
 */
export class Room {
  private members = new Map<string, Member>()

  get size() {
    return this.members.size
  }

  get full() {
    return this.members.size >= MAX_PLAYERS
  }

  join(id: string, name: string, color: string, send: Send, at?: { x: number; z: number }) {
    // back from a reconnect you keep your spot, if it's somewhere you can be
    const { x, z } = at && onMap(at.x, at.z) ? at : spawnPoint()
    const info: Player = { id, name, color, x, z }

    send({ type: 'welcome', you: info, players: this.all().map((m) => m.info) })
    for (const m of this.all()) m.send({ type: 'player-joined', player: info })
    this.members.set(id, { info, send, moved: false, chatTimes: [] })
    return info
  }

  leave(id: string) {
    if (!this.members.delete(id)) return
    this.broadcast({ type: 'player-left', id })
  }

  // false if it got ignored. the page keeps you on the map, so anything off it is a
  // changed client. everyone keeps seeing you where you last were
  move(id: string, x: number, z: number) {
    const member = this.members.get(id)
    if (!member || !onMap(x, z)) return false
    member.info.x = x
    member.info.z = z
    member.moved = true
    return true
  }

  relaySignal(from: string, to: string, data: SignalData) {
    const caller = this.members.get(from)
    const called = this.members.get(to)
    if (!caller || !called) return false
    // (a goodbye always gets through, it's how a call to someone who walked off ends)
    const dist = Math.hypot(caller.info.x - called.info.x, caller.info.z - called.info.z)
    if (data.kind !== 'bye' && dist > CALL_DISTANCE) return false
    called.send({ type: 'signal', from, data })
    return true
  }

  // false if it got dropped for spam
  chat(id: string, text: string, now = Date.now()) {
    const member = this.members.get(id)
    if (!member) return false
    member.chatTimes = member.chatTimes.filter((t) => now - t < CHAT_WINDOW)
    if (member.chatTimes.length >= CHAT_LIMIT) return false
    member.chatTimes.push(now)
    this.broadcast({ type: 'chat', from: id, name: member.info.name, text })
    return true
  }

  // every tick: everyone who moved, to everyone else. the map is small enough that
  // everyone sees everyone
  tick() {
    const moved: PlayerUpdate[] = []
    for (const m of this.members.values()) {
      if (!m.moved) continue
      m.moved = false
      moved.push(update(m.info))
    }
    if (moved.length === 0) return
    for (const viewer of this.members.values()) {
      const players = moved.filter(([id]) => id !== viewer.info.id)
      if (players.length > 0) viewer.send({ type: 'state', players })
    }
  }

  private all() {
    return [...this.members.values()]
  }

  private broadcast(msg: ServerMessage) {
    for (const m of this.members.values()) m.send(msg)
  }
}
