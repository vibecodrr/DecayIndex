import { searchName } from './news.mjs'
export function camera(p, lat, lon) {
  const [x, y] = p.geometry.coordinates
  const east = (lon - x) * Math.cos((lat * Math.PI) / 180)
  const north = lat - y
  const distance = Math.hypot(east, north) * 111320
  const bearing = (Math.atan2(east, north) * 180) / Math.PI
  const angle = p.is_pano
    ? 0
    : Number.isFinite(p.compass_angle)
      ? Math.abs(((bearing - p.compass_angle + 540) % 360) - 180)
      : null
  return {
    p,
    distance,
    angle,
    weight:
      (angle ?? 55) +
      Math.abs(distance - 25) * 0.55 +
      Math.min(25, ((Date.now() - p.captured_at) / 31557600000) * 2),
  }
}
const state =
  /\b(derelict|abandoned|boarded[ -]up|disused|vacant|standing empty|lies empty|left empty|fallen into disrepair|roofless)\b/i
const counter =
  /\b(demolished|razed|redeveloped|converted (?:in)?to|reopened|restored and|now houses|now home to|since been demolished)\b/i
const structure =
  /\b(buildings?|houses?|halls?|mills?|factories|factory|works|cinema|theatre|hospital|asylum|hotel|warehouse|school|chapel|church|pub|brewery|power station|station building|manor|castle|bank|offices?|club|depot|farmhouse|tower|cottages?|palace|library|bath[s]?|forge|foundry|colliery|prison|sanatorium|courthouse|museum|barn|mansion)\b/i
const clean = (s) =>
  String(s || '')
    .replace(/<[^>]*>/g, '')
    .replaceAll('&amp;', '&')
    .replace(/\s+/g, ' ')
    .trim()
