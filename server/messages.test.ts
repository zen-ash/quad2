import { describe, expect, it } from 'vitest'
import { parseMessage } from './messages'

describe('parseMessage', () => {
  it('gives an unknown color the first one', () => {
    expect(parseMessage('{"type":"join","color":"#000"}')).toEqual({
      type: 'join',
      color: '#2563eb',
    })
  })

  it('throws out junk', () => {
    expect(parseMessage('not json')).toBeNull()
    expect(parseMessage('null')).toBeNull()
    expect(parseMessage('{"type":"move","x":"1","z":2}')).toBeNull()
    expect(parseMessage('{"type":"move","x":1e999,"z":2}')).toBeNull()
    expect(parseMessage('{"type":"signal","to":"a","data":{"kind":"hack"}}')).toBeNull()
    expect(parseMessage('{"type":"nope"}')).toBeNull()
  })

  it('cuts long chat messages', () => {
    const msg = parseMessage(JSON.stringify({ type: 'chat', text: 'a'.repeat(500) }))
    expect(msg?.type === 'chat' && msg.text.length).toBe(200)
  })
})
