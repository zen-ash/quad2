# Quad 2D

My final project for CSC 4370 (Web Programming). A website about the middle of Georgia
State's downtown campus: you make an account, walk around a 2D map of the campus with
everyone else who's on it, talk to people near you with your mic, and post on a campus
board about places on the map.

## Pages

| Page             | Who can see it | What it's for                                          |
| ---------------- | -------------- | ------------------------------------------------------ |
| `/` Home         | anyone         | what the site is, sign up or log in                    |
| `/about.html`    | anyone         | about the project and how it works                     |
| `/login.html`    | anyone         | log in                                                 |
| `/register.html` | anyone         | make an account                                        |
| `/board.html`    | logged in      | read every post (Read), delete your own                |
| `/mine.html`     | logged in      | write a post (Create), your posts with edit and delete |
| `/edit.html?id=` | logged in      | change a post (Update) or delete it (Delete)           |
| `/map.html`      | logged in      | the map: walk around, voice chat, text chat, post pins |

Once you're logged in, every page shows your name in the top bar with a Log out link.
The login is a session cookie with no expiry date, so it lasts until you close the browser
or log out.

## How the login and CRUD work

- Accounts, sessions and posts are in a SQLite database (`node:sqlite`, built into Node).
  Passwords are stored as scrypt hashes with a salt, never as the password itself.
- Logging in makes a random session token. The browser keeps it in an HttpOnly cookie and
  the database keeps a hash of it.
- The server checks the session on every request, not just the page:
  - a logged out visitor who opens `/board.html`, `/mine.html`, `/edit.html` or `/map.html`
    gets sent to `/login.html` first
  - everything under `/api/posts` answers 401 without a login, reading included
  - you can only change or delete your own posts (403 for anyone else's), the update and
    delete queries have the user id in their `where`
- The game's websocket also needs a login, and puts you on the map by your account name.

## The map

- Multiplayer over a websocket: everyone sees everyone move, 20 updates a second, smoothed
  out between updates.
- Proximity voice chat: WebRTC calls straight between browsers, made when someone comes
  within about 20 m and hung up when they walk away. Voices get quieter with distance,
  come from the side the person is on, and sound muffled through a building. The mic stays
  off until you turn it on (M), and M again mutes it.
- Text chat (Enter) with a bubble over your head.
- Every board post about a building shows up as a pin on it.
- Click somewhere to walk there, or use WASD / the arrow keys, Shift to run, scroll to zoom.
- It looks like an old handheld RPG: pixel art, buildings as roofs with their front walls
  showing. Walk behind a building and it hides you (you show faintly through it).

## Running it

Needs Node 22.13+ (for `node:sqlite`) and pnpm.

```bash
pnpm install
pnpm dev
```

Then open http://localhost:5173. The game server runs on :2567 and vite passes `/api`,
`/ws` and `/ice` through to it. The database is `data/quad2.db`, made on the first run.

```bash
pnpm test
pnpm typecheck
pnpm build && pnpm start
```

`pnpm start` serves the built pages, the API and the websocket from one port (`PORT`,
2567 by default). `DB_FILE` moves the database. The mic needs https, or localhost.

For voice between people on school or work wifi, set `CF_TURN_KEY_ID` and
`CF_TURN_API_TOKEN` (Cloudflare's TURN service). Without them it only uses STUN, which
works on most home networks.

## How it's put together

- `server/`: plain Node, no framework. `api.ts` is the login and the posts, `db.ts` the
  SQLite queries, `room.ts` the players on the map (no sockets in it, so it's tested on
  its own), `messages.ts` checks everything the browser sends over the websocket.
- `shared/`: the websocket messages, the list of pages that need a login, the places.
- `src/pages/`: the scripts and CSS for the site's pages. `nav.ts` is the top bar.
- `src/`: the map page. `draw.ts` draws the map on a canvas, `collision.ts` keeps you out
  of buildings, `net.ts` is the websocket, `voice/` the WebRTC calls.
- `src/pixel/`: the pixel art, all drawn in code (no image files). The ground is painted
  pixel by pixel once at load (`ground.ts`), each building becomes a sprite with its roof
  and the walls that face you in its real color (`buildings.ts`), and the people and trees
  are tiny drawings (`sprites.ts`). It's 3 pixels a meter, scaled up in whole steps.
- `src/map.json`: building outlines, streets, paths and trees, cut out of OpenStreetMap
  data with `scripts/crop-map.mjs`. Meters, x east and z south, north is up on screen.

## Credits

Map data (c) [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors,
available under the Open Database License.
