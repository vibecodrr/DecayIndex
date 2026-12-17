// A road inferred from proximity must never become a building address.
export function nearestStreet(x, roads) {
  const scale = 111320 * Math.cos((x.lat * Math.PI) / 180)
  let best = 65 ** 2,
    street = ''
  for (const [name, line] of roads) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = line[i - 1],
        [c, d] = line[i]
      const u = (a - x.lon) * scale,
        v = (b - x.lat) * 111320
      const dx = (c - a) * scale,
        dy = (d - b) * 111320
      const t = Math.max(
        0,
        Math.min(1, -(u * dx + v * dy) / (dx * dx + dy * dy || 1)),
      )
      const distance = (u + t * dx) ** 2 + (v + t * dy) ** 2
      if (distance < best) {
        best = distance
        street = name
      }
    }
  }
  return street
}
const normal = (s) =>
  String(s || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const contains = (s, v) =>
  !!v && (' ' + normal(s) + ' ').includes(' ' + normal(v) + ' ')
const clean = (s) =>
  String(s || '')
    .replace(/["\r\n]/g, ' ')
    .trim()
    .slice(0, 110)
export function makePlan(rows, place, roads = []) {
  const tasks = [],
    index = new Map()
  for (const x of rows) {
    const t = x.t
    const road = clean(t['addr:street'])
    const number = clean(t['addr:housenumber'])
    const address = number && road ? number + ' ' + road : ''
    const name = clean(t.name || t['addr:housename'] || t.old_name)
    const usable =
      name &&
      normal(name).length >= 5 &&
      !/^(?:unknown|unnamed|building|garage|warehouse|church|school|industrial|shops?|disused|derelict|ruins|house|the pub)$/i.test(
        name,
      )
    const specific = usable && (name.includes(' ') || road)
    const street =
      road || (!address && !specific ? nearestStreet(x, roads) : '')
    const label = address || (specific ? name : street)
    const town = clean(t['addr:city'] || place)
    x.locality = town
    if (!label || !town) {
      x.scope = 'unresolved'
      continue
    }
    const scope = address ? 'address' : specific ? 'name' : 'street'
    const key = JSON.stringify([
      scope,
      normal(label),
      normal(town),
      scope === 'name' ? normal(road) : '',
    ])
    if (!index.has(key)) {
      index.set(key, tasks.length)
      tasks.push({
        label,
        town,
        scope,
        road,
        alias: address && usable ? name : '',
        count: 0,
      })
    }
    x.task = index.get(key)
    x.scope = scope
    x.searchName = label
    tasks[x.task].count++
  }
  return tasks
}
export function queryFor(task, pass) {
  const { label, town, road, scope, alias } = task
  const subject =
    scope === 'address' && alias
      ? '("' + clean(label) + '" OR "' + clean(alias) + '")'
      : '"' + clean(label) + '"'
  const identity = subject + ' "' + clean(town) + '" UK'
  if (pass === 0)
    return (
      identity +
      ' (derelict OR abandoned OR disused OR vacant OR "boarded up" OR "standing empty")'
    )
  return (
    identity +
    ' ' +
    clean(scope === 'name' ? road : '') +
    ' (history OR former OR planning OR demolition OR reopened OR redevelopment OR converted)'
  )
}
const disuse =
  /\b(derelict|abandoned|disused|boarded[ -]up|long[ -]term vacant|standing empty|vacant (?:property|premises|building|factory)|left empty|fell into disrepair)\b/i
const reuse =
  /\b(demolished|razed|re-?opened|now (?:a|home to|houses|open)|converted into|redeveloped|restored|occupied|back in use|refurbished|rebuilt|replaced by)\b/i
const history =
  /\b(history|heritage|listed building|formerly|former|constructed|built|planning|redevelopment|demolition|refurbishment|closed|vacant|conversion|closure)\b/i
export function evaluate(task, results) {
  const evidence = [],
    seen = new Set()
  for (const item of results) {
    const title = String(item.title || '').slice(0, 220),
      text = String(item.snippet || '').slice(0, 550)
    const url = item.link
    if (
      typeof url !== 'string' ||
      !/^https?:\/\/[^/\s]+/i.test(url) ||
      seen.has(url)
    )
      continue
    const full = title + ' ' + text
    const target = contains(full, task.label)
      ? task.label
      : task.alias && contains(full, task.alias) && contains(full, task.road)
        ? task.alias
        : null
    if (!target || !contains(full, task.town)) continue
    if (task.scope === 'name' && task.road && !contains(full, task.road))
      continue
    if (task.scope === 'name' && !task.road && !task.label.includes(' '))
      continue
    if (
      task.scope === 'address' &&
      target === task.label &&
      /\d+[-–/]\s*$/.test(
        full.slice(0, full.toLowerCase().indexOf(target.toLowerCase())),
      )
    )
      continue
    const relevant = full
      .split(/(?:[.!?]\s+|…|\n)/)
      .filter((part) => contains(part, target))
      .join(' ')
    const negative =
      reuse.test(full) ||
      /\b(not|never|no longer) (?:derelict|abandoned|disused|vacant|empty)\b/i.test(
        full,
      )
    const positive =
      disuse.test(relevant) &&
      !/\b(abandoned (plans?|cars?|vehicles?|projects?|bikes?|dogs?|cats?|bids?|proposals?)|abandoned (?:at|near|outside)|derelict (?:land|site)|(?:near|next to) (?:a |an )?(?:derelict|abandoned)|plans? (?:were )?abandoned|formerly (?:derelict|abandoned)|once (?:derelict|abandoned))\b/i.test(
        relevant,
      )
    const kind =
      task.scope === 'street'
        ? 'Street context'
        : negative
          ? 'Possible reuse or demolition'
          : positive
            ? 'Disuse mention'
            : history.test(full)
              ? 'History or plans'
              : 'Name match'
    if (
      kind === 'Street context' &&
      !disuse.test(full) &&
      !history.test(full) &&
      !negative
    )
      continue
    seen.add(url)
    evidence.push({
      url,
      title,
      kind,
      text: [item.date, title, text].filter(Boolean).join(' · '),
    })
  }
  const order = [
    'Possible reuse or demolition',
    'Disuse mention',
    'History or plans',
    'Street context',
    'Name match',
  ]
  return evidence
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
    .slice(0, 5)
}
export async function googleLookup(task, pass, key, request) {
  if (!key) throw Error('Add a Serper key in Settings to run Google searches.')
  if (
    !task ||
    !['address', 'name', 'street'].includes(task.scope) ||
    ![0, 1].includes(pass) ||
    !task.label ||
    !task.town
  )
    throw Error('Invalid search target')
  const q = queryFor(task, pass)
  let res
  try {
    res = await request(
      'https://google.serper.dev/search',
      {
        method: 'POST',
        headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
        redirect: 'error',
        body: JSON.stringify({ q, gl: 'gb', hl: 'en', num: 10 }),
      },
      30000,
    )
  } catch (e) {
    throw Error(
      /401|403/.test(e.message)
        ? 'Serper rejected the key. Check Settings and credits.'
        : /429|402/.test(e.message)
          ? 'Serper limit reached. Check credits or resume later.'
          : 'Google search failed. Check your connection and resume.',
    )
  }
  const body = await res.json()
  if (!Array.isArray(body.organic))
    throw Error('Missing search results. Check Serper and resume.')
  return {
    evidence: evaluate(task, body.organic),
    date: new Date().toISOString().slice(0, 10),
  }
}
