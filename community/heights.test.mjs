import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lookup, liveRows } from './heights.mjs'
import catalogue from './uk-industrial.json' with { type: 'json' }

test('UK catalogue is sorted, dated and contains real supported categories', () => {
  assert.match(catalogue.date, /^\d{4}-\d\d-\d\d$/)
  const counts = {}
  let last = -Infinity
  for (const [lat, lon, k, id, h, name] of catalogue.rows) {
    assert.ok(lat >= last && lat > 4900000 && lat < 6200000)
    assert.ok(lon > -1000000 && lon < 300000)
    last = lat
    assert.ok(catalogue.classes[k] && Number.isSafeInteger(id) && id !== 0)
    assert.ok(Number.isFinite(h) && typeof name === 'string')
    counts[catalogue.classes[k]] = (counts[catalogue.classes[k]] || 0) + 1
  }
  assert.ok(counts.crane > 10 && counts.mast > 100)
  console.log(counts)
})

test('search returns results without providers and respects the bounding box', async () => {
  const area = [53.03, -2.99, 53.93, -1.49]
  const query = () => lookup(53.48, -2.24, area)
  const first = query()
  assert.ok(first.rows.length > 100)
  let previous = 0
  for (const x of first.rows) {
    assert.ok(
      x.lat >= area[0] &&
        x.lat <= area[2] &&
        x.lon >= area[1] &&
        x.lon <= area[3],
    )
    assert.ok(x.distance >= previous)
    previous = x.distance
  }
  let failures = 0
  const response = await liveRows(
    53.48,
    -2.24,
    area,
    () => true,
    async () => {
      failures++
      throw Error('no network')
    },
  )
  assert.equal(failures, 2)
  assert.equal(response.unavailable, true)
  assert.deepEqual(query(), first)
})

test('second provider can return results while excluding restricted tags', async () => {
  let calls = 0
  const r = await liveRows(
    53.48,
    -2.24,
    [53, -3, 54, -2],
    () => true,
    async () => {
      if (!calls++) throw Error('timeout')
      const record = {
        id: 123,
        type: 'node',
        lat: 53.48,
        lon: -2.24,
        tags: { man_made: 'crane' },
      }
      return {
        elements: [
          record,
          { ...record, id: 456, tags: { man_made: 'mast', access: 'private' } },
        ],
      }
    },
  )
  assert.equal(r.rows.length, 1)
  assert.equal(r.rows[0].category, 'cranes')
})

test('elevation and unverified map heights never become heights above ground',async()=>{
  const data=await liveRows(52,0,[51,-1,53,1],()=>true,async()=>({
    elements:[{type:'node',id:1,lat:52,lon:0,tags:{man_made:'mast',height:'610',ele:'610'}},
      {type:'node',id:2,lat:52.1,lon:0,tags:{man_made:'tower',ele:'200'}}]
  }))
  assert.equal(data.rows.length,2)
  assert.ok(data.rows.every(r=>r.height===0&&!/610|200 m/.test(r.info)))
})
