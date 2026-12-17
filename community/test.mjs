import assert from 'node:assert/strict'
import { randomUUID, pbkdf2Sync } from 'node:crypto'
const origin = 'http://127.0.0.1:8766'
const proof = (id, password = 'test member password') =>
  pbkdf2Sync(password, 'DecayIndex/v6/' + id, 600000, 32, 'sha256').toString(
    'hex',
  )
function client() {
  let cookie = ''
  const call = async (action, props = {}, status = 200) => {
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
  call.media = (id) =>
    fetch(origin + '/media/' + id, { headers: { cookie } }).then(
      (r) => r.status,
    )
  return call
}
const owner = client(),
  a = client(),
  b = client(),
  name = 'a' + randomUUID().slice(0, 8),
  second = 'b' + name
await a('home', {}, 401)
await owner('login', {
  name: 'vibecodrr',
  proof: proof('vibecodrr', 'local-test-owner-only'),
})
const aa = { name, proof: proof(name) }
await a('apply', { ...aa, note: 'Testing admin approval' })
await a('login', aa, 403)
const { created } = (await owner('admin')).requests.find((x) => x.id === name)
await owner('decision', { name, created: created - 1, state: 'approved' }, 409)
await owner('decision', { name, created, state: 'approved' })
await a('login', aa)
await owner('decision', { name, state: 'approved' }, 409)
const { token } = await a('invite')
assert.equal((await a('invite')).token, token)
const bb = { name: second, proof: proof(second), invite: token }
await b('join', bb)
await b('join', { ...bb, name: 'x' + second }, 403)
await a('invite', {}, 403)
await a('admin', {}, 403)
await owner('rank', { title: 'Test ' + name, color: '#88bb22' })
const rank = (await owner('admin')).ranks.find(
  (r) => r.title === 'Test ' + name,
)
await owner('assign', { name, ranks: ['owner'] }, 400)
await owner('assign', { name, ranks: ['verified', rank.id] })
await a('assign', { name, ranks: ['dev'] }, 403)
const profile = {
  name,
  display: 'Test profile',
  bio: 'UK research',
  region: 'Wales',
  accent: '#22ffbb',
}
await b('updateProfile', profile, 403)
await owner('updateProfile', profile)
assert.equal((await b('profile', { name })).person.display, profile.display)
await a('follow', { name: second, on: true })
assert.equal((await a('profile', { name: second })).followers, 1)
assert.ok((await a('directory')).following.includes(second))
await a('follow', { name: second, on: false })
assert.equal((await a('profile', { name: second })).followers, 0)
const priv = (await a('newMap', { title: 'Me', kind: 'private' })).id
await owner('map', { map: priv }, 403)
await b('map', { map: priv }, 403)
const map = (await a('newMap', { title: 'Team', kind: 'shared' })).id
await a('share', { map, name: second })
await b('map', { map }, 403)
await b('accept', { map })
const photo = Buffer.concat([
  Buffer.from([255, 216, 255]),
  Buffer.alloc(150),
  Buffer.from([255, 217]),
]).toString('base64')
await b('spot', {
  map,
  lat: 53.479,
  lon: -2.24,
  title: 'Test',
  photos: [photo],
})
const pin = (await a('map', { map })).spots[0]
assert.equal(await b.media(pin.photos[0]), 200)
await a('spot', { ...pin, title: 'Updated' })
assert.equal((await b('map', { map })).spots[0].title, 'Updated')
await a('remove', { map, name: second })
await b('map', { map }, 403)
await b('spot', { ...pin, title: 'No' }, 403)
assert.equal(await b.media(pin.photos[0]), 403)
assert.equal(await a.media(pin.photos[0]), 200)
const points = [
  { lat: 53.479, lon: -2.24, title: 'Import test' },
  { lat: 0, lon: 0, title: 'Out of bounds' },
]
await b('import', { map, points }, 403)
assert.equal((await a('import', { map, points })).added, 1)
assert.equal((await a('import', { map, points })).added, 0)
const topic = (
  await b('post', { title: 'Title', body: 'Topic', photos: [photo] })
).id
await a('post', { parent: topic, body: 'Reply', photos: [photo] })
assert.equal((await a('like', { id: topic, on: true })).likes, 1)
assert.equal((await a('like', { id: topic, on: true })).likes, 1)
assert.equal((await b('thread', { id: topic }))[0].likes, 1)
assert.equal((await a('like', { id: topic, on: false })).likes, 0)
const messages = await b('thread', { id: topic })
assert.equal(messages.length, 2)
assert.equal(await a.media(messages[1].photos[0]), 200)
await a('deletePost', { id: topic }, 403)
await owner('deletePost', { id: topic })
assert.equal(await a.media(messages[1].photos[0]), 404)
await owner('block', { name: second, blocked: true })
await b('home', {}, 401)
console.log(
  'Approvals, invitations, ranks, member permissions, profiles, map sharing, photos, imports, replies and suspension passed',
)
