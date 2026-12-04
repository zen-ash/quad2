import './pages.css'
import { needUser } from './nav'
import { addPost, deletePost, fillPlaces, formPost, myPosts, postCard, type Post } from './posts'

const form = document.querySelector<HTMLFormElement>('#new-post')!
const error = document.querySelector('#error')!
const list = document.querySelector('#posts')!
const notice = document.querySelector('#notice')!

const user = await needUser()
let posts: Post[] = []

function show() {
  if (posts.length === 0) {
    const empty = document.createElement('li')
    empty.className = 'card empty'
    empty.textContent = "You haven't posted anything yet."
    list.replaceChildren(empty)
    return
  }
  list.replaceChildren(...posts.map((p) => postCard(p, true, remove)))
}

async function remove(post: Post) {
  await deletePost(post.id)
  posts = posts.filter((p) => p.id !== post.id)
  notice.textContent = `Deleted "${post.title}".`
  show()
}

form.addEventListener('submit', async (e) => {
  e.preventDefault()
  const post = formPost(form)
  if (!post.title.trim()) return void (error.textContent = 'Give it a title.')
  if (!post.body.trim()) return void (error.textContent = 'Write something in it.')
  error.textContent = ''
  try {
    posts.unshift(await addPost(post))
    form.reset()
    notice.textContent = `Posted "${post.title.trim()}".`
    show()
  } catch (err) {
    error.textContent = (err as Error).message
  }
})

if (user) {
  await fillPlaces(form.querySelector('select')!)
  // ?saved=1 after editing one
  if (new URLSearchParams(location.search).has('saved')) notice.textContent = 'Saved your changes.'
  posts = await myPosts()
  show()
}
