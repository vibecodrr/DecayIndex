import test from 'node:test'
import assert from 'node:assert/strict'
import { rank, inUK, investigate, server } from './server.mjs'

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
