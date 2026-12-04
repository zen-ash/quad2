import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    port: 5173,
    host: true, // so a phone or a second laptop on the same wifi can join
    // in production the game server serves everything, so do the same in dev
    proxy: {
      '/ws': { target: 'ws://localhost:2567', ws: true },
      '/ice': 'http://localhost:2567',
    },
  },
})
