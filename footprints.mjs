import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'

// OpenFreeMap has footprints but no reliable occupancy tags or OSM history IDs.
export async function footprints([s, w, n, e], request, roads) {
  const idx = await (
    await request('https://tiles.openfreemap.org/planet')
  ).json()
  const template = idx.tiles[0]
  if (!template.startsWith('https://tiles.openfreemap.org/planet/'))
    throw Error('Unexpected tile host')
  const scale = 16384
  const tx = (x) => Math.floor(((x + 180) / 360) * scale)
  const ty = (y) =>
    Math.floor(
      ((1 - Math.asinh(Math.tan((y * Math.PI) / 180)) / Math.PI) / 2) * scale,
    )
  const elements = new Map()
  const jobs = []
  for (let x = tx(w); x <= tx(e); x++)
    for (let y = ty(n); y <= ty(s); y++) jobs.push([x, y])
  if (jobs.length > 16) throw Error('Area too wide for footprint search')
  let success = 0
  async function load([x, y]) {
    const url = template.replace('{z}', 14).replace('{x}', x).replace('{y}', y)
    const tile = new VectorTile(
      new Pbf(new Uint8Array(await (await request(url)).arrayBuffer())),
    )
    if (roads) {
      const names = tile.layers.transportation_name
      for (let i = 0; i < (names?.length || 0); i++) {
        const f = names.feature(i),
          { name, class: kind, subclass } = f.properties
        if (
          !name ||
          f.type !== 2 ||
          ['rail', 'transit', 'motorway', 'trunk', 'ferry'].includes(kind) ||
          (kind === 'path' && subclass !== 'pedestrian')
        )
          continue
        for (const line of f.toGeoJSON(x, y, 14).geometry.coordinates) {
          if (typeof line[0] === 'number') {
            roads.push([name, f.toGeoJSON(x, y, 14).geometry.coordinates])
            break
          }
          roads.push([name, line])
        }
      }
    }
    const layer = tile.layers.building
    if (layer)
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i),
          [left, top, right, bottom] = f.bbox()
        const u = (left + right) / 2 / f.extent,
          v = (top + bottom) / 2 / f.extent
        if (u < 0 || u >= 1 || v < 0 || v >= 1) continue
        const lon = ((x + u) / scale) * 360 - 180,
          lat =
            (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + v)) / scale))) *
              180) /
            Math.PI
        if (lat < s || lat > n || lon < w || lon > e) continue
        const id =
          String(Math.round(lat * 1e6)) +
          String(Math.round((lon + 10) * 1e6)).padStart(8, '0')
        elements.set(id, {
          type: 'footprint',
          id,
          center: { lat, lon },
          tags: { building: 'yes' },
        })
      }
    success++
  }
  for (let i = 0; i < jobs.length; i += 3)
    await Promise.allSettled(jobs.slice(i, i + 3).map(load))
  if (!success) throw Error('Footprint tiles unavailable')
  return {
    elements: [...elements.values()],
    footprints: true,
    partial: success < jobs.length,
  }
}
