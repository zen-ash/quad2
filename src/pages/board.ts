import './pages.css'
import { needUser } from './nav'
import { allPosts, deletePost, fillPlaces, postCard, type Post } from './posts'

const list = document.querySelector('#posts')!
const filter = document.querySelector<HTMLSelectElement>('#place')!
const notice = document.querySelector('#notice')!

const user = await needUser()
let posts: Post[] = []

function show() {
  const shown = posts.filter((p) => !filter.value || p.place === filter.value)
  if (shown.length === 0) {
    const empty = document.createElement('li')
    empty.className = 'card empty'
    empty.textContent = filter.value
      ? 'No posts about this place yet.'
      : 'No posts yet. Be the first!'
    list.replaceChildren(empty)
    return
  }
  list.replaceChildren(...shown.map((p) => postCard(p, p.userId === user?.id, remove)))
}

async function remove(post: Post) {
  await deletePost(post.id)
  posts = posts.filter((p) => p.id !== post.id)
  notice.textContent = `Deleted "${post.title}".`
  show()
}

if (user) {
  await fillPlaces(filter, 'Everywhere')
  // ?place=Library North from a link on the map
  filter.value = new URLSearchParams(location.search).get('place') ?? ''
  filter.addEventListener('change', show)
  posts = await allPosts()
  show()
}
