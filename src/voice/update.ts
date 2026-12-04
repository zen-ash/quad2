import { voiceVolume } from '../../shared/protocol'
import { lineBlocked } from '../collision'
import { INTERP_DELAY, sample } from '../interpolation'
import { game } from '../state'
import { solid } from '../world'
import { audioContext, levelOf, OPEN_AIR, setListener, THROUGH_WALL } from './audio'
import { planCalls, shouldCall, type Nearby } from './peers'
import { call, hangUp, micAnalyser, peers, voice } from './voice'

const PLAN_EVERY = 500 // ms
const SPEAKING_LEVEL = 0.01
const SPEAKING_HOLD = 300 // ms, so the ring doesn't flicker between words

const lastLoud = new Map<string, number>()
// last time any sound at all came from each person (anything above background hiss)
export const lastSound = new Map<string, number>()
let lastPlan = 0

// every frame: who's how loud and from which side, and now and then who to call
export function updateVoice(now: number) {
  const me = game.me
  if (!me) return
  const ac = audioContext()

  // the map has north up, so the listener faces north: east is the right ear
  setListener(game.x, game.z, 0, -1)

  const nearby: Nearby[] = []
  for (const [id, buffer] of game.snapshots) {
    const s = sample(buffer, now - INTERP_DELAY)
    if (!s) continue
    const dist = Math.hypot(s.x - game.x, s.z - game.z)
    if (shouldCall(me.id, id)) nearby.push({ id, dist })

    const audio = peers.get(id)?.audio
    if (!audio) continue
    audio.panner.positionX.value = s.x
    audio.panner.positionZ.value = s.z
    // a building in between: quieter and muffled
    const wall = dist < 30 && lineBlocked({ x: game.x, z: game.z }, s, solid)
    audio.gain.gain.setTargetAtTime(voiceVolume(dist) * (wall ? 0.5 : 1), ac.currentTime, 0.1)
    audio.filter.frequency.setTargetAtTime(wall ? THROUGH_WALL : OPEN_AIR, ac.currentTime, 0.1)
  }

  if (now - lastPlan >= PLAN_EVERY && voice.mic !== 'pending') {
    lastPlan = now
    const mine = new Set([...peers.keys()].filter((id) => shouldCall(me.id, id)))
    const plan = planCalls(nearby, mine)
    plan.call.forEach(call)
    plan.hangUp.forEach(hangUp)
  }

  const levels: [string, number][] = []
  if (micAnalyser && !voice.muted) levels.push([me.id, levelOf(micAnalyser)])
  for (const [id, peer] of peers) if (peer.audio) levels.push([id, levelOf(peer.audio.analyser)])

  game.speaking.clear()
  for (const [id, level] of levels) {
    if (level > 0.002) lastSound.set(id, now)
    if (level > SPEAKING_LEVEL) lastLoud.set(id, now)
    if (now - (lastLoud.get(id) ?? -Infinity) < SPEAKING_HOLD) game.speaking.add(id)
  }
}
