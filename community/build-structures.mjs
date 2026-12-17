// Usage: node community/build-structures.mjs uk.osm.pbf YYYY-MM-DD [expected bytes]
// Reads a Geofabrik UK dense-node PBF. No user metadata is retained.
import fs from 'node:fs'
import { inflateSync } from 'node:zlib'
import Pbf from 'pbf'
import { setTimeout as pause } from 'node:timers/promises'
const [path, date, bytes] = process.argv.slice(2)
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Supply source date')
const fd = fs.openSync(path, 'r'),
  size = Number(bytes) || fs.fstatSync(fd).size
const rows = [],
  ways = new Map()
let pos = 0,
  seen = 0
async function take(n) {
  if (n < 1 || n > 33554432) throw Error('Invalid blob length')
  const b = Buffer.allocUnsafe(n)
  let done = 0
  while (done < n) {
    const read = fs.readSync(fd, b, done, n - done, pos)
    if (!read) {
      if (!bytes) throw Error('Unexpected end')
      await pause(1000)
      continue
    }
    done += read
    pos += read
  }
  return b
}
const classes = [
  'crane',
  'mast',
  'tower',
  'chimney',
  'water_tower',
  'silo',
  'cooling_tower',
  'communication_tower',
]
function classify(t) {
  if (
    !classes.includes(t.man_made) ||
    ['private', 'no', 'military', 'restricted'].includes(t.access) ||
    t.military ||
    t.demolished === 'yes'
  )
    return
  const kind = t['tower:type']
  if (
    t.man_made === 'tower' &&
    ![
      'communication',
      'radio',
      'broadcasting',
      'industrial',
      'transmission',
      'telecommunication',
      'radar',
    ].includes(kind)
  )
    return
  return t.man_made === 'tower' && kind !== 'industrial'
    ? 'communication_tower'
    : t.man_made
}
function emit(id, lat, lon, t, kind) {
  const h = parseFloat(t.height)
  rows.push([
    Math.round(lat / 100),
    Math.round(lon / 100),
    classes.indexOf(kind),
    id,
    Number.isFinite(h) && h > 0 && h < 1000 ? Math.round(h) : 0,
    (t.name || '').slice(0, 80),
  ])
}
function dense(b, strings, refs) {
  const packed = {}
  new Pbf(b).readFields((k, _, p) => {
    if ([1, 8, 9, 10].includes(k)) packed[k] = new Pbf(p.readBytes())
  }, null)
  const { 1: ids, 8: ys, 9: xs, 10: kv } = packed
  if (!refs && !kv) return
  let id = 0,
    y = 0,
    x = 0
  while (ids.pos < ids.length) {
    id += ids.readSVarint()
    x += xs.readSVarint()
    y += ys.readSVarint()
    if (refs) {
      const records = ways.get(id)
      if (records) {
        for (const [wid, t, kind] of records) emit(-wid, y, x, t, kind)
        ways.delete(id)
      }
      continue
    }
    let k = kv.readVarint()
    if (!k) continue
    const t = Object.create(null)
    while (k) {
      t[strings[k]] = strings[kv.readVarint()]
      k = kv.readVarint()
    }
    const kind = classify(t)
    if (kind) emit(id, y, x, t, kind)
  }
}
function way(b, strings) {
  let id, keys, vals, node
  new Pbf(b).readFields((k, _, p) => {
    if (k === 1) id = p.readVarint()
    if (k === 2) keys = p.readPackedVarint()
    if (k === 3) vals = p.readPackedVarint()
    if (k === 8) node = new Pbf(p.readBytes()).readSVarint()
  }, null)
  if (!node || !keys) return
  const t = Object.create(null)
  for (let i = 0; i < keys.length; i++) t[strings[keys[i]]] = strings[vals[i]]
  const kind = classify(t)
  if (kind) {
    if (!ways.has(node)) ways.set(node, [])
    ways.get(node).push([id, t, kind])
  }
}
async function pass(refs) {
  pos = 0
  while (pos < size) {
    const header = await take((await take(4)).readUInt32BE())
    let type, n
    new Pbf(header).readFields((k, _, p) => {
      if (k === 1) type = p.readString()
      if (k === 3) n = p.readVarint()
    }, null)
    const blob = await take(n)
    if (type !== 'OSMData') continue
    let data
    new Pbf(blob).readFields((k, _, p) => {
      if (k === 1) data = p.readBytes()
      if (k === 3) data = inflateSync(p.readBytes())
    }, null)
    if (!refs && !data.includes('man_made')) continue
    let strings = [],
      stop = false
    new Pbf(data).readFields((k, _, p) => {
      if (k === 17 && p.readVarint() !== 100)
        throw Error('Unexpected granularity')
      if (k === 1 && !refs)
        new Pbf(p.readBytes()).readFields((i, _, r) => {
          if (i === 1) strings.push(r.readString())
        }, null)
      if (k === 2)
        new Pbf(p.readBytes()).readFields((i, _, r) => {
          if (i === 2) dense(r.readBytes(), strings, refs)
          if (i === 3) {
            if (refs) stop = true
            else way(r.readBytes(), strings)
          }
        }, null)
    }, null)
    if (stop || (refs && !ways.size)) break
    if (pos > seen + 250000000) {
      console.log(pos, rows.length, ways.size)
      seen = pos
    }
  }
}
await pass(false)
console.log('Nodes', rows.length, 'Way references', ways.size)
if (ways.size) await pass(true)
fs.closeSync(fd)
rows.sort((a, b) => a[0] - b[0] || a[1] - b[1])
if (rows.length < 100) throw Error('Insufficient coverage')
fs.writeFileSync(
  new URL('./uk-industrial.json', import.meta.url),
  '{"date":"' +
    date +
    '","classes":' +
    JSON.stringify(classes) +
    ',"rows":[\n' +
    rows.map((x) => JSON.stringify(x)).join(',\n') +
    '\n]}\n',
)
console.log('Indexed', rows.length, 'Missing way references', ways.size)
