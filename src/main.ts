import './pages/top.css'
import './styles.css'
import { COLORS, MAX_CHAT_LENGTH } from '../shared/protocol'
import { closestOnSegment, walk, type Point } from './collision'
import { drawMap, MAX_SCALE, MIN_SCALE, pins, view } from './draw'
import { connect, send } from './net'
import { needUser } from './pages/nav'
import { allPosts } from './pages/posts'
import { changed, game } from './state'
import { updateVoice } from './voice/update'
import { peers, setMuted, startMic, startVoice, voice } from './voice/voice'
import { map, solid } from './world'

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!

const canvas = $<HTMLCanvasElement>('#map')
const ctx = canvas.getContext('2d')!
const joinForm = $<HTMLFormElement>('#join')
const colorPicker = $<HTMLDivElement>('#colors')
const joinError = $<HTMLParagraphElement>('#join-error')
const hud = $<HTMLDivElement>('#hud')
const status = $<HTMLDivElement>('#status')
const micButton = $<HTMLButtonElement>('#mic')
const chatForm = $<HTMLFormElement>('#chat-form')
const chatInput = $<HTMLInputElement>('#chat-input')

// meters per second. a jog and a run, real walking speed felt way too slow on a map
const WALK_SPEED = 4
const RUN_SPEED = 8
const RADIUS = 0.9
// how often my position goes to the server at most (ms)
const SEND_EVERY = 50

// join screen
for (const [i, color] of COLORS.entries()) {
  const label = document.createElement('label')
  label.style.background = color
  label.title = `Color ${i + 1}`
  const input = document.createElement('input')
  input.type = 'radio'
  input.name = 'color'
  input.value = color
  input.ariaLabel = `Color ${i + 1}`
  label.append(input)
  colorPicker.append(label)
}
const savedColor = localStorage.getItem('color')
const pick = colorPicker.querySelector<HTMLInputElement>(
  `input[value="${COLORS.includes(savedColor ?? '') ? savedColor : COLORS[0]}"]`,
)!
pick.checked = true

// you're on the map by your account's name
const user = await needUser()
if (user) $('#me-name').textContent = user.name

// every post about a building is a pin on it
void allPosts().then((posts) => {
  for (const p of posts) if (p.place) pins.set(p.place, (pins.get(p.place) ?? 0) + 1)
})

joinForm.addEventListener('submit', (e) => {
  e.preventDefault()
  if (!user) return
  const color = new FormData(joinForm).get('color') as string
  localStorage.setItem('color', color)
  joinError.textContent = ''
  startVoice() // inside the click, so the browser lets audio play
  connect(color)
})

// hud
chatInput.maxLength = MAX_CHAT_LENGTH
chatForm.addEventListener('submit', (e) => {
  e.preventDefault()
  const text = chatInput.value.trim()
  if (text) send({ type: 'chat', text })
  chatInput.value = ''
  chatInput.blur()
})
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') chatInput.blur()
})

function toggleMic() {
  if (voice.mic === 'off') startMic()
  else if (voice.mic === 'on') setMuted(!voice.muted)
}
micButton.addEventListener('click', toggleMic)

function renderHud() {
  const playing = game.status === 'connected' || game.status === 'reconnecting'
  joinForm.hidden = playing
  hud.hidden = !playing
  if (game.status === 'disconnected') joinError.textContent = "Couldn't reach the server."
  if (game.status === 'full') joinError.textContent = 'The campus is full right now.'

  micButton.disabled = voice.mic === 'pending' || voice.mic === 'blocked'
  micButton.className = `mic ${voice.mic} ${voice.muted ? 'muted' : ''}`
  micButton.textContent = {
    off: 'Turn on mic (M)',
    pending: 'Starting mic...',
    on: voice.muted ? 'Muted (M)' : 'Mic on (M)',
    blocked: 'No mic, you can still listen',
  }[voice.mic]
}
changed.addEventListener('change', renderHud)

