import './pages.css'
import { nav } from './nav'

const user = await nav()
if (user) {
  document.querySelector('#greeting')!.textContent =
    `Welcome back, ${user.name}. Head to the map to see who's around, or check the board.`
  const actions = document.querySelector('#actions')!
  const map = Object.assign(document.createElement('a'), {
    className: 'button',
    href: '/map.html',
    textContent: 'Open the map',
  })
  const board = Object.assign(document.createElement('a'), {
    className: 'button secondary',
    href: '/board.html',
    textContent: 'Campus board',
  })
  actions.replaceChildren(map, board)
}
