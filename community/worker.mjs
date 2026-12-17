import { DurableObject } from 'cloudflare:workers'
import { discover } from '../discovery.mjs'
import { rank } from '../worker.mjs'
import { news } from '../news.mjs'
import outline from '../uk.json'
const land = outline.map(([ring]) => {
  const xs = ring.map((p) => p[0]),
    ys = ring.map((p) => p[1])
  return {
    ring,
    w: Math.min(...xs),
    e: Math.max(...xs),
    s: Math.min(...ys),
    n: Math.max(...ys),
  }
})
function inUK(y, x) {
  return (
    Number.isFinite(y) &&
    Number.isFinite(x) &&
    land.some(({ ring, w, e, s, n }) => {
      if (x < w || x > e || y < s || y > n) return false
      let inside = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a, b] = ring[i],
          [c, d] = ring[j]
        if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a)
          inside = !inside
      }
      return inside
    })
  )
}
const random = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
const digest = async (s) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)),
    ),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('')
const day = 86400000
const ok = (value, msg = 'Access denied', status = 403) => {
  if (!value) throw Object.assign(Error(msg), { status })
}
const str = (v, max, min = 1) => {
  ok(
    typeof v === 'string' && v.trim().length >= min && v.trim().length <= max,
    'Check the field lengths',
    400,
  )
  return v.trim()
}
const handle = (v) => {
  const s = str(v, 24, 3).toLowerCase()
  ok(
    /^[a-z0-9_-]+$/.test(s),
    'Use letters, numbers, hyphens or underscores',
    400,
  )
  return s
}
const reply = (data, status = 200, cookie) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...(cookie !== undefined
        ? {
            'Set-Cookie':
              '__Host-di=' +
              cookie +
              '; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=' +
              (cookie ? 2592000 : 0),
          }
        : {}),
    },
  })
