import { lab, places } from './research.mjs'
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
              '__Host-di6=' +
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
    const data = await places(str(p.query, 130))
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
      'CREATE TABLE IF NOT EXISTS follows(member TEXT,target TEXT,PRIMARY KEY(member,target));CREATE TABLE IF NOT EXISTS likes(member TEXT,post TEXT,PRIMARY KEY(member,post));',
    )
    this.q(
      `CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,secret TEXT UNIQUE,blocked INTEGER DEFAULT 0,created INTEGER,seen INTEGER DEFAULT 0,sponsor TEXT,display TEXT DEFAULT '',bio TEXT DEFAULT '',region TEXT DEFAULT '',avatar TEXT DEFAULT '',cover TEXT DEFAULT '',accent TEXT DEFAULT '#c7fc77',badges TEXT DEFAULT '[]');CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,who TEXT,expires INTEGER);CREATE TABLE IF NOT EXISTS invitations(issuer TEXT PRIMARY KEY,token TEXT UNIQUE,expires INTEGER,used TEXT);CREATE TABLE IF NOT EXISTS applications(id TEXT PRIMARY KEY,secret TEXT,note TEXT,state TEXT,created INTEGER);CREATE TABLE IF NOT EXISTS ranks(id TEXT PRIMARY KEY,title TEXT,color TEXT,fixed INTEGER);CREATE TABLE IF NOT EXISTS images(id TEXT PRIMARY KEY,parent TEXT,kind TEXT,data BLOB);CREATE INDEX IF NOT EXISTS pics ON images(parent);CREATE TABLE IF NOT EXISTS maps(id TEXT PRIMARY KEY,title TEXT,owner TEXT,kind TEXT);CREATE TABLE IF NOT EXISTS members(map TEXT,who TEXT,accepted INTEGER,PRIMARY KEY(map,who));CREATE TABLE IF NOT EXISTS spots(id TEXT PRIMARY KEY,map TEXT,author TEXT,title TEXT,note TEXT,lat REAL,lon REAL,updated INTEGER);CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,parent TEXT,author TEXT,title TEXT,body TEXT,created INTEGER);CREATE TABLE IF NOT EXISTS limits(token TEXT PRIMARY KEY,hits INTEGER,expires INTEGER);CREATE INDEX IF NOT EXISTS bymap ON spots(map);CREATE INDEX IF NOT EXISTS bytopic ON posts(parent);CREATE INDEX IF NOT EXISTS bypost ON likes(post);CREATE INDEX IF NOT EXISTS bytarget ON follows(target);CREATE INDEX IF NOT EXISTS byposter ON posts(author);CREATE INDEX IF NOT EXISTS bycreator ON spots(author);CREATE INDEX IF NOT EXISTS bymember ON sessions(who);`,
    )
    this.q(
      "INSERT OR IGNORE INTO maps VALUES('public','Community map','vibecodrr','public')",
    )
    this.q(
      "INSERT OR IGNORE INTO accounts(id,secret,created,badges) VALUES('vibecodrr',?,?,?)",
      env.BOOTSTRAP,
      Date.now(),
      '["owner","verified"]',
    )
    for (const [title, color] of [
      ['Owner', '#d1ff79'],
      ['Verified', '#69c4ff'],
      ['Media', '#ffa889'],
      ['Contributor', '#e8cb7e'],
      ['Dev', '#b89cff'],
      ['Photographer', '#6fe1ca'],
    ])
      this.q(
        'INSERT OR IGNORE INTO ranks VALUES(?,?,?,1)',
        title.toLowerCase(),
        title,
        color,
      )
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
          /(?:^|; *)__Host-di6=([0-9a-f]{48})/,
        )?.[1] || '',
      )
      const ip = await digest(req.headers.get('cf-connecting-ip') || 'local')
      const tx = (fn) => this.ctx.storage.transactionSync(fn)
      const password = async (name, proof) => {
        ok(
          typeof proof === 'string' && /^[a-f0-9]{64}$/.test(proof),
          'Enter your password',
          400,
        )
        const enc = new TextEncoder()
        const key = await crypto.subtle.importKey(
          'raw',
          enc.encode(this.env.PEPPER),
          { name: 'HMAC', hash: 'SHA-256' },
          false,
          ['sign'],
        )
        const bytes = await crypto.subtle.sign(
          'HMAC',
          key,
          enc.encode(name + ':' + proof),
        )
        return Array.from(new Uint8Array(bytes), (x) =>
          x.toString(16).padStart(2, '0'),
        ).join('')
      }
      if (['login', 'apply', 'join'].includes(a)) {
        this.rate('signin' + ip, 25, 60000)
        const name = handle(p.name)
        const verified = await password(name, p.proof)
        const cookie = random(),
          ch = await digest(cookie)
        return tx(() => {
          const account = one('SELECT * FROM accounts WHERE id=?', name)
          if (a === 'login') {
            if (!account || account.secret !== verified) {
              const pending = one(
                'SELECT state FROM applications WHERE id=? AND secret=?',
                name,
                verified,
              )
              ok(
                !pending,
                pending?.state === 'pending'
                  ? 'Your application is awaiting owner approval.'
                  : 'This application was declined.',
              )
              ok(false, 'Check your username and password.')
            }
            ok(!account.blocked, 'This account has been suspended.')
          } else {
            ok(
              !account &&
                ![
                  'admin',
                  'administrator',
                  'owner',
                  'decayindex',
                  'support',
                ].includes(name),
              'Choose another username.',
              409,
            )
            const pending = one('SELECT * FROM applications WHERE id=?', name)
            ok(
              !pending ||
                pending.secret === verified ||
                pending.state === 'declined',
              'Username already requested.',
              409,
            )
            if (a === 'apply') {
              this.rate('apply' + ip, 5, 3600000)
              q(
                "INSERT OR REPLACE INTO applications VALUES(?,?,?,'pending',?)",
                name,
                verified,
                str(p.note, 600, 8),
                now,
              )
              return reply({ pending: true })
            }
            const invite = one(
              'SELECT i.* FROM invitations i JOIN accounts u ON u.id=i.issuer WHERE i.token=? AND i.used IS NULL AND i.expires>? AND u.blocked=0',
              str(p.invite, 64),
              now,
            )
            ok(
              invite,
              'This invitation is no longer available. Ask the owner for access.',
            )
            q(
              'INSERT INTO accounts(id,secret,created,sponsor) VALUES(?,?,?,?)',
              name,
              verified,
              now,
              invite.issuer,
            )
            q(
              'UPDATE invitations SET used=?,token=NULL WHERE issuer=?',
              name,
              invite.issuer,
            )
            q('DELETE FROM applications WHERE id=?', name)
          }
          q('DELETE FROM sessions WHERE expires<?', now)
          q('INSERT INTO sessions VALUES(?,?,?)', ch, name, now + 30 * day)
          q('UPDATE accounts SET seen=? WHERE id=?', now, name)
          return reply({ id: name }, 200, cookie)
        })
      }
      if (a === 'logout') {
        q('DELETE FROM sessions WHERE hash=?', session)
        return reply({}, 200, '')
      }
      const user = one(
        'SELECT accounts.* FROM accounts JOIN sessions ON who=id WHERE hash=? AND expires>? AND blocked=0',
        session,
        now,
      )
      ok(user, 'Sign in to continue', 401)
      const who = user.id,
        admin = who === 'vibecodrr'
      if (now - user.seen > 300000)
        q('UPDATE accounts SET seen=? WHERE id=?', now, who)
      if (a === 'check') return reply({ who })
      if (a === 'lab') {
        ok(p.memberId === who, 'Sign in again', 401)
        this.rate('lab' + who, 120, 60000)
        try {
          return reply(await lab(p.file, p))
        } catch (e) {
          return reply(
            {
              error: e.message?.includes('Serper')
                ? e.message
                : 'Research source unavailable or area invalid. Try a smaller UK area.',
            },
            400,
          )
        }
      }
      if (a === 'password') {
        this.rate('pw' + who, 5, 60000)
        const previous = await password(who, p.current)
        const next = await password(who, p.proof)
        ok(
          previous === user.secret && previous !== next,
          'Check your current password and choose a different new password.',
        )
        tx(() => {
          ok(
            one(
              'SELECT id FROM accounts WHERE id=? AND secret=?',
              who,
              previous,
            ),
          )
          q('UPDATE accounts SET secret=? WHERE id=?', next, who)
          q('DELETE FROM sessions WHERE who=? AND hash<>?', who, session)
        })
        return reply({})
      }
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

      const fields = 'id,display,bio,region,accent,avatar,cover,created,badges'
      const profile = (id) =>
        one('SELECT ' + fields + ' FROM accounts WHERE id=? AND blocked=0', id)
      const ranks = () => q('SELECT * FROM ranks ORDER BY rowid')
      const mediaFor = (id) =>
        q('SELECT id FROM images WHERE parent=? ORDER BY rowid', id).map(
          (x) => x.id,
        )
      const gallery = (x) => ({ ...x, photos: mediaFor(x.id) })
      const postRow = (x) => ({
        ...gallery(x),
        ...one(
          'SELECT count(*) likes,coalesce(max(member=?),0) liked FROM likes WHERE post=?',
          who,
          x.id,
        ),
      })
      const photo = (data) => {
        ok(
          typeof data === 'string' &&
            data.length < 360000 &&
            data.startsWith('/9j/') &&
            data.length % 4 === 0,
          'Choose a smaller JPEG photo.',
          400,
        )
        ok(/^[A-Za-z0-9+/]+={0,2}$/.test(data), 'Invalid image data.', 400)
        const raw = atob(data)
        ok(raw.length > 100 && raw.endsWith('\xff\xd9'), 'Invalid JPEG.', 400)
        return Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer
      }
      const attach = (id, kind, photos = []) => {
        ok(
          Array.isArray(photos) && photos.length <= 4,
          'Up to four photos per entry.',
          400,
        )
        const old = mediaFor(id)
        const keep = []
        for (const v of photos) {
          if (typeof v === 'string' && old.includes(v)) {
            keep.push(v)
            continue
          }
          const uid = random()
          q('INSERT INTO images VALUES(?,?,?,?)', uid, id, kind, photo(v))
        }
        for (const x of old)
          if (!keep.includes(x)) q('DELETE FROM images WHERE id=?', x)
      }
      if (a === 'media') {
        const record = one(
          'SELECT kind,parent FROM images WHERE id=?',
          str(p.id, 64),
        )
        ok(record, 'Photo unavailable', 404)
        if (record.kind === 'spot') {
          const spot = one('SELECT map FROM spots WHERE id=?', record.parent)
          ok(spot)
          map(spot.map)
        } else if (record.kind === 'post')
          ok(one('SELECT id FROM posts WHERE id=?', record.parent))
        else ok(profile(record.parent))
        return new Response(
          one('SELECT data FROM images WHERE id=?', p.id).data,
          {
            headers: {
              'Content-Type': 'image/jpeg',
              'Cache-Control': 'private,no-store',
              'X-Content-Type-Options': 'nosniff',
              'Cross-Origin-Resource-Policy': 'same-origin',
            },
          },
        )
      }
      if (a === 'like' || a === 'follow') {
        this.rate('social' + who, 60, 60000)
        if (a === 'like') {
          ok(one('SELECT id FROM posts WHERE id=?', str(p.id, 64)))
          q(
            p.on
              ? 'INSERT OR IGNORE INTO likes VALUES(?,?)'
              : 'DELETE FROM likes WHERE member=? AND post=?',
            who,
            p.id,
          )
          return reply(
            one(
              'SELECT count(*) likes,coalesce(max(member=?),0) liked FROM likes WHERE post=?',
              who,
              p.id,
            ),
          )
        }
        const target = handle(p.name)
        ok(who !== target && profile(target))
        q(
          p.on
            ? 'INSERT OR IGNORE INTO follows VALUES(?,?)'
            : 'DELETE FROM follows WHERE member=? AND target=?',
          who,
          target,
        )
        return reply({})
      }
      if (a === 'directory')
        return reply({
          following: q('SELECT target FROM follows WHERE member=?', who).map(
            (x) => x.target,
          ),
          users: q(
            'SELECT ' +
              fields +
              ' FROM accounts WHERE blocked=0 ORDER BY created DESC',
          ),
          ranks: ranks(),
        })
      if (a === 'profile') {
        const id = handle(p.name || who),
          person = admin
            ? one('SELECT ' + fields + ',blocked FROM accounts WHERE id=?', id)
            : profile(id)
        ok(person, 'Member unavailable', 404)
        return reply({
          person,
          following: !!one(
            'SELECT target FROM follows WHERE member=? AND target=?',
            who,
            id,
          ),
          followers: one(
            'SELECT COUNT(*) n FROM follows JOIN accounts ON member=id WHERE target=? AND blocked=0',
            id,
          ).n,
          ranks: ranks(),
          posts: q(
            'SELECT id,title,body,created,parent FROM posts WHERE author=? ORDER BY created DESC LIMIT 30',
            id,
          ).map(gallery),
          spots: q(
            "SELECT id,title,updated FROM spots WHERE map='public' AND author=? ORDER BY updated DESC LIMIT 30",
            id,
          ).map(gallery),
          counts: one(
            "SELECT (SELECT count(*) FROM spots WHERE map='public' AND author=?) spots,(SELECT count(*) FROM posts WHERE author=?) posts",
            id,
            id,
          ),
        })
      }
      if (a === 'updateProfile') {
        this.rate('profile' + who, 20, 60000)
        const id = handle(p.name || who)
        ok(
          (who === id || admin) &&
            one('SELECT id FROM accounts WHERE id=?', id),
        )
        ok(/^#[0-9a-f]{6}$/i.test(p.accent), 'Choose a colour', 400)
        return tx(() => {
          const display = str(p.display || id, 36),
            bio = str(p.bio || '', 480, 0),
            region = str(p.region || '', 60, 0)
          q(
            'UPDATE accounts SET display=?,bio=?,region=?,accent=? WHERE id=?',
            display,
            bio,
            region,
            p.accent,
            id,
          )
          for (const k of ['avatar', 'cover'])
            if (Object.hasOwn(p, k)) {
              q('DELETE FROM images WHERE parent=? AND kind=?', id, k)
              const image = p[k] ? random() : ''
              if (image)
                q(
                  'INSERT INTO images VALUES(?,?,?,?)',
                  image,
                  id,
                  k,
                  photo(p[k]),
                )
              q('UPDATE accounts SET ' + k + '=? WHERE id=?', image, id)
            }
          return reply({})
        })
      }
      if (a === 'invite' || a === 'cancelInvite') {
        this.rate('link' + who, 10, 60000)
        const row = one('SELECT * FROM invitations WHERE issuer=?', who)
        ok(!row?.used, 'Your invitation has already been used.')
        if (a === 'cancelInvite') {
          q('DELETE FROM invitations WHERE issuer=?', who)
          return reply({})
        }
        if (row && row.expires > now) return reply(row)
        q(
          'INSERT OR REPLACE INTO invitations VALUES(?,?,?,NULL)',
          who,
          random(),
          now + 7 * day,
        )
        return reply(one('SELECT * FROM invitations WHERE issuer=?', who))
      }

      if (a === 'home')
        return reply({
          who,
          admin,
          me: profile(who),
          ranks: ranks(),
          invite: one(
            'SELECT token,expires,used FROM invitations WHERE issuer=?',
            who,
          ),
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
            `SELECT s.*, (SELECT json_group_array(id) FROM images WHERE parent=s.id) photos FROM spots s WHERE map=? ORDER BY updated DESC`,
            m.id,
          ).map((x) => ({ ...x, photos: JSON.parse(x.photos) })),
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
          ).map(postRow),
        )
      if (a === 'thread')
        return reply(
          q(
            'SELECT * FROM posts WHERE id=? OR parent=? ORDER BY created',
            str(p.id, 64),
            p.id,
          ).map(postRow),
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
            q(
              'DELETE FROM images WHERE parent IN(SELECT id FROM spots WHERE map=?)',
              m.id,
            )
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
            q('DELETE FROM images WHERE parent=?', p.id)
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
        const sid = p.id || random()
        return tx(() => {
          if (p.id)
            q(
              'UPDATE spots SET title=?,note=?,lat=?,lon=?,updated=? WHERE id=?',
              ...fields,
              p.id,
            )
          else
            q(
              'INSERT INTO spots VALUES(?,?,?,?,?,?,?,?)',
              sid,
              m.id,
              who,
              ...fields,
            )
          if (p.photos) attach(sid, 'spot', p.photos)
          return reply({ id: sid })
        })
      }
      if (a === 'post') {
        const parent = p.parent ? str(p.parent, 64) : ''
        ok(
          !parent ||
            one("SELECT id FROM posts WHERE id=? AND parent=''", parent),
          'Discussion unavailable',
        )
        const id = random()
        return tx(() => {
          q(
            'INSERT INTO posts VALUES(?,?,?,?,?,?)',
            id,
            parent,
            who,
            parent ? '' : str(p.title, 120),
            str(p.body, 5000),
            now,
          )
          attach(id, 'post', p.photos)
          return reply({ id: parent || id })
        })
      }
      if (a === 'deletePost') {
        const post = one('SELECT author FROM posts WHERE id=?', str(p.id, 64))
        ok(post && (admin || post.author === who))
        q(
          'DELETE FROM likes WHERE post IN(SELECT id FROM posts WHERE id=? OR parent=?)',
          p.id,
          p.id,
        )
        q(
          'DELETE FROM images WHERE parent IN(SELECT id FROM posts WHERE id=? OR parent=?)',
          p.id,
          p.id,
        )
        q('DELETE FROM posts WHERE id=? OR parent=?', p.id, p.id)
        return reply({})
      }
      ok(admin)
      if (a === 'admin')
        return reply({
          requests: q(
            "SELECT id,note,state,created FROM applications ORDER BY state='pending' DESC,created DESC",
          ),
          users: q(
            'SELECT u.id,display,avatar,badges,blocked,seen,created,sponsor,(SELECT COUNT(*) FROM posts WHERE author=u.id) posts,(SELECT COUNT(*) FROM spots WHERE author=u.id) spots,(SELECT COUNT(*) FROM maps WHERE owner=u.id) maps,(SELECT COUNT(*) FROM sessions WHERE who=u.id AND expires>?) sessions,(SELECT used FROM invitations WHERE issuer=u.id) invited,(SELECT expires FROM invitations WHERE issuer=u.id AND used IS NULL) expires FROM accounts u ORDER BY created DESC',
            now,
          ),
          ranks: ranks(),
        })
      if (a === 'decision') {
        const id = handle(p.name)
        return tx(() => {
          const app = one('SELECT * FROM applications WHERE id=?', id)
          ok(
            app && app.created === p.created,
            'This request has already been processed. Refresh the queue.',
            409,
          )
          if (p.state === 'approved') {
            ok(
              !one('SELECT id FROM accounts WHERE id=?', id),
              'Account already exists.',
              409,
            )
            q(
              "INSERT INTO accounts(id,secret,created,sponsor) VALUES(?,?,?,'owner approval')",
              id,
              app.secret,
              now,
            )
            q('DELETE FROM applications WHERE id=?', id)
          } else if (p.state === 'declined')
            q("UPDATE applications SET state='declined' WHERE id=?", id)
          else ok(false)
          return reply({})
        })
      }
      if (a === 'rank') {
        const name = str(p.title, 24)
        ok(
          /^#[a-f0-9]{6}$/i.test(p.color) && !/^owner$/i.test(name),
          'Invalid rank',
          400,
        )
        const existing = one(
          'SELECT * FROM ranks WHERE lower(title)=lower(?)',
          name,
        )
        ok(!existing || existing.id === p.id, 'Rank already exists.', 409)
        if (p.id) {
          const rank = one('SELECT * FROM ranks WHERE id=?', str(p.id, 64))
          ok(rank && !rank.fixed, 'Built-in ranks cannot be modified.')
          q('UPDATE ranks SET title=?,color=? WHERE id=?', name, p.color, p.id)
        } else q('INSERT INTO ranks VALUES(?,?,?,0)', random(), name, p.color)
        return reply({})
      }
      if (a === 'removeRank') {
        const rank = one('SELECT * FROM ranks WHERE id=?', str(p.id, 64))
        ok(rank && !rank.fixed)
        q('DELETE FROM ranks WHERE id=?', rank.id)
        return reply({})
      }
      const id = handle(p.name)
      ok(one('SELECT id FROM accounts WHERE id=?', id))
      if (a === 'assign') {
        ok(
          Array.isArray(p.ranks) &&
            p.ranks.length <= 12 &&
            p.ranks.every((k) =>
              ranks().some((r) => r.id === k && r.id !== 'owner'),
            ),
          'Choose valid ranks',
          400,
        )
        q(
          'UPDATE accounts SET badges=? WHERE id=?',
          JSON.stringify([
            ...new Set([...(id === 'vibecodrr' ? ['owner'] : []), ...p.ranks]),
          ]),
          id,
        )
        return reply({})
      }
      ok(id !== who, 'You cannot disable the owner.')
      if (a === 'revokeInvite')
        q('DELETE FROM invitations WHERE issuer=? AND used IS NULL', id)
      else if (a === 'block' || a === 'expire') {
        if (a === 'block') {
          q('UPDATE accounts SET blocked=? WHERE id=?', p.blocked ? 1 : 0, id)
          if (p.blocked)
            q('DELETE FROM invitations WHERE issuer=? AND used IS NULL', id)
        }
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
    if (/^\/media\/[a-f0-9]{48}$/.test(url.pathname) && req.method === 'GET') {
      return env.HUB.getByName('community-v6').fetch(
        new Request(req.url, {
          method: 'POST',
          headers: { cookie: req.headers.get('Cookie') || '' },
          body: JSON.stringify({ action: 'media', id: url.pathname.slice(7) }),
        }),
      )
    }
    if (url.pathname === '/api') {
      if (
        req.method !== 'POST' ||
        req.headers.get('Origin') !== url.origin ||
        req.headers.get('content-type') !== 'application/json'
      )
        return reply({ error: 'Invalid request' }, 403)
      if (Number(req.headers.get('content-length')) > 3500000)
        return reply({ error: 'Request too large' }, 413)
      return env.HUB.getByName('community-v6').fetch(req)
    }
    const asset = await env.ASSETS.fetch(req)
    const res = new Response(asset.body, asset)
    if (
      url.pathname.endsWith('/') ||
      /\.(?:css|js|html|apk)$/.test(url.pathname)
    )
      res.headers.set('Cache-Control', 'no-cache')
    res.headers.set(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self' https://tiles.openfreemap.org; frame-src https://www.google.com; img-src 'self' data: https://tile.openstreetmap.org https://server.arcgisonline.com; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    )
    res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.headers.set('X-Content-Type-Options', 'nosniff')
    return res
  },
}
