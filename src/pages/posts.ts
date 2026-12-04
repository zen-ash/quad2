// talking to /api/posts, and drawing a post as a card

export type Post = {
  id: number
  userId: number
  author: string
  title: string
  body: string
  place: string
  createdAt: string
  updatedAt: string
}
export type PostInput = { title: string; body: string; place: string }

// every answer that isn't ok has { error } in it
async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  // logged out in another tab
  if (res.status === 401) {
    location.href = `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`
    throw new Error('Log in first.')
  }
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error)
  return res.status === 204 ? (undefined as T) : res.json()
}

export const allPosts = () => call<Post[]>('/api/posts')
export const myPosts = () => call<Post[]>('/api/posts/mine')
export const getPost = (id: number) => call<Post>(`/api/posts/${id}`)
export const addPost = (post: PostInput) => call<Post>('/api/posts', 'POST', post)
export const savePost = (id: number, post: PostInput) => call<Post>(`/api/posts/${id}`, 'PUT', post)
export const deletePost = (id: number) => call<void>(`/api/posts/${id}`, 'DELETE')
export const places = () => fetch('/api/places').then((res) => res.json() as Promise<string[]>)

// sqlite keeps times as 'YYYY-MM-DD HH:MM:SS' in utc
const when = (time: string) =>
  new Date(time.replace(' ', 'T') + 'Z').toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') => {
  const e = document.createElement(tag)
  if (text) e.textContent = text
  if (className) e.className = className
  return e
}

/** a post as a card. yours gets edit and delete buttons */
export function postCard(post: Post, mine: boolean, onDelete: (post: Post) => void) {
  const li = el('li', '', 'card post')
  li.dataset.id = String(post.id)
  const meta = el('div', '', 'meta')
  if (post.place) meta.append(el('span', post.place, 'place'))
  const edited = post.updatedAt !== post.createdAt ? ' (edited)' : ''
  meta.append(`${post.author} · ${when(post.createdAt)}${edited}`)
  li.append(el('h3', post.title), meta, el('p', post.body))

  if (mine) {
    const buttons = el('div', '', 'buttons')
    const edit = el('a', 'Edit', 'button small secondary')
    edit.href = `/edit.html?id=${post.id}`
    const del = el('button', 'Delete', 'danger small')
    del.type = 'button'
    del.addEventListener('click', () => {
      if (confirm(`Delete "${post.title}"? This can't be undone.`)) onDelete(post)
    })
    buttons.append(edit, del)
    li.append(buttons)
  }
  return li
}

/** the place dropdown, "anywhere" first */
export async function fillPlaces(select: HTMLSelectElement, first = 'Anywhere on campus') {
  const options = [new Option(first, ''), ...(await places()).map((p) => new Option(p, p))]
  select.replaceChildren(...options)
}

export const formPost = (form: HTMLFormElement): PostInput => {
  const data = new FormData(form)
  return {
    title: String(data.get('title') ?? ''),
    body: String(data.get('body') ?? ''),
    place: String(data.get('place') ?? ''),
  }
}