async function remote(url, opts, time = 9500) {
  const r = await fetch(url, {
    ...opts,
    headers: {
      'User-Agent': 'DecayIndexCommunity/1.0 (https://decayindex.co.uk)',
      ...opts?.headers,
    },
    signal: AbortSignal.timeout(time),
  })
  ok(r.ok, 'Source unavailable', 503)
  return r
}
const json = async (...args) => (await remote(...args)).json()
async function search(p) {
  if (p.action === 'place') {
    const data = await json(
      'https://nominatim.openstreetmap.org/search?format=json&countrycodes=gb&limit=5&q=' +
        encodeURIComponent(str(p.query, 130)),
    )
    return data.map((x) => ({ name: x.display_name, lat: +x.lat, lon: +x.lon }))
  }
  const { lat, lon } = p
  ok(inUK(lat, lon), 'Move the map centre onto UK land', 400)
  const r = p.km === 2 ? 1 : p.km === 10 ? 5 : 2.5,
    dy = r / 111.32,
    dx = dy / Math.cos((lat * Math.PI) / 180),
    b = [lat - dy, lon - dx, lat + dy, lon + dx]
  if (p.action === 'heights') {
    const q =
      '[out:json][timeout:9][bbox:' +
      b.join(',') +
      '];(nwr["tourism"="viewpoint"];nwr["tower:type"="observation"]["access"~"^(yes|permissive|customers)$"];nwr["man_made"~"^(crane|tower|mast)$"]["tourism"="attraction"]["access"~"^(yes|customers)$"];);out center 150;'
    for (const host of ['overpass-api.de', 'overpass.private.coffee']) {
      try {
        const res = await json(
          'https://' + host + '/api/interpreter?data=' + encodeURIComponent(q),
          undefined,
          5000,
        )
        if (!res.elements || res.remark) continue
        return res.elements
          .filter(
            (x) =>
              !['private', 'no', 'restricted', 'military'].includes(
                x.tags.access,
              ) && inUK((x.center || x).lat, (x.center || x).lon),
          )
          .map((x) => ({
            name: x.tags.name || 'Viewpoint',
            lat: (x.center || x).lat,
            lon: (x.center || x).lon,
            info: [
              x.tags.ele ? x.tags.ele + ' m elevation' : '',
              x.tags.access || 'Check public access',
            ]
              .filter(Boolean)
              .join(' · '),
            url: 'https://www.openstreetmap.org/' + x.type + '/' + x.id,
          }))
      } catch {}
    }
    throw Object.assign(
      Error(
        'Viewpoint data is temporarily unavailable. Try the visitor directory.',
      ),
      { status: 503 },
    )
  }
  return discover(b, {
    inUK,
    json,
    score: async (rows) =>
      rows.forEach((x) => {
        const { score, reasons } = rank({ tags: x.t })
        Object.assign(x, { score, reasons })
      }),
    search: async () => {
      const a = (
        await json(
          'https://nominatim.openstreetmap.org/reverse?format=json&zoom=14&lat=' +
            lat +
            '&lon=' +
            lon,
        )
      ).address
      const place = a.town || a.city || a.village || a.suburb
      if (!place) return []
      return {
        place,
        feeds: [
          {
            source: 'Google News',
            items: (
              await news(
                remote,
                '"' +
                  place +
                  '" (derelict OR "boarded up" OR disused OR redevelopment OR abandoned) (building OR mill OR factory OR hospital OR pub) when:5y',
              )
            ).slice(0, 15),
          },
        ],
      }
    },
  })
}
export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.q = (text, ...args) => ctx.storage.sql.exec(text, ...args).toArray()
    this.one = (...a) => this.q(...a)[0]
    this.q(
      'CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,secret TEXT UNIQUE,blocked INTEGER DEFAULT 0,created INTEGER);CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,who TEXT,expires INTEGER);CREATE TABLE IF NOT EXISTS invites(hash TEXT PRIMARY KEY,expires INTEGER,label TEXT);CREATE TABLE IF NOT EXISTS requests(ticket TEXT PRIMARY KEY,name TEXT,note TEXT,state TEXT,created INTEGER);CREATE TABLE IF NOT EXISTS maps(id TEXT PRIMARY KEY,title TEXT,owner TEXT,kind TEXT);CREATE TABLE IF NOT EXISTS members(map TEXT,who TEXT,accepted INTEGER,PRIMARY KEY(map,who));CREATE TABLE IF NOT EXISTS spots(id TEXT PRIMARY KEY,map TEXT,author TEXT,title TEXT,note TEXT,lat REAL,lon REAL,updated INTEGER);CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,parent TEXT,author TEXT,title TEXT,body TEXT,created INTEGER);CREATE TABLE IF NOT EXISTS limits(token TEXT PRIMARY KEY,hits INTEGER,expires INTEGER);CREATE INDEX IF NOT EXISTS bymap ON spots(map);CREATE INDEX IF NOT EXISTS bytopic ON posts(parent);',
    )
    this.q(
      "INSERT OR IGNORE INTO maps VALUES('public','Community map','vibecodrr','public')",
    )
    this.q("INSERT OR IGNORE INTO accounts VALUES('vibecodrr',NULL,0,0)")
  }
  rate(key, max, ms) {
    const q = this.q,
      now = Date.now()
    q('DELETE FROM limits WHERE expires<?', now)
    q(
      'INSERT INTO limits VALUES(?,1,?) ON CONFLICT(token) DO UPDATE SET hits=hits+1',
      key,
      now + ms,
    )
    ok(
      this.one('SELECT hits FROM limits WHERE token=?', key).hits <= max,
      'Please slow down and retry later',
      429,
    )
  }
  async fetch(req) {
    try {
      const p = await req.json(),
        a = p.action,
        now = Date.now(),
        q = this.q,
        one = this.one
      const session = await digest(
        (req.headers.get('Cookie') || '').match(
          /(?:^|; *)__Host-di=([0-9a-f]{48})/,
        )?.[1] || '',
      )
      const ip = await digest(req.headers.get('cf-connecting-ip') || 'local')
      if (['register', 'login', 'request', 'status'].includes(a)) {
        this.rate('auth' + ip, 30, 60000)
        const hash = await digest(str(p.code || 'none', 100))
        if (a === 'request') {
          this.rate('request' + ip, 5, 3600000)
          const ticket = random(),
            th = await digest(ticket)
          q(
            "INSERT INTO requests VALUES(?,?,?,'pending',?)",
            th,
            str(p.name, 50),
            str(p.note, 450, 5),
            now,
          )
          return reply({ ticket })
        }
        if (a === 'status')
          return reply({
            state:
              one('SELECT state FROM requests WHERE ticket=?', hash)?.state ||
              'unknown',
          })
        const id = handle(p.name),
          cookie = random(),
          ch = await digest(cookie)
        const key = random(),
          kh = await digest(key)
        this.ctx.storage.transactionSync(() => {
          if (a === 'register') {
            ok(
              id !== 'vibecodrr' &&
                !one('SELECT id FROM accounts WHERE id=?', id),
              'Username unavailable',
              409,
            )
            ok(
              one(
                'SELECT hash FROM invites WHERE hash=? AND expires>?',
                hash,
                now,
              ) ||
                one(
                  "SELECT ticket FROM requests WHERE ticket=? AND state='approved'",
                  hash,
                ),
              'Invite invalid, expired or still pending',
            )
            q('DELETE FROM invites WHERE hash=?', hash)
            q('DELETE FROM requests WHERE ticket=?', hash)
            q('INSERT INTO accounts VALUES(?,?,0,?)', id, kh, now)
          } else {
            const user = one('SELECT * FROM accounts WHERE id=?', id)
            ok(
              user &&
                !user.blocked &&
                hash ===
                  (id === 'vibecodrr' ? this.env.OWNER_HASH : user.secret),
              'Incorrect username or account key',
            )
          }
          q('DELETE FROM sessions WHERE expires<?', now)
          q('INSERT INTO sessions VALUES(?,?,?)', ch, id, now + 30 * day)
        })
        return reply(
          { id, key: a === 'register' ? key : undefined },
          200,
          cookie,
        )
      }
      if (a === 'logout') {
        q('DELETE FROM sessions WHERE hash=?', session)
        return reply({}, 200, '')
      }
      const user = one(
        'SELECT id FROM accounts JOIN sessions ON who=id WHERE hash=? AND expires>? AND blocked=0',
        session,
        now,
      )
      ok(user, 'Sign in to continue', 401)
      const who = user.id,
        admin = who === 'vibecodrr'
      if (a === 'outline') return reply(outline)
      const map = (id) => {
        const m = one('SELECT * FROM maps WHERE id=?', str(id, 64))
        ok(
          m &&
            (m.kind === 'public' ||
              m.owner === who ||
              (m.kind === 'shared' &&
                one(
                  'SELECT who FROM members WHERE map=? AND who=? AND accepted=1',
                  id,
                  who,
                ))),
        )
        return m
      }
      if (a === 'home')
        return reply({
          who,
          admin,
          maps: q(
            "SELECT m.*, (SELECT COUNT(*) FROM spots WHERE map=m.id) AS count FROM maps m WHERE kind='public' OR owner=? OR id IN(SELECT map FROM members WHERE who=? AND accepted=1) ORDER BY kind='public' DESC,title",
            who,
            who,
          ),
          inbox: q(
            'SELECT * FROM maps WHERE id IN (SELECT map FROM members WHERE who=? AND accepted=0)',
            who,
          ),
        })
      if (a === 'map') {
        const m = map(p.map)
        return reply({
          spots: q(
            'SELECT * FROM spots WHERE map=? ORDER BY updated DESC',
            m.id,
          ),
          members:
            m.owner === who
              ? q('SELECT who,accepted FROM members WHERE map=?', m.id)
              : [],
        })
      }
      if (['find', 'place', 'heights'].includes(a)) {
        this.rate(a + who, 1, a === 'place' ? 1200 : 8000)
        return reply(await search(p))
      }
      if (a === 'forum')
        return reply(
          q(
            "SELECT p.*, (SELECT COUNT(*) FROM posts WHERE parent=p.id) AS replies FROM posts p WHERE parent='' ORDER BY created DESC LIMIT 150",
          ),
        )
      if (a === 'thread')
        return reply(
          q(
            'SELECT * FROM posts WHERE id=? OR parent=? ORDER BY created',
            str(p.id, 64),
            p.id,
          ),
        )
      if (a === 'import') this.rate('import' + who, 150, 60000)
      else this.rate('write' + who, 45, 60000)
      if (a === 'newMap') {
        ok(['private', 'shared'].includes(p.kind))
        const id = random()
        q('INSERT INTO maps VALUES(?,?,?,?)', id, str(p.title, 64), who, p.kind)
        return reply({ id })
      }
      if (a === 'accept' || a === 'decline') {
        const id = str(p.map, 64)
        q(
          a === 'accept'
            ? 'UPDATE members SET accepted=1 WHERE map=? AND who=?'
            : 'DELETE FROM members WHERE map=? AND who=?',
          id,
          who,
        )
        return reply({})
      }
      if (['share', 'remove', 'deleteMap'].includes(a)) {
        const m = map(p.map)
        ok(m.owner === who && m.kind !== 'public')
        if (a === 'deleteMap') {
          this.ctx.storage.transactionSync(() => {
            q('DELETE FROM members WHERE map=?', m.id)
            q('DELETE FROM spots WHERE map=?', m.id)
            q('DELETE FROM maps WHERE id=?', m.id)
          })
          return reply({})
        }
        const name = handle(p.name)
        ok(
          m.kind === 'shared' &&
            who !== name &&
            one('SELECT id FROM accounts WHERE id=? AND blocked=0', name),
          'Choose another active member',
        )
        q(
          a === 'share'
            ? 'INSERT OR IGNORE INTO members VALUES(?,?,0)'
            : 'DELETE FROM members WHERE map=? AND who=?',
          m.id,
          name,
        )
        return reply({})
      }
      if (a === 'import') {
        const m = map(p.map)
        ok(
          Array.isArray(p.points) &&
            p.points.length > 0 &&
            p.points.length <= 40,
          'Invalid batch',
          400,
        )
        let added = 0
        this.ctx.storage.transactionSync(() => {
          for (const x of p.points) {
            if (!inUK(x.lat, x.lon)) continue
            const title = str(x.title, 90)
            if (
              one(
                'SELECT id FROM spots WHERE map=? AND lat=? AND lon=? AND title=?',
                m.id,
                x.lat,
                x.lon,
                title,
              )
            )
              continue
            q(
              'INSERT INTO spots VALUES(?,?,?,?,?,?,?,?)',
              random(),
              m.id,
              who,
              title,
              str(x.note || '', 1200, 0),
              x.lat,
              x.lon,
              now,
            )
            added++
          }
        })
        return reply({ added })
      }
      if (a === 'spot' || a === 'deleteSpot') {
        const m = map(p.map)
        if (p.id) {
          const x = one(
            'SELECT author FROM spots WHERE id=? AND map=?',
            str(p.id, 64),
            m.id,
          )
          ok(x && (m.kind !== 'public' || x.author === who || admin))
          if (a === 'deleteSpot') {
            q('DELETE FROM spots WHERE id=?', p.id)
            return reply({})
          }
        }
        ok(a === 'spot' && inUK(p.lat, p.lon), 'Choose a UK location', 400)
        const fields = [
          str(p.title, 90),
          str(p.note || '', 1200, 0),
          p.lat,
          p.lon,
          now,
        ]
        if (p.id)
          q(
            'UPDATE spots SET title=?,note=?,lat=?,lon=?,updated=? WHERE id=?',
            ...fields,
            p.id,
          )
        else
          q(
            'INSERT INTO spots VALUES(?,?,?,?,?,?,?,?)',
            random(),
            m.id,
            who,
            ...fields,
          )
        return reply({})
      }
      if (a === 'post') {
        const parent = p.parent ? str(p.parent, 64) : ''
        ok(
          !parent ||
            one("SELECT id FROM posts WHERE id=? AND parent=''", parent),
          'Discussion unavailable',
        )
        const id = random()
        q(
          'INSERT INTO posts VALUES(?,?,?,?,?,?)',
          id,
          parent,
          who,
          parent ? '' : str(p.title, 120),
          str(p.body, 5000),
          now,
        )
        return reply({ id: parent || id })
      }
      if (a === 'deletePost') {
        const post = one('SELECT author FROM posts WHERE id=?', str(p.id, 64))
        ok(post && (admin || post.author === who))
        q('DELETE FROM posts WHERE id=? OR parent=?', p.id, p.id)
        return reply({})
      }
      ok(admin)
      if (a === 'admin')
        return reply({
          requests: q('SELECT * FROM requests ORDER BY created DESC LIMIT 200'),
          users: q('SELECT id,blocked FROM accounts ORDER BY created DESC'),
          invites: q('SELECT * FROM invites WHERE expires>?', now),
        })
      if (a === 'issue') {
        const code = random(),
          h = await digest(code)
        q(
          'INSERT INTO invites VALUES(?,?,?)',
          h,
          now + 7 * day,
          str(p.label || 'Invite', 50),
        )
        return reply({ code })
      }
      if (a === 'revoke') q('DELETE FROM invites WHERE hash=?', str(p.id, 64))
      else if (a === 'decision') {
        ok(['approved', 'declined'].includes(p.state))
        q('UPDATE requests SET state=? WHERE ticket=?', p.state, str(p.id, 64))
      } else if (a === 'block') {
        const id = handle(p.name)
        ok(id !== who)
        q('UPDATE accounts SET blocked=? WHERE id=?', p.blocked ? 1 : 0, id)
        q('DELETE FROM sessions WHERE who=?', id)
      } else ok(false, 'Unknown action', 400)
      return reply({})
    } catch (e) {
      return reply(
        {
          error: e.status
            ? e.message
            : 'Could not complete this request. Please retry.',
        },
        e.status || 500,
      )
    }
  }
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    if (url.pathname === '/api') {
      if (
        req.method !== 'POST' ||
        req.headers.get('Origin') !== url.origin ||
        req.headers.get('content-type') !== 'application/json'
      )
        return reply({ error: 'Invalid request' }, 403)
      if (Number(req.headers.get('content-length')) > 300000)
        return reply({ error: 'Request too large' }, 413)
      return env.HUB.getByName('uk').fetch(req)
    }
    const asset = await env.ASSETS.fetch(req)
    const res = new Response(asset.body, asset)
    res.headers.set(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self' https://tiles.openfreemap.org; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    )
    res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.headers.set('X-Content-Type-Options', 'nosniff')
    return res
  },
}
