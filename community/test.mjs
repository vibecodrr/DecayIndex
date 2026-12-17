import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const origin = 'http://127.0.0.1:8759'
function client() {
  let cookie = ''
  return async (action, props = {}, status = 200) => {
    const r = await fetch(origin + '/api', {
      method: 'POST',
      headers: { origin, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ action, ...props }),
    })
    const d = await r.json()
    if (r.headers.has('set-cookie'))
      cookie = r.headers.get('set-cookie').split(';')[0]
    assert.equal(r.status, status, action + ' ' + (d.error || r.status))
    return d
  }
}
const owner = client(),
  a = client(),
  b = client(),
  name = 'a' + randomUUID().slice(0, 8),
  second = 'b' + name
await a('home', {}, 401)
await owner('login', { name: 'vibecodrr', code: process.env.TEST_OWNER })
const { code } = await owner('issue', { label: 'local' })
await a('register', { name, code })
await b('register', { name: second, code }, 403)
const { ticket } = await b('request', { name: second, note: 'Local test only' })
const req = (await owner('admin')).requests.find((x) => x.name === second)
await owner('decision', { id: req.ticket, state: 'approved' })
assert.equal((await b('status', { code: ticket })).state, 'approved')
await b('register', { name: second, code: ticket })
await a('issue', {}, 403)
const priv = (await a('newMap', { title: 'Me', kind: 'private' })).id
await owner('map', { map: priv }, 403)
await b('map', { map: priv }, 403)
const map = (await a('newMap', { title: 'Team', kind: 'shared' })).id
await a('share', { map, name: second })
await b('map', { map }, 403)
await b('accept', { map })
await b('spot', { map, lat: 53.479, lon: -2.24, title: 'Test' })
const pin = (await a('map', { map })).spots[0]
await a('spot', { ...pin, title: 'Updated' })
assert.equal((await b('map', { map })).spots[0].title, 'Updated')
await a('remove', { map, name: second })
await b('map', { map }, 403)
await b('spot', { ...pin, title: 'No' }, 403)
const points = [
  { lat: 53.479, lon: -2.24, title: 'Import test' },
  { lat: 0, lon: 0, title: 'Out of bounds' },
]
await b('import', { map, points }, 403)
assert.equal((await a('import', { map, points })).added, 1)
assert.equal((await a('import', { map, points })).added, 0)
const topic = (await b('post', { title: 'Title', body: 'Topic' })).id
await a('post', { parent: topic, body: 'Reply' })
assert.equal((await b('thread', { id: topic })).length, 2)
await a('deletePost', { id: topic }, 403)
await owner('deletePost', { id: topic })
await owner('block', { name: second, blocked: true })
await b('home', {}, 401)
console.log(
  'Account and map isolation, approvals, editor access, revocation, forum moderation and suspension passed',
)
