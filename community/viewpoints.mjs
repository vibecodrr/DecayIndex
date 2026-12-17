import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'
// Fallback when Overpass times out. Only map POIs classified as viewpoints.
window.viewpoints = async function ({ lat, lon, km }) {
  const get = async (url) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(9000) })
    if (!r.ok) throw Error('Tiles unavailable')
    return r
  }
  const idx = await (await get('https://tiles.openfreemap.org/planet')).json()
  const template = idx.tiles[0]
  if (!template.startsWith('https://tiles.openfreemap.org/planet/'))
    throw Error('Unexpected tile server')
  const dy = km / 222.64,
    dx = dy / Math.cos((lat * Math.PI) / 180)
  const zoom = km > 5 ? 13 : 14,
    scale = 2 ** zoom
  const tx = (x) => Math.floor(((x + 180) / 360) * scale)
  const ty = (y) =>
    Math.floor(
      ((1 - Math.asinh(Math.tan((y * Math.PI) / 180)) / Math.PI) * scale) / 2,
    )
  const jobs = [],
    seen = new Map()
  for (let x = tx(lon - dx); x <= tx(lon + dx); x++)
    for (let y = ty(lat + dy); y <= ty(lat - dy); y++) jobs.push([x, y])
  if (jobs.length > 40) throw Error('Reduce the search area')
  let loaded = 0
  async function load([x, y]) {
    const url = template
      .replace('{z}', zoom)
      .replace('{x}', x)
      .replace('{y}', y)
    const layer = new VectorTile(
      new Pbf(new Uint8Array(await (await get(url)).arrayBuffer())),
    ).layers.poi
    for (let i = 0; i < (layer?.length || 0); i++) {
      const f = layer.feature(i),
        p = f.properties
      if (
        f.type !== 1 ||
        p.subclass !== 'viewpoint' ||
        ['private', 'no', 'restricted'].includes(p.access)
      )
        continue
      const [a, b] = f.toGeoJSON(x, y, zoom).geometry.coordinates
      if (
        Math.abs(b - lat) > dy ||
        Math.abs(a - lon) > dx ||
        !Number.isFinite(b) ||
        !Number.isFinite(a)
      )
        continue
      seen.set(a.toFixed(5) + ',' + b.toFixed(5), {
        lat: b,
        lon: a,
        name: p.name || 'Mapped viewpoint',
        info: 'OpenFreeMap · verify access and opening hours',
        url: 'https://www.openstreetmap.org/#map=18/' + b + '/' + a,
      })
    }
    loaded++
  }
  for (let i = 0; i < jobs.length; i += 3)
    await Promise.allSettled(jobs.slice(i, i + 3).map(load))
  if (!loaded)
    throw Error(
      'Viewpoint sources unavailable. See the visitor directory below.',
    )
  return { rows: [...seen.values()], partial: loaded < jobs.length }
}
