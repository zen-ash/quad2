import './pages.css'
import { needUser } from './nav'
import { deletePost, fillPlaces, formPost, getPost, savePost } from './posts'

const form = document.querySelector<HTMLFormElement>('#edit-post')!
const error = document.querySelector('#error')!
const missing = document.querySelector('#missing')!
const id = Number(new URLSearchParams(location.search).get('id'))

const user = await needUser()

async function load() {
  await fillPlaces(form.querySelector('select')!)
  const post = await getPost(id).catch(() => null)
  if (!post) {
    missing.textContent = "That post doesn't exist anymore."
    return
  }
  // the server won't save it either, this just doesn't show the form
  if (post.userId !== user!.id) {
    missing.textContent = 'You can only edit your own posts.'
    return
  }
  form.querySelector<HTMLInputElement>('#title')!.value = post.title
  form.querySelector<HTMLSelectElement>('#place')!.value = post.place
  form.querySelector<HTMLTextAreaElement>('#body')!.value = post.body
  form.hidden = false
}

form.addEventListener('submit', async (e) => {
  e.preventDefault()
  const post = formPost(form)
  if (!post.title.trim()) return void (error.textContent = 'Give it a title.')
  if (!post.body.trim()) return void (error.textContent = 'Write something in it.')
  try {
    await savePost(id, post)
    location.href = '/mine.html?saved=1'
  } catch (err) {
    error.textContent = (err as Error).message
  }
})

document.querySelector('#delete')!.addEventListener('click', async () => {
  if (!confirm("Delete this post? This can't be undone.")) return
  await deletePost(id)
  location.href = '/mine.html'
})

if (user) await load()
