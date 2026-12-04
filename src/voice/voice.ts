import type { SignalData } from '../../shared/protocol'
import { send } from '../net'
import { notify } from '../state'
import { audioContext, createAnalyser, playRemote, type RemoteAudio } from './audio'

type Peer = {
  pc: RTCPeerConnection
  audio: RemoteAudio | null
  // signals have to be handled one at a time, in order
  queue: Promise<void>
}

// off until you turn it on: joining doesn't ask for the mic
export const voice = {
  mic: 'off' as 'off' | 'pending' | 'on' | 'blocked',
  muted: false,
}

// replaced with the server's list (which has TURN when it's set up) once it loads
let iceServers: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }]

export const peers = new Map<string, Peer>()

let mic: MediaStream | null = null
// calls wait for this: mic permission answered + ice servers loaded
let ready: Promise<unknown> = Promise.resolve()
let ice: Promise<unknown> = Promise.resolve()
export let micAnalyser: AnalyserNode | null = null

/** on joining: hearing others works without a mic */
export function startVoice() {
  audioContext() // we're inside the join click here, so audio is allowed to start
  ice = fetch('/ice')
    .then((res) => res.json())
    .then((servers: RTCIceServer[]) => (iceServers = servers))
    .catch(() => {}) // keep the default stun server
  ready = ice
}

/** the mic button: asks for the mic, then calls everyone near again with it */
export function startMic() {
  audioContext()
  // already asking: a second prompt would leave the first stream open with nothing using it
  if (mic || voice.mic === 'pending') return
  if (!navigator.mediaDevices) {
    // the mic needs https (or localhost). you can still listen
    voice.mic = 'blocked'
    return notify()
  }
  voice.mic = 'pending'
  notify()

  const answered = navigator.mediaDevices
    .getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    .then((stream) => {
      mic = stream
      micAnalyser = createAnalyser(stream).analyser
      voice.mic = 'on'
      voice.muted = false
      // the calls so far were listen only. hang up, the next planning round calls the ones
      // still close again, with the mic this time
      hangUpAll()
    })
    .catch(() => {
      voice.mic = 'blocked'
    })
    .finally(notify)
  ready = Promise.all([answered, ice])
}

export function setMuted(muted: boolean) {
  mic?.getAudioTracks().forEach((t) => (t.enabled = !muted))
  voice.muted = muted
  notify()
}

function createPeer(id: string) {
  const pc = new RTCPeerConnection({ iceServers })
  // the ice servers might have loaded after the peer was made, and they have to be set
  // before anything starts connecting
  const peer: Peer = {
    pc,
    audio: null,
    queue: ready.then(() => {
      // hung up while it waited for the mic prompt or the ice servers
      if (pc.signalingState !== 'closed') pc.setConfiguration({ iceServers })
    }),
  }
  peers.set(id, peer)

  pc.onicecandidate = (e) => {
    if (e.candidate) {
      send({ type: 'signal', to: id, data: { kind: 'candidate', candidate: e.candidate.toJSON() } })
    }
  }
  pc.ontrack = (e) => {
    peer.audio?.stop()
    peer.audio = playRemote(e.streams[0] ?? new MediaStream([e.track]))
  }
  pc.onconnectionstatechange = () => {
    // the next planning round calls them again if they're still close
    if (pc.connectionState === 'failed') hangUp(id)
  }
  return peer
}

function sendDescription(to: string, pc: RTCPeerConnection) {
  const { type, sdp } = pc.localDescription!
  send({ type: 'signal', to, data: { kind: 'description', description: { type, sdp } } })
}

export function call(id: string) {
  if (peers.has(id)) return
  const peer = createPeer(id)
  const { pc } = peer

  peer.queue = peer.queue
    .then(async () => {
      if (pc.signalingState === 'closed') return
      if (mic) mic.getAudioTracks().forEach((t) => pc.addTrack(t, mic!))
      else pc.addTransceiver('audio', { direction: 'recvonly' }) // no mic, just listen

      await pc.setLocalDescription()
      sendDescription(id, pc)
    })
    .catch((err) => console.warn('call failed', err))
}

export function handleSignal(from: string, data: SignalData) {
  if (data.kind === 'bye') {
    closePeer(from)
    return
  }

  let peer = peers.get(from)
  if (!peer) {
    // only an offer can start a new call
    if (data.kind !== 'description' || data.description.type !== 'offer') return
    peer = createPeer(from)
  }
  const { pc } = peer

  peer.queue = peer.queue
    .then(async () => {
      // hung up since this was queued, a closed connection throws at everything
      if (pc.signalingState === 'closed') return
      if (data.kind === 'candidate') {
        await pc.addIceCandidate(data.candidate as RTCIceCandidateInit)
        return
      }
      await pc.setRemoteDescription(data.description as RTCSessionDescriptionInit)
      if (data.description.type === 'offer') {
        // tracks have to be added after the offer, otherwise they don't get matched up
        // with the offer's audio line and never get sent
        if (mic) mic.getAudioTracks().forEach((t) => pc.addTrack(t, mic!))
        await pc.setLocalDescription()
        sendDescription(from, pc)
      }
    })
    .catch((err) => console.warn('voice signal failed', err))
}

export function closePeer(id: string) {
  const peer = peers.get(id)
  if (!peer) return
  peer.pc.close()
  peer.audio?.stop()
  peers.delete(id)
}

export function hangUp(id: string) {
  if (!peers.has(id)) return
  send({ type: 'signal', to: id, data: { kind: 'bye' } })
  closePeer(id)
}

export function closeAll() {
  for (const id of [...peers.keys()]) closePeer(id)
}

// every call again, the next planning round makes them with the mic now
function hangUpAll() {
  for (const id of [...peers.keys()]) hangUp(id)
}
