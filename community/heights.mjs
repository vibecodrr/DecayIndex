import catalogue from './uk-industrial.json' with { type: 'json' }
import wikidata from './structures.json' with { type: 'json' }
const names = {
  mast: 'Mast',
  industrial_tower: 'Industrial tower',
  tower_crane: 'Tower crane',
  gantry_crane: 'Gantry crane',
  radio_tower: 'Radio tower',
  crane: 'Crane',
  tower: 'Industrial tower',
  chimney: 'Chimney',
  water_tower: 'Water tower',
  silo: 'Silo',
  cooling_tower: 'Cooling tower',
  communication_tower: 'Communications tower',
}
const group = (kind) =>
  /crane/i.test(kind)
    ? 'cranes'
    : /mast|radio|transmitter|lattice|communication/i.test(kind)
      ? 'radio'
      : /chimney|stack/i.test(kind)
        ? 'stacks'
        : 'other'
function entry(lat, lon, y, x, kind, title, height, source, url) {
  const distance = Math.hypot(
    (lat - y) * 111.32,
    (lon - x) * 111.32 * Math.cos((lat * Math.PI) / 180),
  )
  const label = names[kind] || kind
  return {
    lat: y,
    lon: x,
    name: title || label,
    kind: label,
    category: group(kind),
    source,
    url,
    height: height || 0,
    distance: Math.round(distance * 100) / 100,
    info: [
      title ? label : null,
      height ? 'Reported ' + height + ' m' : null,
      distance.toFixed(1) + ' km away',
      source,
    ]
      .filter(Boolean)
      .join(' · '),
  }
}
const osmLink = (id) =>
  'https://www.openstreetmap.org/' + (id < 0 ? 'way/' : 'node/') + Math.abs(id)
export function lookup(lat, lon, [south, west, north, east]) {
  const rows = [],
    data = catalogue.rows
  let lo = 0,
    hi = data.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (data[mid][0] < south * 1e5) lo = mid + 1
    else hi = mid
  }
  const known = new Set()
  for (let i = lo; i < data.length && data[i][0] <= north * 1e5; i++) {
    const [iy, ix, k, id, h, title] = data[i],
      y = iy / 1e5,
      x = ix / 1e5
    if (x < west || x > east) continue
    const e = entry(
      lat,
      lon,
      y,
      x,
      catalogue.classes[k],
      title,
      h,
      'OSM snapshot',
      osmLink(id),
    )
    const key = e.category + ':' + iy + ':' + ix
    if (known.has(key)) continue
    known.add(key)
    rows.push(e)
  }
  for (const [y, x, label, kind, id] of wikidata) {
    if (y < south || y > north || x < west || x > east) continue
    const e = entry(
      lat,
      lon,
      y,
      x,
      kind,
      label,
      0,
      'Wikidata',
      'https://www.wikidata.org/wiki/' + id,
    )
    const match = rows.find(
      (a) =>
        a.category === e.category &&
        Math.abs(a.lat - y) < 0.00035 &&
        Math.abs(a.lon - x) < 0.00055,
    )
    if (match) match.alternate = e.url
    else rows.push(e)
  }
  return {
    rows: rows.sort((a, b) => a.distance - b.distance),
    date: catalogue.date,
  }
}
export async function liveRows(lat, lon, bounds, inUK, json) {
  const query =
    '[out:json][timeout:8][bbox:' +
    bounds.join(',') +
    '];(nwr["man_made"~"^(crane|mast|chimney|industrial_tower|radio_tower|tower_crane|gantry_crane|communication_tower|water_tower|cooling_tower|silo)$"];nwr["man_made"="tower"]["tower:type"~"^(communication|radio|broadcasting|industrial|transmission|telecommunication|radar)$"];);out center 400;'
  for (const host of ['overpass-api.de', 'overpass.private.coffee']) {
    try {
      const res = await json(
        'https://' + host + '/api/interpreter',
        {
          method: 'POST',
          body: new URLSearchParams({ data: query }),
          headers: {
            'User-Agent':
              'DecayIndex/0.6.2 (https://decayindex.co.uk; support@decayindex.co.uk)',
            Accept: 'application/json',
          },
        },
        5500,
      )
      if (!res.elements || res.remark) continue
      const rows = []
      for (const x of res.elements) {
        const t = x.tags || {},
          c = x.center || x
        if (
          !inUK(c.lat, c.lon) ||
          ['private', 'military', 'no', 'restricted'].includes(t.access) ||
          t.military || t.demolished === 'yes' || t.disused === 'yes'
        )
          continue
        const kind =
          t.man_made === 'tower' && t['tower:type'] !== 'industrial'
            ? 'communication_tower'
            : t.man_made
        rows.push(
          entry(
            lat,
            lon,
            c.lat,
            c.lon,
            kind,
            t.name,
            Math.round(parseFloat(t.height)*(/ft|feet|'/i.test(t.height)?.3048:1)) || 0,
            'OSM live',
            'https://www.openstreetmap.org/' + x.type + '/' + x.id,
          ),
        )
      }
      return { rows, partial: rows.length >= 400 }
    } catch {}
  }
  return { rows: [], unavailable: true }
}
