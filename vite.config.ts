import { defineConfig, type Plugin } from 'vite'
import { needsLogin } from './shared/pages'

// in dev vite serves the pages, not the game server, so it has to do the same login check:
// it asks the game server who's logged in on this browser
const loginCheck: Plugin = {
  name: 'login-check',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (!needsLogin(req.url ?? '')) return next()
      const me = await fetch('http://localhost:2567/api/me', {
        headers: { cookie: req.headers.cookie ?? '' },
      }).catch(() => null)
      if (me?.ok && (await me.json())) return next()
      res.writeHead(302, { location: `/login.html?next=${encodeURIComponent(req.url ?? '/')}` })
      res.end()
    })
  },
}

export default defineConfig({
  plugins: [loginCheck],
  build: {
    rolldownOptions: {
      input: {
        index: 'index.html',
        about: 'about.html',
        login: 'login.html',
        register: 'register.html',
        map: 'map.html',
        board: 'board.html',
        mine: 'mine.html',
        edit: 'edit.html',
      },
    },
  },
  server: {
    port: 5173,
    host: true, // so a phone or a second laptop on the same wifi can join
    // in production the game server serves everything, so do the same in dev
    proxy: {
      '/ws': { target: 'ws://localhost:2567', ws: true },
      '/ice': 'http://localhost:2567',
      '/api/': 'http://localhost:2567',
    },
  },
})
