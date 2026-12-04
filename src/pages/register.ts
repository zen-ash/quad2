import './pages.css'
import { nav } from './nav'

const form = document.querySelector<HTMLFormElement>('#register')!
const error = document.querySelector('#error')!

if (await nav()) location.replace('/map.html')

form.addEventListener('submit', async (e) => {
  e.preventDefault()
  const data = Object.fromEntries(new FormData(form)) as Record<string, string>
  // the server checks all of this again
  if (!data.name?.trim()) return void (error.textContent = 'Enter your name.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email ?? ''))
    return void (error.textContent = 'Enter a real email address.')
  if ((data.password ?? '').length < 8)
    return void (error.textContent = 'Your password needs at least 8 characters.')

  const button = form.querySelector('button')!
  button.disabled = true
  const res = await fetch('/api/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  }).catch(() => null)
  if (res?.ok) {
    location.href = '/map.html'
    return
  }
  button.disabled = false
  error.textContent = res
    ? ((await res.json()) as { error: string }).error
    : "Couldn't reach the server."
})
