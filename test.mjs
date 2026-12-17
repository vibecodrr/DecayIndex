import test from 'node:test'
import assert from 'node:assert/strict'
import { inUK, investigate, server } from './server.mjs'

test('UK mainland, NI and islands, excluding Crown Dependencies and Ireland', () => {
  for (const p of [
    [51.5, -0.1],
    [55.95, -3.19],
    [51.48, -3.18],
    [54.6, -5.93],
    [60.15, -1.15],
  ])
    assert.ok(inUK(...p), String(p))
  for (const p of [
    [53.34, -6.26],
    [54.15, -4.48],
    [49.19, -2.1],
    [48.85, 2.35],
  ])
    assert.ok(!inUK(...p), String(p))
})
test('ranking distinguishes disuse from counterevidence', () => {
  const score = (tags) => rank({ tags }).score
  assert.ok(score({ abandoned: 'yes' }) > score({ disused: 'yes' }))
  assert.equal(score({ abandoned: 'no' }), 0)
  assert.ok(
    score({ disused: 'yes', shop: 'books' }) < score({ disused: 'yes' }),
  )
})
test('mocked multimodal request includes sources and keeps credentials separate', async (t) => {
  let received
  t.mock.method(globalThis, 'fetch', async (u, o) => {
    const host = new URL(u).hostname
    if (host === 'graph.mapillary.com')
      return Response.json({
        data: [
          {
            id: 1,
            geometry: { coordinates: [-0.1, 51.5] },
            captured_at: 1700000000000,
            thumb_1024_url: 'https://example.com/view',
          },
        ],
      })
    if (host === 'api.openstreetmap.org')
      return Response.json({
        elements: [
          { timestamp: '2022-01-01', tags: { building: 'industrial' } },
        ],
      })
    if (host === 'nominatim.openstreetmap.org')
      return Response.json({ display_name: 'Test site' })
    if (host === 'api.tavily.com')
      return Response.json({
        results: [
          {
            title: 'Planning',
            url: 'https://example.org',
            content: 'Test record',
          },
        ],
      })
    if (host === 'generativelanguage.googleapis.com') {
      received = JSON.parse(o.body)
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    verdict: 'Unknown',
                    summary: 'Limited evidence.',
                  }),
                },
              ],
            },
          },
        ],
      })
    }
    return new Response('image', { headers: { 'Content-Type': 'image/jpeg' } })
  })
  const r = await investigate(
    { id: 'way/12', lat: 51.5, lon: -0.1, t: {} },
    { mapillary: 'secret1', tavily: 'secret2', gemini: 'secret3' },
    '/9j/AA==',
  )
  assert.equal(r.ai?.verdict, 'Unknown')
  assert.equal(received.contents[0].parts.filter((p) => p.inlineData).length, 3)
  assert.match(JSON.stringify(received), /Test record/)
  assert.doesNotMatch(JSON.stringify(received), /secret/)
  assert.equal(r.edits.length, 1)
})
test('reject cross-origin requests, non-UK scans, oversize areas and private files', async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  try {
    const post = (bounds, source = origin) =>
      fetch(origin + '/scan', {
        method: 'POST',
        headers: { origin: source, 'Content-Type': 'application/json' },
        body: JSON.stringify({ bounds }),
      })
    assert.equal(
      (await post([51.5, -0.1, 51.502, -0.099], 'https://example.org')).status,
      400,
    )
    assert.match(
      await (await post([48.85, 2.35, 48.851, 2.351])).text(),
      /UK land/,
    )
    assert.match(
      await (await post([51.45, -0.15, 51.55, -0.05])).text(),
      /Select up to/,
    )
    assert.equal((await fetch(origin + '/.env')).status, 400)
  } finally {
    server.close()
  }
})
import worker, { rank } from './worker.mjs'
import { scan } from './server.mjs'
import { createHash } from 'node:crypto'
const token = 'DI-' + '1'.repeat(64)
test('worker enforces key membership, revocation, region and method', async () => {
  const keys = new Map()
  const env = { KEYS: keys }
  const request = (path, body) =>
    worker.fetch(
      new Request('https://example.org/' + path, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'content-length': String(body.length),
        },
        body,
      }),
      env,
    )
  assert.equal((await request('scan', '[]')).status, 401)
  keys.set(createHash('sha256').update(token).digest('hex'), 'active')
  assert.equal((await request('verify', '{}')).status, 200)
  assert.equal((await request('scan', '[1,2,3,4]')).status, 400)
  assert.equal((await request('issue', '{}')).status, 404)
  assert.equal(
    (await (await request('rank', '[{"disused":"yes"}]')).json()).scores[0]
      .score,
    48,
  )
  keys.clear()
  assert.equal((await request('rank', '[]')).status, 401)
  assert.equal((await request('verify', '{}')).status, 401)
})
test('scan fails closed when key is invalid or hosting is offline', async (t) => {
  const bounds = [51.506, -0.101, 51.509, -0.097]
  let count = 0
  t.mock.method(globalThis, 'fetch', async (url) => {
    count++
    assert.match(url, /workers\.dev\/scan$/)
    if (count === 1) return new Response(null, { status: 401 })
    throw Error('offline')
  })
  await assert.rejects(scan(bounds, token), /revoked/)
  await assert.rejects(scan(bounds, token), /access service/)
  assert.equal(count, 2)
})
test('authorised large scan uses outline tiles if the primary providers fail', async (t) => {
  const bounds = [53.475, -2.233, 53.484, -2.218]
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.includes('workers.dev')) return Response.json({ fallback: true })
    assert.ok(!opts.headers.Authorization)
    if (url.includes('overpass')) return new Response(null, { status: 503 })
    if (url.endsWith('/planet'))
      return Response.json({
        tiles: ['https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf'],
      })
    return new Response(new Uint8Array())
  })
  const r = await scan(bounds, token)
  assert.equal(r.source, 'OpenFreeMap')
  assert.ok(r.footprints)
})

