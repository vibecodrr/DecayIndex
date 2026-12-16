export function rank(el) {
  const t = el.tags || {},
    reasons = []
  let score = 0
  function add(points, label) {
    score += points
    reasons.push(label)
  }
  if (
    Object.entries(t).some(
      ([k, v]) => /^abandoned(:|$)/.test(k) && v !== 'no',
    ) ||
    t.building === 'abandoned'
  )
    add(80, 'Mapped as abandoned')
  if (
    t.ruins === 'yes' ||
    t.building === 'ruins' ||
    t.historic === 'ruins' ||
    t['ruins:building']
  )
    add(55, 'Mapped ruins')
  if (t.disused === 'yes' || t['disused:building'] || t.building === 'disused')
    add(48, 'Mapped as disused')
  if (t.vacant === 'yes' || t.shop === 'vacant') add(25, 'Vacancy tag')
  if (/derelict|abandoned|boarded up/i.test(t.description || ''))
    add(30, 'Condition mentioned in description')
  if (
    t.opening_hours ||
    (t.shop && t.shop !== 'vacant') ||
    (t.amenity && t.amenity !== 'closed')
  )
    add(-20, 'Possible active use')
  return {
    id: el.type + '/' + el.id,
    ...el.center,
    t,
    name:
      t.name ||
      t['addr:street'] ||
      (t.building === 'yes' ? 'Mapped' : t.building || 'Former') + ' building',
    score: Math.min(100, Math.max(-20, score)),
    reasons,
  }
}
const headers = { 'Cache-Control': 'no-store' }
const reply = (data, status = 200) => Response.json(data, { status, headers })
export async function authorised(request, env) {
  const raw = request.headers.get('Authorization') || ''
  if (!/^Bearer DI-[a-fA-F0-9]{64}$/.test(raw)) return false
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(raw.slice(7)),
  )
  const digest = Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
  return (await env.KEYS.get(digest)) === 'active'
}
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname
    if (
      request.method !== 'POST' ||
      !['/verify', '/scan', '/rank'].includes(path)
    )
      return reply({ error: 'Unknown route' }, 404)
    if (!(await authorised(request, env)))
      return reply({ error: 'Invalid, expired or revoked key.' }, 401)
    if (path === '/verify') return reply({ ok: true })
    if (path === '/rank') {
      const length = Number(request.headers.get('Content-Length'))
      if (!length || length > 500000)
        return reply({ error: 'Invalid batch size' }, 400)
      const tags = await request.json().catch(() => null)
      if (
        !Array.isArray(tags) ||
        tags.length > 800 ||
        tags.some(
          (t) =>
            !t ||
            typeof t !== 'object' ||
            Object.values(t).some((v) => typeof v !== 'string'),
        )
      )
        return reply({ error: 'Invalid map tags' }, 400)
      return reply({
        scores: tags.map((t) => {
          const { score, reasons } = rank({ tags: t })
          return { score, reasons }
        }),
      })
    }
    if (
      !Number(request.headers.get('Content-Length')) ||
      Number(request.headers.get('Content-Length')) > 256
    )
      return reply({ error: 'Invalid scan size' }, 400)
    const b = await request.json().catch(() => null)
    if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite))
      return reply({ error: 'Invalid area' }, 400)
    const [s, w, n, e] = b
    if (
      s < 49 ||
      w < -9 ||
      n > 61.1 ||
      e > 2 ||
      n <= s ||
      e <= w ||
      n - s > 0.04 ||
      e - w > 0.12 ||
      (n - s) * (e - w) * 12364 * Math.cos((s * Math.PI) / 180) > 4.001
    )
      return reply({ error: 'Choose a smaller UK area.' }, 400)
    const q =
      '[out:json][timeout:10][bbox:' +
      b.join(',') +
      '];(nwr["building"]["building"!="no"];nwr["abandoned:building"];nwr["disused:building"];nwr["ruins:building"];);out center 5001;'
    try {
      const r = await fetch(
        'https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(q),
        {
          signal: AbortSignal.timeout(5000),
          headers: {
            'User-Agent':
              'DecayIndex/0.2 (https://github.com/vibecodrr/DecayIndex)',
          },
        },
      )
      if (r.ok && r.headers.get('Content-Type')?.includes('json')) {
        const data = await r.json()
        if (!data.remark && Array.isArray(data.elements))
          return reply({
            elements: data.elements.map(
              ({ type, id, tags, lat, lon, center }) => ({
                type,
                id,
                tags,
                lat,
                lon,
                center,
              }),
            ),
          })
      }
    } catch {}
    // Only authenticated clients can reach the alternate data sources.
    return reply({ fallback: true })
  },
}
