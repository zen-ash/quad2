import type { ClientMessage, Player, ServerMessage } from '../shared/protocol'
import { addChat } from './chat'
import { pushSnapshot } from './interpolation'
import { game, notify } from './state'
import { closeAll, closePeer, handleSignal } from './voice/voice'

// same host the page came from. in dev vite passes /ws on to the game server
const SERVER_URL = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`

// free hosting puts the server to sleep if nothing comes in for a while. standing still and
// talking doesn't send anything, so poke it now and then
const KEEPALIVE_MS = 60_000
// how long to wait before each reconnect try, keeps using the last one after that
const RETRY_DELAYS = [500, 1000, 2000, 4000, 8000]

let socket: WebSocket | null = null
let keepalive: ReturnType<typeof setInterval> | undefined
let retry: ReturnType<typeof setTimeout> | undefined
let attempts = 0
let joinAs = { color: '' }

export function connect(color: string) {
  joinAs = { color }
  attempts = 0
  game.status = 'connecting'
  game.me = null
  notify()
  open()
}

function open(at?: { x: number; z: number }) {
  clearTimeout(retry)
  socket?.close()
  closeAll()
  game.players.clear()
  game.snapshots.clear()

  const ws = new WebSocket(SERVER_URL)
  socket = ws
  ws.onopen = () => {
    send({ type: 'join', ...joinAs, ...at })
    clearInterval(keepalive)
    keepalive = setInterval(() => send({ type: 'ping' }), KEEPALIVE_MS)
  }
  ws.onmessage = (e) => handle(JSON.parse(e.data))
  ws.onclose = () => {
    // an old socket closing after a new one opened
    if (socket !== ws) return
    clearInterval(keepalive)
    closeAll()
    if (game.status === 'full') return notify()

    // never got in at all, back to the join screen
    if (!game.me) {
      game.status = 'disconnected'
      return notify()
    }

    // wifi blip or a server restart: keep the map up and quietly try again, coming back
    // in at the same spot
    game.status = 'reconnecting'
    game.players.clear()
    game.snapshots.clear()
    notify()
    const delay = RETRY_DELAYS[Math.min(attempts++, RETRY_DELAYS.length - 1)]
    retry = setTimeout(() => open({ x: game.x, z: game.z }), delay)
  }
}

export function send(msg: ClientMessage) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg))
}

function addPlayer(p: Player, now: number) {
  game.players.set(p.id, { name: p.name, color: p.color })
  game.snapshots.set(p.id, [{ t: now, x: p.x, z: p.z }])
}

function handle(msg: ServerMessage) {
  const now = performance.now()

  switch (msg.type) {
    case 'welcome':
      attempts = 0
      game.me = msg.you
      game.x = msg.you.x
      game.z = msg.you.z
      game.status = 'connected'
      for (const p of msg.players) addPlayer(p, now)
      notify()
      break
    case 'full':
      game.status = 'full'
      break
    case 'login':
      // logged out in another tab
      location.href = '/login.html?next=/map.html'
      break
    case 'player-joined':
      addPlayer(msg.player, now)
      notify()
      break
    case 'player-left':
      game.players.delete(msg.id)
      game.snapshots.delete(msg.id)
      game.said.delete(msg.id)
      closePeer(msg.id)
      notify()
      break
    case 'state':
      for (const [id, x, z] of msg.players) {
        const buffer = game.snapshots.get(id)
        if (buffer) pushSnapshot(buffer, { t: now, x, z })
      }
      break
    case 'signal':
      handleSignal(msg.from, msg.data)
      break
    case 'chat':
      addChat(msg.from, msg.name, msg.text)
      break
  }
}