import {
  camera,
  spread,
  metres,
  discover,
  locateArticles,
  matchArticles,
  mergeSites,
} from './discovery.mjs'
test('spatial shortlist keeps the strongest lead and spreads equally scored checks', () => {
  const base = { lat: 53.48, lon: -2.24, score: 55 }
  const candidates = [
    base,
    { ...base, lon: -2.2401 },
    { ...base, lat: 53.485 },
    { ...base, lat: 53.51 },
  ]
  const chosen = spread(candidates, 350)
  assert.equal(chosen.length, 3)
  assert.equal(chosen[0], base)
  assert.equal(chosen[1].lat, 53.51)
  for (const a of chosen)
    for (const b of chosen) if (a !== b) assert.ok(metres(a, b) >= 350)
})
test('camera heading distinguishes opposite sides and wraps through north', () => {
  const image = {
    geometry: { coordinates: [-2.2, 53.48] },
    captured_at: Date.now(),
  }
  assert.equal(camera({ ...image, compass_angle: 359 }, 53.4802, -2.2).angle, 1)
  assert.equal(
    camera({ ...image, compass_angle: 180 }, 53.4802, -2.2).angle,
    180,
  )
  assert.equal(camera(image, 53.4802, -2.2).angle, null)
})
test('web search adds exact bounded names, refuses ambiguous results and discounts reuse', async () => {
  const articles = [
    {
      title: 'Plans for derelict Example Mill',
      content: 'The building is disused',
      url: 'https://example.org/news',
    },
  ]
  const place = {
    geometry: { type: 'Point', coordinates: [-2.2, 53.48] },
    properties: {
      name: 'Example Mill',
      countrycode: 'GB',
      osm_key: 'building',
      osm_type: 'W',
      osm_id: 12,
    },
  }
  const bounds = [53.44, -2.3, 53.5, -2.1]
  const run = (features) =>
    locateArticles(articles, bounds, async () => ({ features }))
  const rows = await run([place])
  assert.equal(rows[0].id, 'way/12')
  assert.deepEqual(await run([place, place]), [])
  assert.deepEqual(
    await run([
      { ...place, geometry: { type: 'Point', coordinates: [0, 51] } },
    ]),
    [],
  )
  matchArticles(rows, [
    {
      ...articles[0],
      content: 'Example Mill was abandoned but reopened last year.',
      url: 'https://example.com/reopened',
    },
  ])
  assert.equal(rows[0].score, 20)
})
test('online discovery survives map downtime without inventing buildings, dates or pins', async () => {
  const json = async (u) => {
    const url = new URL(u)
    if (!url.host.includes('commons.')) throw Error('busy')
    if (url.searchParams.has('list'))
      return {
        query: { search: [{ title: 'File:Derelict mill.jpg', pageid: 42 }] },
      }
    return {
      query: {
        pages: {
          42: {
            coordinates: [{ lat: 53.48, lon: -2.2 }],
            fullurl: 'https://commons.wikimedia.org/example',
            imageinfo: [
              { extmetadata: { DateTimeOriginal: { value: '2024-06-01' } } },
            ],
          },
        },
      },
    }
  }
  const found = await discover([53.44, -2.3, 53.5, -2.1], {
    json,
    inUK,
    score: async () => {},
  })
  assert.equal(found.rows.length, 1)
  assert.equal(found.rows[0].year, '2024')
  assert.equal(found.rows[0].name, 'Derelict mill')
  assert.ok(found.status.some((x) => x.error))
  await assert.rejects(
    discover([48, 2, 48.05, 2.05], { json, inUK }),
    /UK area/,
  )
})
import { balanced } from './discovery.mjs'
test('dense building results rotate through cells and retain strong map signals', () => {
  const cluster = Array.from({ length: 550 }, (_, id) => ({
    id,
    score: 0,
    lat: 52,
    lon: -1.99,
  }))
  const remote = { id: 900, lat: 52.09, lon: -1.91, score: 0 }
  const strong = { ...cluster[0], score: 80 }
  const rows = balanced([...cluster, remote, strong], [52, -2, 52.1, -1.9], 500)
  assert.equal(rows.length, 500)
  assert.equal(rows[0], strong)
  assert.ok(rows.slice(0, 3).includes(remote))
})

