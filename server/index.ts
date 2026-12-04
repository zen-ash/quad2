import { fileURLToPath } from 'node:url'
import { SERVER_PORT } from '../shared/protocol'
import { openDb } from './db'
import { startServer } from './server'

const port = Number(process.env.PORT) || SERVER_PORT
// the built page, next to dist-server once it's bundled
const webDir = process.env.WEB_DIR ?? fileURLToPath(new URL('../dist', import.meta.url))

// the accounts and posts. render's free disk is wiped on every deploy, so point DB_FILE at a
// real disk to keep them
const db = openDb(process.env.DB_FILE ?? 'data/quad2.db')

const server = await startServer(port, { db, webDir })
console.log(`server listening on :${port}`)

for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.once(signal, () => void server.close().then(() => process.exit(0)))