// the named building you're closest to, for the corner
const named = map.buildings.filter((b) => b.name && !b.over)
function nearest(p: Point) {
  let best = 25
  let found = ''
  for (const b of named) {
    const pts = b.points
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i]!
      const [bx, bz] = pts[(i + 1) % pts.length]!
      const c = closestOnSegment(p, { x: ax!, z: az! }, { x: bx!, z: bz! })
      const d = Math.hypot(c.x - p.x, c.z - p.z)
      if (d < best) {
        best = d
        found = b.name!
      }
    }
  }
  return found
}
let lastStatus = 0
function renderStatus(now: number) {
  if (now - lastStatus < 250) return
  lastStatus = now
  const near = nearest({ x: game.x, z: game.z })
  const online = game.players.size + 1
  status.textContent =
    game.status === 'reconnecting'
      ? 'Reconnecting...'
      : `${online} online${near ? ` · near ${near}` : ''}`
}

// keyboard. nothing here while typing in the chat box
const held = new Set<string>()
const typing = () => document.activeElement instanceof HTMLInputElement
window.addEventListener('keydown', (e) => {
  if (typing() || hud.hidden) return
  if (e.key === 'Enter') {
    e.preventDefault()
    chatInput.focus()
    return
  }
  if (e.code === 'KeyM' && !e.repeat) toggleMic()
  held.add(e.code)
  target = null
})
window.addEventListener('keyup', (e) => held.delete(e.code))
window.addEventListener('blur', () => held.clear())

// click or tap somewhere to walk there in a straight line
let target: Point | null = null
let stuckSince = 0
canvas.addEventListener('pointerdown', (e) => {
  if (!game.me) return
  const dpr = window.devicePixelRatio || 1
  const s = view.scale
  target = {
    x: game.x + (e.offsetX * dpr - canvas.width / 2) / (s * dpr),
    z: game.z + (e.offsetY * dpr - canvas.height / 2) / (s * dpr),
  }
  stuckSince = 0
})
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    view.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * Math.exp(-e.deltaY / 500)))
  },
  { passive: false },
)

function direction(now: number): Point | null {
  const key = (...codes: string[]) => codes.some((c) => held.has(c))
  const x = Number(key('KeyD', 'ArrowRight')) - Number(key('KeyA', 'ArrowLeft'))
  const z = Number(key('KeyS', 'ArrowDown')) - Number(key('KeyW', 'ArrowUp'))
  if (x || z) {
    const len = Math.hypot(x, z)
    return { x: x / len, z: z / len }
  }
  if (!target) return null
  const dx = target.x - game.x
  const dz = target.z - game.z
  const len = Math.hypot(dx, dz)
  // there, or walked into a wall for half a second
  if (len < 0.5 || (stuckSince && now - stuckSince > 500)) {
    target = null
    return null
  }
  return { x: dx / len, z: dz / len }
}

function resize() {
  const dpr = window.devicePixelRatio || 1
  canvas.width = Math.round(canvas.clientWidth * dpr)
  canvas.height = Math.round(canvas.clientHeight * dpr)
}
window.addEventListener('resize', resize)
resize()

let last = performance.now()
let lastSent = 0
let sentX = NaN
let sentZ = NaN

function frame(now: number) {
  const delta = (now - last) / 1000
  last = now

  if (game.me) {
    const dir = direction(now)
    if (dir) {
      const speed = held.has('ShiftLeft') || held.has('ShiftRight') ? RUN_SPEED : WALK_SPEED
      const before = { x: game.x, z: game.z }
      const to = walk(before, dir, speed, delta, RADIUS, solid)
      game.x = to.x
      game.z = to.z
      const moved = Math.hypot(to.x - before.x, to.z - before.z)
      if (target && moved < speed * delta * 0.2) stuckSince ||= now
      else stuckSince = 0
    }
    if (now - lastSent >= SEND_EVERY && (game.x !== sentX || game.z !== sentZ)) {
      send({ type: 'move', x: game.x, z: game.z })
      sentX = game.x
      sentZ = game.z
      lastSent = now
    }
    updateVoice(now)
    renderStatus(now)
  }

  drawMap(ctx, now)
  requestAnimationFrame(frame)
}

// the map shows behind the join screen too, from where you'd start
game.x = -70
game.z = 125
renderHud()
requestAnimationFrame(frame)

// for poking at it from the console while developing
if (import.meta.env.DEV) Object.assign(window, { quad: { game, peers } })
