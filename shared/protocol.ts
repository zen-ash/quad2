// everything the browser and the server say to each other, over one websocket

export const SERVER_PORT = 2567
// how often the server sends out positions (per second)
export const TICK_RATE = 20

export const MAX_NAME_LENGTH = 24
export const MAX_CHAT_LENGTH = 200
export const MAX_PLAYERS = 50

// voice falloff: full volume inside MIN, silent past MAX (meters)
export const VOICE_MIN_DISTANCE = 3
export const VOICE_MAX_DISTANCE = 20

// what you can be. the server keeps anyone else to the first one
export const COLORS = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#9333ea', '#db2777', '#0891b2']

// the walkable part of the map, meters (x east, z south). same as scripts/crop-map.mjs
export const BOUNDS = { west: -240, east: 170, north: 25, south: 310 }

export const onMap = (x: number, z: number) =>
  x >= BOUNDS.west && x <= BOUNDS.east && z >= BOUNDS.north && z <= BOUNDS.south

export type Player = { id: string; name: string; color: string; x: number; z: number }

// WebRTC offer/answer/ice candidate. the server just passes these along
export type SignalData =
  | { kind: 'description'; description: { type: string; sdp?: string } }
  | { kind: 'candidate'; candidate: unknown }
  | { kind: 'bye' }

export type ClientMessage =
  // x and z only when reconnecting, so you come back where you were. your name comes from
  // your account
  | { type: 'join'; color: string; x?: number; z?: number }
  | { type: 'move'; x: number; z: number }
  | { type: 'signal'; to: string; data: SignalData }
  | { type: 'chat'; text: string }
  // keeps the connection busy so free hosting doesn't think we're idle
  | { type: 'ping' }

// [id, x, z] rounded to cm, 20 times a second, so it's kept small
export type PlayerUpdate = [id: string, x: number, z: number]

export type ServerMessage =
  | { type: 'welcome'; you: Player; players: Player[] }
  | { type: 'full' }
  // not logged in (or logged out in another tab)
  | { type: 'login' }
  | { type: 'player-joined'; player: Player }
  | { type: 'player-left'; id: string }
  | { type: 'state'; players: PlayerUpdate[] }
  | { type: 'signal'; from: string; data: SignalData }
  | { type: 'chat'; from: string; name: string; text: string }

// 0 to 1 for someone talking `dist` meters away
export function voiceVolume(dist: number) {
  if (dist <= VOICE_MIN_DISTANCE) return 1
  if (dist >= VOICE_MAX_DISTANCE) return 0
  return 1 - (dist - VOICE_MIN_DISTANCE) / (VOICE_MAX_DISTANCE - VOICE_MIN_DISTANCE)
}