const norm = (s) =>
  clean(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
export function metres(a, b) {
  return (
    111320 *
    Math.hypot(
      a.lat - b.lat,
      (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180),
    )
  )
}
function lead(kind, id, name, lat, lon, url, text, score, reason) {
  return {
    id: kind + '/' + id,
    name,
    lat,
    lon,
    t: { name },
    evidence: [{ url, title: name, text, kind }],
    score,
    reasons: [reason],
  }
}
async function wiki(json, b, commons, term) {
  const [s, w, n, e] = b,
    lat = (s + n) / 2,
    lon = (w + e) / 2
  const radius = Math.ceil(metres({ lat, lon }, { lat: n, lon: e }) * 1.03)
  const base =
    'https://' +
    (commons ? 'commons.wikimedia.org' : 'en.wikipedia.org') +
    '/w/api.php?'
  const search = new URLSearchParams({
    action: 'query',
    format: 'json',
    list: 'search',
    srsearch:
      'nearcoord:' +
      radius +
      'm,' +
      lat +
      ',' +
      lon +
      (commons
        ? ' intitle:' + term
        : ' (derelict OR abandoned OR disused OR "boarded up" OR "standing empty")'),
    srnamespace: commons ? 6 : 0,
    srlimit: 50,
    srprop: 'snippet',
  })
  const result = await json(base + search, undefined, 7500)
  if (!result.query?.search) throw Error('Search unavailable')
  const candidates = result.query.search.filter((p) => {
    const t = clean(p.title + ' ' + p.snippet).replaceAll('_', ' ')
    if (commons)
      return (
        !counter.test(p.title) &&
        !/(?:sign on|site of |remains of |cleared site|demolition)/i.test(
          p.title,
        ) &&
        (structure.test(p.title) ||
          /\b(?:ruins|industrial|brewery|shop|premises|garage|public house|workshop|supermarket|hangar|sheds?|barn|flats|boarding|store|inn)\b/i.test(
            p.title,
          ))
      )
    return (
      state.test(t) &&
      structure.test(p.title) &&
      !counter.test(t) &&
      !/derelict (land|site|line|car park)|tram stop|plans? (?:were |was )?abandoned|abandoned (plans?|project|proposal)|was abandoned,|disused (railway|line|canal)|has been replaced/i.test(
        t,
      ) &&
      !/railway station|railway line|tramway|canal|railway tunnel|rail trail|railroad/i.test(
        p.title,
      )
    )
  })
  if (!candidates.length) return []
  const pages = await json(
    base +
      new URLSearchParams({
        action: 'query',
        format: 'json',
        prop: commons ? 'coordinates|info|imageinfo' : 'coordinates|info',
        ...(commons
          ? { iiprop: 'extmetadata', iiextmetadatafilter: 'DateTimeOriginal' }
          : {}),
        inprop: 'url',
        colimit: 100,
        pageids: candidates.map((x) => x.pageid).join('|'),
      }),
    undefined,
    6000,
  )
  return candidates.flatMap((p) => {
    const r = pages.query?.pages?.[p.pageid],
      c = r?.coordinates?.[0]
    if (!c) return []
    const name = clean(p.title)
      .replace(/^File:/, '')
      .replace(/( - geograph.org.uk - \d+)?\.(jpg|jpeg|png)$/i, '')
    const direct =
      state.test(name) &&
      !/\b(?:disused (?:railway (?!building|station building)|canal|line|track|viaduct|bridge|tunnel|platform|siding|road|footpath|tramway)|vacant (?:land|lot|plot|site)|abandoned (?:car|van|boat))\b/i.test(
        name,
      )
    if (commons && !direct) return []
    const date = clean(
      r.imageinfo?.[0]?.extmetadata?.DateTimeOriginal?.value,
    ).match(/(?:19|20)\d{2}/)?.[0]
    const age = date ? Math.max(0, new Date().getFullYear() - Number(date)) : 12
    const details = commons
      ? 'Photo caption: ' +
        name +
        '. ' +
        (date ? 'Photographed in ' + date + '. ' : 'Date unknown. ') +
        'The camera position may differ from the building. Check for later reuse or demolition.'
      : clean(p.snippet).slice(0, 360)
    const priority = commons
      ? Math.max(20, 84 - 3 * age) - (name.length < 20 ? 5 : 0)
      : 32
    const row = lead(
      commons ? 'commons' : 'wiki',
      p.pageid,
      name,
      c.lat,
      c.lon,
      r.fullurl,
      details,
      priority,
      commons
        ? (date || 'Undated') + ' · photo caption'
        : 'Historical mention · check current use',
    )
    row.year = date
    return [row]
  })
}
async function register(json, b, ni) {
  const [s, w, n, e] = b
  const root = ni
    ? 'https://services2.arcgis.com/BdBkthNLO9mzGAMO/arcgis/rest/services/Historic_Environment_Division_GIS_Data/FeatureServer/3'
    : 'https://services-eu1.arcgis.com/ZOdPfBS3aqqDYPUQ/arcgis/rest/services/Historic%20England%20Heritage%20at%20Risk%20Register%202026%20points/FeatureServer/0'
  const r = await json(
    root +
      '/query?' +
      new URLSearchParams({
        geometry: [w, s, e, n].join(','),
        geometryType: 'esriGeometryEnvelope',
        inSR: 4326,
        outSR: 4326,
        spatialRel: 'esriSpatialRelIntersects',
        outFields: '*',
        returnGeometry: true,
        f: 'json',
      }),
    undefined,
    7000,
  )
  return r.features.flatMap(({ attributes: a, geometry: g }) => {
    if (
      !g ||
      (!ni && !/building|worship/i.test([a.HeritageCa, a.Risk_Metho].join(' ')))
    )
      return []
    const place = ni ? a.Address : a.EntryName
    if (!place) return []
    return [
      lead(
        ni ? 'ni' : 'heritage',
        a.OBJECTID,
        place,
        g.y,
        g.x,
        ni ? root + '/' + a.OBJECTID : a.URL,
        (ni
          ? 'Northern Ireland Heritage at Risk · ' + a.BHARNI_Ref
          : 'Historic England · Heritage at Risk Register 2026') +
          '. Condition risk only. The building may be occupied.',
        15,
        'Heritage at risk · occupancy unknown',
      ),
    ]
  })
}
async function mapped(json, b) {
  const q =
    '[out:json][timeout:10][bbox:' +
    b.join(',') +
    '];(nwr["building"]["abandoned"="yes"];nwr["building"]["disused"="yes"];nwr["abandoned:building"]["abandoned:building"!="no"];nwr["disused:building"]["disused:building"!="no"];nwr["building"~"^(abandoned|disused)$"];nwr["building"]["vacant"="yes"];);out center 1000;'
  for (const host of ['overpass.private.coffee', 'overpass-api.de']) {
    try {
      const r = await json(
        'https://' + host + '/api/interpreter?data=' + encodeURIComponent(q),
        undefined,
        4500,
      )
      if (r.remark || !r.elements) continue
      return r.elements.map((x) => {
        const t = x.tags || {}
        return {
          id: x.type + '/' + x.id,
          ...(x.center || { lat: x.lat, lon: x.lon }),
          t,
          name: t.name || t.old_name || t['addr:street'] || 'Disused building',
          evidence: [],
        }
      })
    } catch {}
  }
  throw Error('No map provider')
}
export function spread(rows, spacing, limit = 60) {
  const rank = (x) => x.priority ?? x.score
  const todo = [...rows].sort((a, b) => rank(b) - rank(a))
  const result = []
  while (todo.length && result.length < limit) {
    let best = -1,
      value = -Infinity
    for (let i = 0; i < todo.length; i++) {
      const r = todo[i],
        distance = Math.min(Infinity, ...result.map((x) => metres(x, r)))
      if (distance < spacing) continue
      const v = rank(r) + Math.min(26, (distance / spacing) * 2.5)
      if (v > value) {
        value = v
        best = i
      }
    }
    if (best < 0) break
    result.push(todo.splice(best, 1)[0])
  }
  return result
}
export function mergeSites(rows) {
  const sites = []
  for (const x of rows.sort((a, b) => b.score - a.score)) {
    const y = sites.find(
      (y) =>
        metres(x, y) < 22 ||
        (metres(x, y) < 120 &&
          norm(x.name) === norm(y.name) &&
          x.name !== 'Disused building'),
    )
    if (!y) {
      sites.push(x)
      continue
    }
    if (!x.evidence?.length && !y.evidence?.length) continue
    if (norm(y.name) !== norm(x.name) && metres(x, y) > 10) {
      sites.push(x)
      continue
    }
    if (!y.evidence?.length && x.t.name && !y.t.name) y.name = x.name
    y.evidence.push(...x.evidence)
    y.reasons = [...new Set([...y.reasons, ...x.reasons])]
  }
  return sites
}
export function matchArticles(rows, articles) {
  for (const item of articles) {
    const text = clean(item.content).slice(0, 750),
      combined = item.title + ' ' + text
    if (!state.test(combined) && !counter.test(combined)) continue
    for (const row of rows) {
      const title = norm(searchName(row.name) || row.name)
        .replace(/^(the |a )?(derelict |abandoned |disused )/, '')
        .split(' road junction')[0]
        .split(' ')
        .slice(0, 7)
        .join(' ')
      if (
        !row.t.name ||
        title.length < 8 ||
        title.split(' ').length < 2 ||
        /^(disused building|the building|former building)$/.test(title) ||
        !(' ' + norm(combined) + ' ').includes(' ' + title + ' ')
      )
        continue
      if (row.evidence.some((x) => x.url === item.url)) continue
      row.evidence.push({ kind: 'web', title: item.title, url: item.url, text })
      const conflict = counter.test(combined)
      row.reasons.unshift(
        conflict ? 'Possible reuse or demolition' : 'Web mention of disuse',
      )
      if (row.reasons.filter((v) => v === row.reasons[0]).length === 1)
        row.score += conflict ? -35 : 35
    }
  }
}
export function prioritise(sites, previous = []) {
  const seen = new Set(Array.isArray(previous) ? previous.slice(-1000) : [])
  const checked = sites.filter((y) => seen.has(y.id))
  for (const x of sites) {
    const covered =
      x.evidence.some((e) => ['wiki', 'web'].includes(e.kind)) ||
      sites.some(
        (y) =>
          y !== x &&
          metres(x, y) < 65 &&
          (y.id.startsWith('wiki/') ||
            y.evidence.some((e) => e.kind === 'web')),
      )
    const local =
      /^(way|node|relation)\//.test(x.id) || x.id.startsWith('commons/')
    x.lowProfile =
      local &&
      !covered &&
      x.evidence.length <= 1 &&
      !/\b(?:famous|iconic|urbex)\b/i.test(x.name)
    x.reviewedBefore = seen.has(x.id) || checked.some((y) => metres(x, y) < 55)
    x.priority =
      Math.min(95, x.score) +
      (x.lowProfile ? 35 : 0) -
      (covered ? 25 : 0) -
      (x.reviewedBefore ? 180 : 0)
  }
}
export async function discover(b, { json, inUK, score, search, previous }) {
  if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite))
    throw Error('Invalid area')
  const [s, w, n, e] = b
  if (
    s >= n ||
    w >= e ||
    n - s > 0.15 ||
    e - w > 0.29 ||
    !inUK((s + n) / 2, (w + e) / 2)
  )
    throw Error('Choose a UK area up to 15 km across.')
  const inside = (x) =>
    x.lat >= s && x.lat <= n && x.lon >= w && x.lon <= e && inUK(x.lat, x.lon)
  const jobs = {
    Wikipedia: wiki(json, b, false),
    'Derelict photos': wiki(json, b, true, 'derelict'),
    'Disused buildings': wiki(json, b, true, 'disused'),
    'Boarded premises': wiki(json, b, true, '"boarded up"'),
    'Vacant buildings': wiki(json, b, true, 'vacant'),
    'Abandoned photos': wiki(json, b, true, 'abandoned'),
    OpenStreetMap: mapped(json, b),
  }
  if (s < 55.82 && e > -5.9) jobs['Historic England'] = register(json, b, false)
  if (n > 54 && s < 55.4 && w < -5.4)
    jobs['NI Heritage'] = register(json, b, true)
  if (search) jobs['Web search'] = search(b)
  const results = await Promise.allSettled(Object.values(jobs))
  let locality = ''
  const status = [],
    rows = [],
    articles = []
  for (const [i, r] of results.entries()) {
    const source = Object.keys(jobs)[i]
    if (r.status !== 'fulfilled') {
      status.push({ source, error: true })
      continue
    }
    if (source === 'Web search') {
      locality = r.value.place || ''
      for (const feed of r.value.feeds || [{ source, items: r.value }]) {
        status.push({
          source: feed.source,
          count: feed.items?.length || 0,
          error: !feed.items,
        })
        for (const [rank, item] of (feed.items || []).entries())
          if (
            item.title &&
            /^https:\/\//.test(item.url) &&
            !articles.some((a) => a.url === item.url)
          )
            articles.push({
              ...item,
              rank,
              title:
                feed.source === 'Community posts'
                  ? 'Community · ' + item.title
                  : item.title,
            })
      }
      continue
    }
    const items = r.value.filter(inside)
    if (source === 'OpenStreetMap') await score(items)
    status.push({ source, count: items.length })
    rows.push(...items)
  }
  if (articles.length) {
    articles.sort((a, b) => a.rank - b.rank)
    const places = (await locateArticles(articles, b, json)).filter(inside)
    rows.push(...places)
  }
  if (!status.some((s) => !s.error))
    throw Error('Online sources are busy. Try again in a moment.')
  const sites = mergeSites([
    ...new Map(rows.filter((x) => x.score > 0).map((x) => [x.id, x])).values(),
  ])
  matchArticles(sites, articles)
  const spacing = Math.max(
    40,
    Math.min(
      140,
      Math.min(
        111320 * (n - s),
        111320 * (e - w) * Math.cos((s * Math.PI) / 180),
      ) / 24,
    ),
  )
  const valid = sites.filter((x) => x.score > 0)
  prioritise(valid, previous)
  const selected = spread(valid, spacing)
  for (const x of selected) {
    x.locality = locality
    x.searchName = searchName(x.t.name || x.name || '')
  }
  return {
    discovery: true,
    locality,
    source: 'Online research',
    count: valid.length,
    rows: selected,
    spacing: Math.round(spacing),
    status,
    articles: articles
      .filter(
        (a) => !selected.some((x) => x.evidence.some((l) => l.url === a.url)),
      )
      .map(({ title, url }) => ({ title, url })),
  }
}

