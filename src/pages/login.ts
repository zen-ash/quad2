import './pages.css'
import { nav } from './nav'

// where to go after: only a page on this site
const asked = new URLSearchParams(location.search).get('next') ?? ''
const next = asked.startsWith('/') && !asked.startsWith('//') ? asked : '/map.html'

const form = document.querySelector<HTMLFormElement>('#login')!
const error = document.querySelector('#error')!

// already logged in, nothing to do here
if (await nav()) location.replace(next)
if (asked) document.querySelector('#notice')!.textContent = 'Log in to see that page.'

form.addEventListener('submit', async (e) => {
  e.preventDefault()
  const data = Object.fromEntries(new FormData(form))
  if (!data.email || !data.password) {
    error.textContent = 'Enter your email and password.'
    return
  }
  const button = form.querySelector('button')!
  button.disabled = true
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  }).catch(() => null)
  if (res?.ok) {
    location.href = next
    return
  }
  button.disabled = false
  error.textContent = res
    ? ((await res.json()) as { error: string }).error
    : "Couldn't reach the server."
})
