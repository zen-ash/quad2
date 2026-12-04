import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'

const hash = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>

export type User = { id: number; name: string; email: string }
export type Post = {
  id: number
  userId: number
  author: string
  title: string
  body: string
  place: string
  createdAt: string
  updatedAt: string
}

// a login lasts until the browser closes (the cookie has no expiry), but the server
// forgets it after this anyway
const SESSION_DAYS = 7

const POST_COLUMNS = `p.id, p.user_id as userId, u.name as author, p.title, p.body, p.place,
  p.created_at as createdAt, p.updated_at as updatedAt`

// only a hash of the session token is kept, so a copy of the database can't log anyone in
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex')

export function openDb(file: string) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`
    pragma foreign_keys = on;
    create table if not exists users (
      id integer primary key,
      name text not null,
      email text not null unique collate nocase,
      password text not null,
      created_at text not null default current_timestamp
    );
    create table if not exists sessions (
      token text primary key,
      user_id integer not null references users(id) on delete cascade,
      created_at text not null default current_timestamp
    );
    create table if not exists posts (
      id integer primary key,
      user_id integer not null references users(id) on delete cascade,
      title text not null,
      body text not null,
      place text not null default '',
      created_at text not null default current_timestamp,
      updated_at text not null default current_timestamp
    );
  `)

  const q = {
    addUser: db.prepare('insert into users (name, email, password) values (?, ?, ?)'),
    userByEmail: db.prepare('select id, name, email, password from users where email = ?'),
    addSession: db.prepare('insert into sessions (token, user_id) values (?, ?)'),
    userBySession: db.prepare(`
      select u.id, u.name, u.email from sessions s join users u on u.id = s.user_id
      where s.token = ? and s.created_at > datetime('now', '-${SESSION_DAYS} days')`),
    dropSession: db.prepare('delete from sessions where token = ?'),
    dropOld: db.prepare(
      `delete from sessions where created_at <= datetime('now', '-${SESSION_DAYS} days')`,
    ),
    posts: db.prepare(
      `select ${POST_COLUMNS} from posts p join users u on u.id = p.user_id order by p.id desc`,
    ),
    postsBy: db.prepare(
      `select ${POST_COLUMNS} from posts p join users u on u.id = p.user_id
       where p.user_id = ? order by p.id desc`,
    ),
    post: db.prepare(
      `select ${POST_COLUMNS} from posts p join users u on u.id = p.user_id where p.id = ?`,
    ),
    addPost: db.prepare('insert into posts (user_id, title, body, place) values (?, ?, ?, ?)'),
    // the user id is in the where, so nobody can change or delete someone else's post
    editPost: db.prepare(`update posts set title = ?, body = ?, place = ?,
      updated_at = current_timestamp where id = ? and user_id = ?`),
    dropPost: db.prepare('delete from posts where id = ? and user_id = ?'),
  }

  return {
    close: () => db.close(),

    // null if the email is taken
    async register(name: string, email: string, password: string): Promise<User | null> {
      if (q.userByEmail.get(email)) return null
      const salt = randomBytes(16)
      const key = await hash(password, salt, 32)
      const stored = `${salt.toString('hex')}:${key.toString('hex')}`
      try {
        const { lastInsertRowid } = q.addUser.run(name, email, stored)
        return { id: Number(lastInsertRowid), name, email }
      } catch {
        // the same email signed up twice at once, the unique index caught the second
        return null
      }
    },

    async login(email: string, password: string): Promise<User | null> {
      const row = q.userByEmail.get(email) as (User & { password: string }) | undefined
      if (!row) return null
      const [salt, key] = row.password.split(':')
      const tried = await hash(password, Buffer.from(salt!, 'hex'), 32)
      if (!timingSafeEqual(tried, Buffer.from(key!, 'hex'))) return null
      return { id: row.id, name: row.name, email: row.email }
    },

    startSession(userId: number) {
      q.dropOld.run()
      const token = randomBytes(32).toString('hex')
      q.addSession.run(tokenHash(token), userId)
      return token
    },
    userFor(token: string | undefined) {
      if (!token) return null
      return (q.userBySession.get(tokenHash(token)) as User | undefined) ?? null
    },
    endSession(token: string) {
      q.dropSession.run(tokenHash(token))
    },

    posts: () => q.posts.all() as Post[],
    postsBy: (userId: number) => q.postsBy.all(userId) as Post[],
    post: (id: number) => (q.post.get(id) as Post | undefined) ?? null,
    addPost(userId: number, title: string, body: string, place: string) {
      const { lastInsertRowid } = q.addPost.run(userId, title, body, place)
      return this.post(Number(lastInsertRowid))!
    },
    editPost(id: number, userId: number, title: string, body: string, place: string) {
      return q.editPost.run(title, body, place, id, userId).changes > 0
    },
    dropPost(id: number, userId: number) {
      return q.dropPost.run(id, userId).changes > 0
    },
  }
}

export type Db = ReturnType<typeof openDb>
