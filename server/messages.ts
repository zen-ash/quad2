import { COLORS, MAX_CHAT_LENGTH, MAX_NAME_LENGTH, type ClientMessage } from '../shared/protocol'

const SIGNAL_KINDS = ['description', 'candidate', 'bye']

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

// never trust the client, null for anything malformed
export function parseMessage(raw: string): ClientMessage | null {
  let msg: Record<string, unknown>
  try {
    msg = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof msg !== 'object' || msg === null) return null

  switch (msg.type) {
    case 'join': {
      if (typeof msg.name !== 'string') return null
      const name = msg.name.trim().slice(0, MAX_NAME_LENGTH)
      if (!name) return null
      // unknown color just gets the first one instead of failing
      const color = COLORS.includes(msg.color as string) ? (msg.color as string) : COLORS[0]!
      const join: ClientMessage = { type: 'join', name, color }
      if (isNum(msg.x) && isNum(msg.z)) {
        join.x = msg.x
        join.z = msg.z
      }
      return join
    }
    case 'move':
      return isNum(msg.x) && isNum(msg.z) ? { type: 'move', x: msg.x, z: msg.z } : null
    case 'chat': {
      if (typeof msg.text !== 'string') return null
      const text = msg.text.trim().slice(0, MAX_CHAT_LENGTH)
      return text ? { type: 'chat', text } : null
    }
    case 'signal': {
      const data = msg.data as { kind?: unknown } | null
      if (typeof msg.to !== 'string' || typeof data !== 'object' || data === null) return null
      if (!SIGNAL_KINDS.includes(data.kind as string)) return null
      return { type: 'signal', to: msg.to, data: data as never }
    }
    case 'ping':
      return { type: 'ping' }
    default:
      return null
  }
}
