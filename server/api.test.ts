import type { AddressInfo } from 'node:net'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb } from './db'
import { startServer } from './server'

let base = ''
let close: () => Promise<void>

beforeAll(async () => {
  // a pretend built site, so the page checks have something to serve
  const web = mkdtempSync(join(tmpdir(), 'quad2-'))
  for (const page of ['index', 'login', 'board']) writeFileSync(join(web, `${page}.html`), page)
  const server = await startServer(0, { db: openDb(':memory:'), webDir: web })
  base = `http://localhost:${(server.http.address() as AddressInfo).port}`
  close = server.close
})
afterAll(() => close())

// a browser of its own, keeps its cookie between requests
function browser() {
  let cookie = ''
  return async (path: string, method = 'GET', body?: unknown) => {
    const res = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: { cookie, ...(body !== undefined && { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]!
    const text = await res.text()
    const json = res.headers.get('content-type')?.includes('json') && text
    return { status: res.status, body: json ? JSON.parse(text) : text, res }
  }
}

const post = { title: 'Study spot', body: 'Third floor is quiet.', place: 'Library North' }

describe('accounts', () => {
  it('signs up, shows who you are, and logs out', async () => {
    const as = browser()
    expect((await as('/api/me')).body).toBeNull()
    const made = await as('/api/register', 'POST', {
      name: 'Alex',
      email: 'Alex@Example.com',
      password: 'longenough',
    })
    expect(made.status).toBe(201)
    // a session cookie: no expiry, so it goes when the browser closes
    expect(made.res.headers.get('set-cookie')).not.toMatch(/expires|max-age/i)
    expect((await as('/api/me')).body).toMatchObject({ name: 'Alex', email: 'alex@example.com' })

    expect((await as('/api/logout', 'POST')).status).toBe(204)
    expect((await as('/api/me')).body).toBeNull()
  })

  it('logs in with the right password only', async () => {
    const as = browser()
    await as('/api/register', 'POST', { name: 'Jo', email: 'jo@x.com', password: 'password1' })
    const fresh = browser()
    expect(
      (await fresh('/api/login', 'POST', { email: 'jo@x.com', password: 'nope' })).status,
    ).toBe(401)
    expect(
      (await fresh('/api/login', 'POST', { email: 'JO@x.com', password: 'password1' })).status,
    ).toBe(200)
    expect((await fresh('/api/me')).body.name).toBe('Jo')
  })

  it('turns away a short password and a taken email', async () => {
    const as = browser()
    expect(
      (await as('/api/register', 'POST', { name: 'A', email: 'a@x.com', password: 'short' }))
        .status,
    ).toBe(400)
    await as('/api/register', 'POST', { name: 'A', email: 'taken@x.com', password: 'longenough' })
    expect(
      (
        await as('/api/register', 'POST', {
          name: 'B',
          email: 'taken@x.com',
          password: 'other12345',
        })
      ).status,
    ).toBe(409)
  })
})

describe('posts', () => {
  it('creates, reads, updates and deletes a post', async () => {
    const as = browser()
    await as('/api/register', 'POST', { name: 'Sam', email: 'sam@x.com', password: 'longenough' })

    const made = await as('/api/posts', 'POST', post)
    expect(made.status).toBe(201)
    expect(made.body).toMatchObject({ ...post, author: 'Sam' })
    const id = made.body.id

    expect((await as('/api/posts')).body.some((p: { id: number }) => p.id === id)).toBe(true)

    const edited = await as(`/api/posts/${id}`, 'PUT', { ...post, title: 'Better spot' })
    expect(edited.body.title).toBe('Better spot')

    expect((await as(`/api/posts/${id}`, 'DELETE')).status).toBe(204)
    expect((await as(`/api/posts/${id}`)).status).toBe(404)
  })

  it("doesn't let anyone logged out read, add, change or delete posts", async () => {
    const owner = browser()
    await owner('/api/register', 'POST', { name: 'O', email: 'o@x.com', password: 'longenough' })
    const id = (await owner('/api/posts', 'POST', post)).body.id

    const stranger = browser()
    expect((await stranger('/api/posts')).status).toBe(401)
    expect((await stranger('/api/posts', 'POST', post)).status).toBe(401)
    expect((await stranger(`/api/posts/${id}`, 'PUT', post)).status).toBe(401)
    expect((await stranger(`/api/posts/${id}`, 'DELETE')).status).toBe(401)
    expect((await owner(`/api/posts/${id}`)).body.title).toBe(post.title)
  })

  it("doesn't let you change or delete someone else's post", async () => {
    const owner = browser()
    await owner('/api/register', 'POST', { name: 'P', email: 'p@x.com', password: 'longenough' })
    const id = (await owner('/api/posts', 'POST', post)).body.id

    const other = browser()
    await other('/api/register', 'POST', { name: 'Q', email: 'q@x.com', password: 'longenough' })
    expect((await other(`/api/posts/${id}`, 'PUT', { ...post, title: 'mine now' })).status).toBe(
      403,
    )
    expect((await other(`/api/posts/${id}`, 'DELETE')).status).toBe(403)
    expect((await owner(`/api/posts/${id}`)).body.title).toBe(post.title)
  })

  it('checks what goes in a post', async () => {
    const as = browser()
    await as('/api/register', 'POST', { name: 'R', email: 'r@x.com', password: 'longenough' })
    expect((await as('/api/posts', 'POST', { ...post, title: '' })).status).toBe(400)
    expect((await as('/api/posts', 'POST', { ...post, place: 'Narnia' })).status).toBe(400)
    // a plain form post from another site isn't json, so it doesn't count
    const res = await fetch(base + '/api/posts', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'title=x&body=y',
    })
    expect(res.status).toBe(401)
  })
})

describe('pages', () => {
  it('sends logged out people to log in before the board', async () => {
    const as = browser()
    const page = await as('/board.html')
    expect(page.status).toBe(302)
    expect(page.res.headers.get('location')).toBe('/login.html?next=%2Fboard.html')
    expect((await as('/login.html')).body).toBe('login')

    await as('/api/register', 'POST', { name: 'S', email: 's@x.com', password: 'longenough' })
    expect((await as('/board.html')).body).toBe('board')
  })
})