// Never pin an article at the town centre. Require one exact, bounded building match.
export async function locateArticles(articles, b, json) {
  const [s, w, n, e] = b
  const queries = new Map()
  for (const article of articles) {
    const body = clean(article.title + ' ' + article.content)
    if (!state.test(body) || counter.test(body)) continue
    const pattern =
      /\b(?:[A-Z][a-zA-Z'’\-]+\s+){1,4}(?:Mill|Hotel|Hospital|School|Hall|Theatre|House|Cinema|Factory|Works|Brewery|Warehouse|Church|Chapel|Inn|Depot|Baths|Manor|Castle|Prison|Tower|Station)\b/g
    for (const term of body.match(pattern) || []) {
      const name = term.replace(
        /^(?:The |Former |Abandoned |Derelict |Inside |Disused |Vacant |Empty |Old Derelict )+/,
        '',
      )
      if (name.includes(' ') && name.length >= 8) queries.set(name, article)
    }
  }
  const rows = []
  for (const [name, a] of [...queries].slice(0, 5)) {
    try {
      const u =
        'https://photon.komoot.io/api/?' +
        new URLSearchParams({
          q: name,
          bbox: [w, s, e, n].join(','),
          lang: 'en',
          limit: 5,
        })
      const r = await json(u, undefined, 2100)
      const matches = r.features.filter(
        (f) =>
          norm(f.properties.name) === norm(name) &&
          f.properties.countrycode === 'GB' &&
          f.geometry?.type === 'Point' &&
          !['highway', 'place', 'railway'].includes(f.properties.osm_key),
      )
      if (matches.length !== 1) continue
      const f = matches[0],
        [lon, lat] = f.geometry.coordinates
      const type = { W: 'way', R: 'relation', N: 'node' }[f.properties.osm_type]
      if (
        !type ||
        !Number.isSafeInteger(f.properties.osm_id) ||
        lat < s ||
        lat > n ||
        lon < w ||
        lon > e
      )
        continue
      const row = lead(
        type,
        f.properties.osm_id,
        name,
        lat,
        lon,
        a.url,
        clean(a.content).slice(0, 450),
        55,
        'Web mention · location matched by name',
      )
      row.evidence[0].kind = 'web'
      row.evidence[0].title = a.title
      rows.push(row)
    } catch {}
  }
  return rows
}

// For dense footprint scans, keep stronger evidence first and rotate through
// occupied grid cells within each score band instead of relying on provider order.
export function balanced(rows, [s, w, n, e], max = 500) {
  const groups = new Map()
  for (const r of rows) {
    const key =
      Math.min(19, Math.floor(((r.lat - s) / (n - s)) * 20)) * 20 +
      Math.min(19, Math.floor(((r.lon - w) / (e - w)) * 20))
    if (!groups.has(r.score)) groups.set(r.score, new Map())
    const cells = groups.get(r.score)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(r)
  }
  const out = []
  for (const score of [...groups.keys()].sort((a, b) => b - a)) {
    const cells = [...groups.get(score).values()]
    for (let i = 0; out.length < max; i++) {
      const before = out.length
      for (const cell of cells) {
        if (cell[i]) out.push(cell[i])
        if (out.length === max) return out
      }
      if (before === out.length) break
    }
  }
  return out
}
