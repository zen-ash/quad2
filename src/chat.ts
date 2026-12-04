import { game } from './state'

const KEEP = 50
const log = document.querySelector<HTMLOListElement>('#chat-log')!

// one line in the chat box. text goes in as textContent, never as html
export function addChat(from: string, name: string, text: string) {
  game.said.set(from, { text, at: performance.now() })

  const li = document.createElement('li')
  const who = document.createElement('b')
  who.textContent = name
  const color = game.players.get(from)?.color ?? game.me?.color
  if (color) who.style.color = color
  li.append(who, ' ', text)
  log.append(li)
  while (log.children.length > KEEP) log.firstElementChild!.remove()
  log.scrollTop = log.scrollHeight
}
