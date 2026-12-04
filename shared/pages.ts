// pages you have to be logged in to see. the server sends anyone else to the login page
export const LOGGED_IN_PAGES = ['/map', '/board', '/mine', '/edit']

// '/board.html?x=1' -> '/board'
export const pageOf = (url: string) => (url.split('?')[0] ?? '').replace(/\.html$/, '')

export const needsLogin = (url: string) => LOGGED_IN_PAGES.includes(pageOf(url))
