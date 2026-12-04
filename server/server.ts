import { existsSync } from 'node:fs'
import { createServer, type Server, type ServerResponse } from 'node:http'
import sirv from 'sirv'
import { WebSocket, WebSocketServer } from 'ws'
import { TICK_RATE, type ServerMessage } from '../shared/protocol'
import { getIceServers } from './ice'
import { parseMessage } from './messages'
import { Room } from './room'

type Options = {
  // the built page to serve. in dev vite serves it instead
  webDir?: string
  // how often to check for dead connections (laptop closed, wifi dropped)
  heartbeatMs?: number
}

// short ids instead of uuids, they're in every position update
let nextId = 0

function setHeaders(res: ServerResponse, pathname: string) {
  // vite puts a hash in these names, a new build never reuses one
  if (pathname.startsWith('/assets/'))
    res.setHeader('cache-control', 'public, max-age=31536000, immutable')
  else res.setHeader('cache-control', 'no-cache')
}

export function startServer(port: number, { webDir, heartbeatMs = 30_000 }: Options = {}) {
  const room = new Room()
  const serveWeb =
    webDir && existsSync(webDir) ? sirv(webDir, { etag: true, single: true, setHeaders }) : null

  const http = createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, players: room.size }))
      return
    }
    if (req.url === '/ice') {
      void getIceServers().then((servers) => {
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        res.end(JSON.stringify(servers))
      })
      return
    }
    if (serveWeb) return serveWeb(req, res)
    res.writeHead(404).end()
  })

  // the biggest real message is a call offer, about 2 kb. ws takes up to 100 mb unless told
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 64 * 1024 })
  const alive = new WeakMap<WebSocket, boolean>()

  wss.on('connection', (socket) => {
    const id = (nextId++).toString(36)
    let joined = false

    alive.set(socket, true)
    socket.on('pong', () => alive.set(socket, true))

    const send = (msg: ServerMessage) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg))
    }

    function handle(raw: string) {
      const msg = parseMessage(raw)
      if (!msg) return

      if (msg.type === 'join') {
        if (joined) return
        if (room.full) {
          send({ type: 'full' })
          socket.close()
          return
        }
        joined = true
        const at = msg.x !== undefined && msg.z !== undefined ? { x: msg.x, z: msg.z } : undefined
        room.join(id, msg.name, msg.color, send, at)
        return
      }
      if (!joined) return

      if (msg.type === 'move') room.move(id, msg.x, msg.z)
      else if (msg.type === 'signal') room.relaySignal(id, msg.to, msg.data)
      else if (msg.type === 'chat') room.chat(id, msg.text)
    }

    socket.on('message', (raw) => {
      // a message that breaks something hangs up on whoever sent it. thrown out of here it
      // would take the server down for everyone
      try {
        handle(raw.toString())
      } catch (err) {
        console.error('bad message', err)
        socket.close()
      }
    })
    // an error nobody listens for takes the whole server down
    socket.on('error', () => {})
    socket.on('close', () => room.leave(id))
  })

  const tick = setInterval(() => room.tick(), 1000 / TICK_RATE)

  // browsers answer pings on their own, even in background tabs. no answer since the last
  // ping = gone, so kick them instead of leaving a frozen player around
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!alive.get(socket)) {
        socket.terminate()
        continue
      }
      alive.set(socket, false)
      socket.ping()
    }
  }, heartbeatMs)

  return new Promise<{ http: Server; close: () => Promise<void> }>((resolve) => {
    http.listen(port, () => {
      resolve({
        http,
        close: () =>
          new Promise((done) => {
            clearInterval(tick)
            clearInterval(heartbeat)
            for (const client of wss.clients) client.terminate()
            wss.close()
            http.close(() => done())
          }),
      })
    })
  })
}
