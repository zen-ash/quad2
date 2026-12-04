# Quad 2D

A top-down 2D map of the middle of Georgia State's downtown campus (Langdale Hall, Library
North and South, Student Center East and West, the Student Recreation Center and the
buildings round them) that people can walk around together. Everyone who opens the link
shows up on the same map, and you can talk to whoever is near you with your mic.

## What it does

- Multiplayer over a websocket: everyone sees everyone move, 20 updates a second, smoothed
  out between updates so nobody jumps.
- Proximity voice chat: WebRTC calls straight between browsers, made when someone comes
  within about 20 m and hung up when they walk away. Voices get quieter with distance,
  come from the side the person is on, and sound muffled through a building. The server
  only passes the call setup along, and only between people who are close.
- The mic stays off until you turn it on (M), and you can mute it (M again).
- Text chat (Enter) with a bubble over your head.
- You can't walk through buildings. Click somewhere to walk there, or use WASD / the
  arrow keys, Shift to run. Scroll to zoom.
- Comes back by itself after a wifi blip or a server restart, at the same spot.

## Running it

Needs Node 22+ and pnpm.

```bash
pnpm install
pnpm dev
```

Then open http://localhost:5173 in two browser windows. The game server runs on :2567
and vite passes `/ws` and `/ice` through to it.

```bash
pnpm test
pnpm typecheck
pnpm build && pnpm start
```

`pnpm start` serves the built page and the websocket from one port (`PORT`, 2567 by
default). The mic needs https, or localhost.

For voice between people on school or work wifi, set `CF_TURN_KEY_ID` and
`CF_TURN_API_TOKEN` (Cloudflare's TURN service). Without them it only uses STUN, which
works on most home networks.

## How it's put together

- `server/`: plain Node + `ws`. `room.ts` keeps track of everyone and doesn't know about
  sockets, so it's tested on its own. `messages.ts` checks everything the browser sends.
- `shared/protocol.ts`: the messages both sides send, and the numbers they share.
- `src/`: no framework, just a canvas. `draw.ts` draws the map and people, `collision.ts`
  keeps you out of buildings, `net.ts` is the websocket, `voice/` is the WebRTC calls and
  the volume and direction of each voice.
- `src/map.json`: building outlines, streets, paths and trees, cut out of OpenStreetMap
  data with `scripts/crop-map.mjs`. Meters, x east and z south, north is up on screen.

## Credits

Map data (c) [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors,
available under the Open Database License.