import { classify, plan, inspect, sample } from './visual.mjs'
test('visual flags need multiple distinct clues or major damage and a clear inactive view', () => {
  const v = {
    clear: true,
    active: false,
    summary: 'Visible on the left',
    signs: ['boarded windows', 'vegetation intrusion'],
  }
  assert.ok(classify(v).flagged)
  assert.ok(classify({ ...v, signs: ['roof damage'] }).flagged)
  assert.ok(!classify({ ...v, clear: false }).flagged)
  assert.ok(!classify({ ...v, active: true }).flagged)
  assert.ok(
    !classify({ ...v, signs: ['broken windows', 'broken windows', 'grass'] })
      .flagged,
  )
  assert.throws(() => classify({ signs: [] }))
})
test('visual discovery excludes known captions, keeps text out of Gemini and checks each view only once', async () => {
  const bounds = [53.47, -2.25, 53.49, -2.21],
    keys = { gemini: 'not-a-live-key' }
  let inference = 0
  const json = async (u, o) => {
    if (u.startsWith('https://commons.wikimedia.org/')) {
      const page = (title) => ({
        title,
        pageid: title.includes('Derelict') ? 9 : 8,
        coordinates: [{ lat: 53.48, lon: -2.23 }],
        imageinfo: [
          {
            mime: 'image/jpeg',
            thumburl: 'https://upload.wikimedia.org/test.jpg',
            descriptionurl: 'https://commons.wikimedia.org/wiki/Test',
          },
        ],
      })
      return {
        query: {
          pages: {
            8: page('File:Example Mill.jpg'),
            9: page('File:Derelict house.jpg'),
          },
        },
      }
    }
    assert.match(u, /^https:\/\/generativelanguage.googleapis.com\//)
    assert.ok(!o.body.includes('Example Mill'))
    assert.ok(!o.body.includes('53.48'))
    assert.equal(o.headers['x-goog-api-key'], keys.gemini)
    inference++
    return {
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  clear: true,
                  active: false,
                  signs: ['roof damage'],
                  summary: 'Missing roof sections',
                }),
              },
            ],
          },
        },
      ],
    }
  }
  const inputs = {
    json,
    inUK,
    photo: async () => ({
      label: 'Commons',
      data: 'AQ==',
      mimeType: 'image/jpeg',
    }),
  }
  const p = await plan({ bounds, count: 3 }, keys, inputs)
  assert.equal(p.total, 1)
  const check = { id: p.id, index: 0 }
  const { row } = await inspect(check, keys, inputs)
  assert.equal(row.id, 'commons/8')
  assert.ok(row.visual.flagged)
  await assert.rejects(inspect(check, keys, inputs), /already checked/)
  assert.equal(inference, 1)
  const next = await plan({ bounds, count: 3, exclude: [row.id] }, keys, inputs)
  assert.equal(next.selected.length, 0)
  await assert.rejects(plan({ bounds, count: 200 }, keys, inputs))
})
test('preview uses no Gemini credits even if a key becomes available mid-scan', async () => {
  const keys = { mapillary: 'mock-token' }
  const inputs = {
    inUK,
    json: async (url) => {
      if (url.includes('mapillary.com'))
        return {
          data: [
            {
              id: '91',
              geometry: { coordinates: [-2.23, 53.48] },
              thumb_1024_url: 'https://example.com/image',
              captured_at: 1700000000000,
            },
          ],
        }
      if (url.includes('commons.wikimedia')) return {}
      throw Error('Unexpected AI call')
    },
    photo: async () => ({
      label: 'Mapillary',
      mimeType: 'image/jpeg',
      data: 'AQ==',
    }),
  }
  const p = await plan(
    { bounds: [53.47, -2.25, 53.49, -2.21], count: 3 },
    keys,
    inputs,
  )
  const check = await inspect(
    { id: p.id, index: 0 },
    { ...keys, gemini: 'unused' },
    inputs,
  )
  assert.equal(check.row.visual.status, 'Photo only')
})
test('photo sampling avoids adjacent camera positions', () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({
    lat: 53.48,
    lon: -2.25 + (i < 38 ? i / 100000 : 0.02 + (i - 38) / 100),
    id: String(i),
    priority: 1,
  }))
  const picks = sample(rows, [53.47, -2.25, 53.49, -2.21], 6)
  assert.equal(picks.length, 3)
})

