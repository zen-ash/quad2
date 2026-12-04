import type { Player } from '../shared/protocol'
import type { Snapshot } from './interpolation'

type Status = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'full'

// plain module state, the draw loop reads it every frame
export const game = {
  status: 'idle' as Status,
  me: null as Player | null,
  // where I am right now (me.x/z is only where the server put me)
  x: 0,
  z: 0,
  players: new Map<string, { name: string; color: string }>(),
  // position history of everyone else, see interpolation.ts
  snapshots: new Map<string, Snapshot[]>(),
  // id -> talking right now, mine included
  speaking: new Set<string>(),
  // id -> the last thing they said, for the bubble over their head
  said: new Map<string, { text: string; at: number }>(),
}

// the page redraws its hud when this fires (who's online, connection status)
export const changed = new EventTarget()
export const notify = () => changed.dispatchEvent(new Event('change'))
