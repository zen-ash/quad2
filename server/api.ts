import type { IncomingMessage, ServerResponse } from 'node:http'
import { MAX_NAME_LENGTH } from '../shared/protocol'
import { MAX_BODY, MAX_TITLE, PLACES } from '../shared/places'
import type { Db, User } from './db'

const COOKIE = 'sid'
const MAX_REQUEST = 16 * 1024

export function cookieOf(req: IncomingMessage) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=')
    if (key === COOKIE) return value.join('=')
  }
  return undefined
}

export const userOf = (db: Db, req: IncomingMessage) => db.userFor(cookieOf(req))

// no max-age or expires: the browser drops it when it closes, which logs you out
function setSession(req: IncomingMessage, res: ServerResponse, token: string) {
  const https = req.headers['x-forwarded-proto'] === 'https'
  const flags = `Path=/; HttpOnly; SameSite=Lax${https ? '; Secure' : ''}`
  res.setHeader('set-cookie', `${COOKIE}=${token}; ${flags}`)
}

function answer(res: ServerResponse, status: number, body?: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(body === undefined ? '' : JSON.stringify(body))
}

// the body as json, or null for anything that isn't a json object. a form on another site
// can't send json, so this also keeps other sites from posting as you
function bodyOf(req: IncomingMessage) {
  return new Promise<Record<string, unknown> | null>((resolve) => {
    if (!req.headers['content-type']?.startsWith('application/json')) return resolve(null)
    let raw = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => {
      raw += chunk
      if (raw.length > MAX_REQUEST) {
        resolve(null)
        req.destroy()
      }
    })
    req.on('end', () => {
      try {
        const body: unknown = JSON.parse(raw)
        resolve(
          typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null,
        )
      } catch {
        resolve(null)
      }
    })
    req.on('error', () => resolve(null))
  })
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

// a post from the form, or what's wrong with it
function postFrom(body: Record<string, unknown>) {
  const title = text(body.title)
  const post = { title, body: text(body.body), place: text(body.place) }
  if (!title) return 'Give it a title.'
  if (title.length > MAX_TITLE) return `Keep the title under ${MAX_TITLE} characters.`
  if (!post.body) return 'Write something in it.'
  if (post.body.length > MAX_BODY) return `Keep it under ${MAX_BODY} characters.`
  if (post.place && !PLACES.includes(post.place)) return "That place isn't on the map."
  return post
}

/** everything under /api. true if it was one of these */
export async function handleApi(db: Db, req: IncomingMessage, res: ServerResponse) {
  const path = (req.url ?? '').split('?')[0]!
  if (!path.startsWith('/api/')) return false
  await route(db, path, req, res)
  return true
}

async function route(db: Db, path: string, req: IncomingMessage, res: ServerResponse) {
  const method = req.method ?? 'GET'
  const user = userOf(db, req)

  // null when nobody's logged in (not a 401: every page asks this, logged in or not)
  if (path === '/api/me') return answer(res, 200, user)
  if (path === '/api/places') return answer(res, 200, PLACES)

  if (path === '/api/register' && method === 'POST') {
    const body = await bodyOf(req)
    if (!body) return answer(res, 400, { error: 'Bad request.' })
    const name = text(body.name)
    const email = text(body.email).toLowerCase()
    const password = typeof body.password === 'string' ? body.password : ''
    const problem = !name
      ? 'Enter your name.'
      : name.length > MAX_NAME_LENGTH
        ? `Keep your name under ${MAX_NAME_LENGTH} characters.`
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200
          ? 'Enter a real email address.'
          : password.length < 8 || password.length > 200
            ? 'Your password needs at least 8 characters.'
            : null
    if (problem) return answer(res, 400, { error: problem })
    const made = await db.register(name, email, password)
    if (!made) return answer(res, 409, { error: 'That email already has an account.' })
    setSession(req, res, db.startSession(made.id))
    return answer(res, 201, made)
  }

  if (path === '/api/login' && method === 'POST') {
    const body = await bodyOf(req)
    if (!body) return answer(res, 400, { error: 'Bad request.' })
    const found = await db.login(text(body.email).toLowerCase(), String(body.password ?? ''))
    if (!found) return answer(res, 401, { error: 'Wrong email or password.' })
    setSession(req, res, db.startSession(found.id))
    return answer(res, 200, found)
  }

  if (path === '/api/logout' && method === 'POST') {
    const token = cookieOf(req)
    if (token) db.endSession(token)
    res.setHeader('set-cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`)
    return answer(res, 204)
  }

  // everything about posts, reading too, is for logged in people only
  if (path === '/api/posts' || path.startsWith('/api/posts/')) {
    if (!user) return answer(res, 401, { error: 'Log in first.' })
    await posts(db, user, path, method, req, res)
    return true
  }

  answer(res, 404, { error: 'Not found.' })
  return true
}

async function posts(
  db: Db,
  user: User,
  path: string,
  method: string,
  req: IncomingMessage,
  res: ServerResponse,
) {
  if (path === '/api/posts' && method === 'GET') return answer(res, 200, db.posts())
  if (path === '/api/posts/mine' && method === 'GET') return answer(res, 200, db.postsBy(user.id))

  if (path === '/api/posts' && method === 'POST') {
    const body = await bodyOf(req)
    const post = body ? postFrom(body) : 'Bad request.'
    if (typeof post === 'string') return answer(res, 400, { error: post })
    return answer(res, 201, db.addPost(user.id, post.title, post.body, post.place))
  }

  const id = Number(/^\/api\/posts\/(\d+)$/.exec(path)?.[1])
  if (!id) return answer(res, 404, { error: 'Not found.' })
  const found = db.post(id)
  if (!found) return answer(res, 404, { error: 'That post is gone.' })
  if (method === 'GET') return answer(res, 200, found)
  if (found.userId !== user.id) return answer(res, 403, { error: "That's someone else's post." })

  if (method === 'PUT') {
    const body = await bodyOf(req)
    const post = body ? postFrom(body) : 'Bad request.'
    if (typeof post === 'string') return answer(res, 400, { error: post })
    db.editPost(id, user.id, post.title, post.body, post.place)
    return answer(res, 200, db.post(id))
  }
  if (method === 'DELETE') {
    db.dropPost(id, user.id)
    return answer(res, 204)
  }
  answer(res, 405, { error: 'Not allowed.' })
}