import { headlines, searchName } from './news.mjs'
test('News headlines require valid dates and Google News links and deduplicate syndication', () => {
  const item = (url, date, title) =>
    '<item><title>' +
    title +
    '</title><link>' +
    url +
    '</link><pubDate>' +
    date +
    '</pubDate></item>'
  const url = 'https://news.google.com/rss/articles/123'
  const rows = headlines(
    '<rss>' +
      item(url, '2025-01-04', 'Mill &amp; Works - Daily') +
      item(url, '2025-01-04', 'Mill &amp; Works - Times') +
      item('javascript:alert(1)', '2024-04-01', 'unsafe') +
      item(url, 'invalid', 'unknown date') +
      '</rss>',
  )
  assert.deepEqual(
    rows.map((r) => r.title),
    ['2025-01-04 · Mill & Works - Daily'],
  )
  assert.throws(() => headlines('<html>error</html>'))
})
test('Caption queries prefer specific street and building names', () => {
  assert.equal(
    searchName('The abandoned pub The Jolly Miller, 162 Fernclough Rd'),
    'The Jolly Miller',
  )
  assert.equal(
    searchName('Derelict building by Shudehill Tram Station'),
    'Shudehill Tram Station',
  )
  assert.equal(searchName('Abandoned pub'), '')
})

import { areaSearch } from './server.mjs'
test('Tavily community queries require opt-in and survive a news outage', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const host = new URL(url).hostname
    if (host === 'nominatim.openstreetmap.org')
      return Response.json({ address: { city: 'Manchester' } })
    if (host === 'api.tavily.com') {
      calls.push(JSON.parse(opts.body))
      return Response.json({
        results: [{ title: 'Mill', url: 'https://example.org' }],
      })
    }
    throw Error('Unavailable')
  })
  const b = [53.45, -2.25, 53.47, -2.23]
  await areaSearch(b, 'test', false)
  assert.equal(calls.length, 1)
  const result = await areaSearch(b, 'test', true)
  assert.equal(calls.length, 3)
  assert.ok(calls[2].include_domains.includes('reddit.com'))
  assert.equal(result.feeds[2].items.length, 1)
})

import { prioritise } from './discovery.mjs'
test('fresh single-source leads get priority and previous checks suppress nearby duplicates', () => {
  const rows = ['wiki/2', 'commons/1', 'commons/3', 'commons/4'].map(
    (id, i) => ({
      id,
      name: 'Example Mill',
      lat: 53 + [0, 0.01, 0.0101, 0.02][i],
      lon: -2,
      score: i ? 65 : 99,
      evidence: [{ kind: id.split('/')[0] }],
    }),
  )
  prioritise(rows, ['commons/1'])
  assert.equal(rows[0].lowProfile, false)
  assert.equal(rows[2].reviewedBefore, true)
  assert.equal(rows[3].reviewedBefore, false)
  assert.ok(rows[3].priority > rows[0].priority)
  assert.equal(rows[3].score, 65)
})

