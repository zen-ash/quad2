// the bar at the top of every page: your name and a log out link once you're logged in

export type User = { id: number; name: string; email: string }

export const me: Promise<User | null> = fetch('/api/me')
  .then((res) => (res.ok ? (res.json() as Promise<User | null>) : null))
  .catch(() => null)

const link = (href: string, text: string) => {
  const a = document.createElement('a')
  a.href = href
  a.textContent = text
  if (location.pathname === href || location.pathname === href.replace('.html', ''))
    a.setAttribute('aria-current', 'page')
  return a
}

export async function logOut() {
  await fetch('/api/logout', { method: 'POST' })
  location.href = '/'
}

/** fills in the top bar. the page has <header class="top"> */
export async function nav() {
  const top = document.querySelector('header.top')!
  const brand = document.createElement('a')
  brand.className = 'brand'
  brand.href = '/'
  brand.textContent = 'Quad 2D'
  const links = document.createElement('nav')
  links.ariaLabel = 'Main'
  top.replaceChildren(brand, links)

  const user = await me
  if (!user) {
    links.append(
      link('/', 'Home'),
      link('/about.html', 'About'),
      link('/login.html', 'Log in'),
      link('/register.html', 'Sign up'),
    )
    return user
  }

  const who = document.createElement('span')
  who.className = 'who'
  const name = document.createElement('b')
  name.textContent = user.name
  who.append('Hi, ', name)
  const out = link('/', 'Log out')
  out.id = 'logout'
  out.addEventListener('click', (e) => {
    e.preventDefault()
    void logOut()
  })
  links.append(
    link('/', 'Home'),
    link('/map.html', 'Map'),
    link('/board.html', 'Board'),
    link('/mine.html', 'My posts'),
    link('/about.html', 'About'),
    who,
    out,
  )
  return user
}

/** for the pages behind the login. the server checks too, this is for a page left open */
export async function needUser() {
  const user = await nav()
  if (!user) location.href = `/login.html?next=${encodeURIComponent(location.pathname)}`
  return user
}
