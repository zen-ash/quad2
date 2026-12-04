import map from '../src/map.json'

// the named buildings on the map, what a post can be about
export const PLACES = [
  ...new Set(
    (map.buildings as { name?: string; over?: boolean }[])
      .filter((b) => b.name && !b.over)
      .map((b) => b.name!),
  ),
].sort()

export const MAX_TITLE = 80
export const MAX_BODY = 1000