import { makePlan, googleLookup, evaluate, queryFor } from './deep.mjs'
test('deep inventory preserves every returned row, even beyond the quick map cap', async (t) => {
  const elements = Array.from({ length: 620 }, (_, i) => ({
    id: i + 1,
    type: 'way',
    center: { lat: 53.48, lon: -2.23 },
    tags: {
      building: 'yes',
      'addr:housenumber': String(i + 1),
      'addr:street': 'Mill Road',
    },
  }))
  t.mock.method(globalThis, 'fetch', async (u) =>
    u.endsWith('/scan')
      ? Response.json({ elements })
      : Response.json({ scores: [{ score: 0, reasons: [] }] }),
  )
  const inventory = await scan([53.479, -2.231, 53.481, -2.229], token, [])
  assert.equal(inventory.rows.length, 620)
  assert.equal(makePlan(inventory.rows, 'Manchester').length, 620)
})
test('deep plan groups street contexts without manufacturing exact addresses', () => {
  const rows = [
    { t: { name: 'Former Brewery' } },
    { t: { 'addr:housenumber': '4', 'addr:street': 'Mill Lane' } },
    { t: {} },
    { t: {} },
    { t: {}, lat: 53.6 },
  ].map((x) => ({ lat: 53.5, lon: -2.2, ...x }))
  const plan = makePlan(rows, 'Manchester', [
    [
      'Mill Lane',
      [
        [-2.21, 53.5002],
        [-2.19, 53.5002],
      ],
    ],
  ])
  assert.deepEqual(
    rows.map((r) => r.scope),
    ['name', 'address', 'street', 'street', 'unresolved'],
  )
  assert.equal(plan.length, 3)
  assert.equal(plan[2].count, 2)
  assert.equal(rows[2].t['addr:street'], undefined)
  assert.match(queryFor(plan[1], 1), /history/)
  assert.match(queryFor(plan[1], 0), /derelict/)
})
test('deep evidence excludes address collisions, wrong towns and unsafe links and surfaces reuse', () => {
  const task = { scope: 'address', label: '4 Mill Lane', town: 'Manchester' }
  const hits = [
    'Manchester derelict 14 Mill Lane',
    'Leeds derelict 4 Mill Lane',
    'Manchester 4 Mill Lane left empty',
    'Manchester 4 Mill Lane reopened',
    'Manchester 4 Mill Lane history',
    'Manchester 4 Mill Lane: abandoned plans',
  ].map((title, i) => ({ title, link: 'https://example.org/' + i }))
  const evidence = evaluate(task, [
    ...hits,
    ...hits,
    { link: 'javascript:alert(1)', title: hits[2].title },
  ])
  assert.deepEqual(
    evidence.map((e) => e.kind),
    [
      'Possible reuse or demolition',
      'Disuse mention',
      'History or plans',
      'Name match',
    ],
  )
  assert.deepEqual(
    [
      ...new Set(
        evaluate({ ...task, scope: 'street', label: 'Mill Lane' }, hits).map(
          (x) => x.kind,
        ),
      ),
    ],
    ['Street context'],
  )
})
test('deep lookup submits only a UK search and stops on quota or missing credentials', async () => {
  const t = { scope: 'name', label: 'Green Mill', town: 'Manchester' }
  const result = await googleLookup(t, 0, 'private', async (url, o) => {
    assert.equal(url, 'https://google.serper.dev/search')
    assert.equal(o.headers['X-API-KEY'], 'private')
    assert.equal(JSON.parse(o.body).gl, 'gb')
    assert.doesNotMatch(o.body, /private/)
    return Response.json({
      organic: [
        {
          link: 'https://example.org/',
          title: 'Manchester Green Mill stands derelict',
        },
      ],
    })
  })
  assert.equal(result.evidence[0].kind, 'Disuse mention')
  await assert.rejects(
    googleLookup(t, 1, 'secret', async () => {
      throw Error('429')
    }),
    /limit/,
  )
  await assert.rejects(googleLookup(t, 0, null), /Serper key/)
})
