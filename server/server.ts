import { existsSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import sirv from 'sirv'
import { WebSocket, WebSocketServer } from 'ws'
import { needsLogin } from '../shared/pages'
import { TICK_RATE, type ServerMessage } from '../shared/protocol'
import { handleApi, userOf } from './api'
import type { Db } from './db'
import { getIceServers } from './ice'
import { parseMessage } from './messages'
import { Room } from './room'

type Options = {
  db: Db
  // the built pages to serve. in dev vite serves them instead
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

export function startServer(port: number, { db, webDir, heartbeatMs = 30_000 }: Options) {
  const room = new Room()
  const serveWeb = webDir && existsSync(webDir) ? sirv(webDir, { etag: true, setHeaders }) : null

  const http = createServer((req, res) => {
    // a request that breaks something gets a 500, not the whole server down
    serve(req, res).catch((err) => {
      console.error('request failed', err)
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
  })

  async function serve(req: IncomingMessage, res: ServerResponse) {
    if (await handleApi(db, req, res)) return
    // the pages for logged in people. anyone else goes to log in first, and comes back after
    if (needsLogin(req.url ?? '') && !userOf(db, req)) {
      const back = encodeURIComponent(req.url ?? '/')
      res.writeHead(302, { location: `/login.html?next=${back}`, 'cache-control': 'no-store' })
      res.end()
      return
    }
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
  }

  // the biggest real message is a call offer, about 2 kb. ws takes up to 100 mb unless told
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 64 * 1024 })
  const alive = new WeakMap<WebSocket, boolean>()

  wss.on('connection', (socket, req) => {
    const id = (nextId++).toString(36)
    let joined = false
    // who's logged in on this browser. you're on the map by your account's name
    const user = userOf(db, req)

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
        if (!user) {
          send({ type: 'login' })
          socket.close()
          return
        }
        if (room.full) {
          send({ type: 'full' })
          socket.close()
          return
        }
        joined = true
        const at = msg.x !== undefined && msg.z !== undefined ? { x: msg.x, z: msg.z } : undefined
        room.join(id, user.name, msg.color, send, at)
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
