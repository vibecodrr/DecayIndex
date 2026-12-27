import { setupLibrary, library, hasUpdates, updates } from './library.mjs'
import { inappropriateName, moderationReason } from './name-policy.mjs'
import { setupMessages, direct } from './messages.mjs'
import { initialiseCoins, change, wallet, migrate, earn } from './economy.mjs'
import { lookup, liveRows } from './heights.mjs'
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
// A spot may be anywhere, including islands, piers and water. Only research uses the UK outline.
function validPoint(lat,lon) {
  return Number.isFinite(lat) && Math.abs(lat)<=90 && Number.isFinite(lon) && Math.abs(lon)<=180
}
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
const checkedText=(...args)=>{
  const text=str(...args)
  ok(!moderationReason(text),'Please reword this content. Threats, hate and sexual abuse are not allowed.',400)
  return text
}
const validPlaceTypes=new Set(["","Industrial","Homes & estates","Hospitals & care","Schools & colleges","Military","Underground","Transport","Leisure & hotels","Shops & offices","Religion","Farms & rural","Historic ruins","Other"])
const spotLimits=[{minutes:1,max:5},{minutes:60,max:100}]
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
      'User-Agent': 'DecayIndexCommunity/1.1 (https://decayindex.co.uk)',
      ...opts?.headers,
    },
    signal: AbortSignal.timeout(time),
  })
  ok(r.ok, 'Source unavailable', 503)
  return r
}
const json = async (...args) => (await remote(...args)).json()
// Share rounded public map lookups between viewers.
const atlasCache = new Map()
function worldRecords(lat,lon) {
  ok(Number.isFinite(lat) && Math.abs(lat)<=85 && Number.isFinite(lon) && Math.abs(lon)<=180, 'Invalid map centre',400)
  lat = Math.round(lat*10)/10
  lon = Math.round(lon*10)/10
  const key = lat+','+lon
  const cached = atlasCache.get(key)
  if (cached && cached.until>Date.now()) return cached.value
  const box=[lat-.085,Math.max(-180,lon-.085),lat+.085,Math.min(180,lon+.085)]
  const entry={until:Date.now()+900000}
  entry.value=liveRows(lat,lon,box,(y,x)=>Number.isFinite(y)&&Number.isFinite(x),json)
    .then(data=>{if(data.unavailable)entry.until=Date.now()+60000;return data})
  if(atlasCache.size>=32)atlasCache.delete(atlasCache.keys().next().value)
  atlasCache.set(key,entry)
  return entry.value
}
async function search(p) {
  if (p.action==='atlas') return worldRecords(p.lat,p.lon)
  if (p.action === 'place') {
    const data = await places(str(p.query, 130), true, p.suggest === true)
    return data.map((x) => ({ name: x.display_name, zoom:x.zoom, lat: +x.lat, lon: +x.lon }))
  }
  const { lat, lon } = p
  ok(inUK(lat, lon), 'This research tool covers UK land. You can save map pins worldwide.', 400)
  const r =
      p.action === 'heights' && [20, 50, 100].includes(p.km)
        ? p.km / 2
        : p.km === 2
          ? 1
          : p.km === 10
            ? 5
            : 2.5,
    dy = r / 111.32,
    dx = dy / Math.cos((lat * Math.PI) / 180),
    b = [lat - dy, lon - dx, lat + dy, lon + dx]
  if (p.action === 'heights') {
    if (!p.live) return lookup(lat, lon, b)
    // Bound the network query independently of the local search extent.
    const fraction = Math.min(1, 10 / r)
    const bounds = [
      lat - dy * fraction,
      lon - dx * fraction,
      lat + dy * fraction,
      lon + dx * fraction,
    ]
    return liveRows(lat, lon, bounds, inUK, json)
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
      "INSERT OR IGNORE INTO maps(id,title,owner,kind) VALUES('public','Community map','vibecodrr','public')",
    )
    if(this.one("SELECT owner FROM maps WHERE id='public'").owner==='vibecodrr') this.q(
      "INSERT OR IGNORE INTO accounts(id,secret,created,badges) VALUES('vibecodrr',?,?,?)",
      env.BOOTSTRAP,
      Date.now(),
      '[]',
    )
    this
      .q(`CREATE TABLE IF NOT EXISTS passes(token TEXT PRIMARY KEY,issuer TEXT,used TEXT,created INTEGER);
CREATE TABLE IF NOT EXISTS comments(id TEXT PRIMARY KEY,spot TEXT,author TEXT,body TEXT,created INTEGER);
CREATE INDEX IF NOT EXISTS byspot ON comments(spot);
CREATE TRIGGER IF NOT EXISTS clearspot AFTER DELETE ON spots BEGIN DELETE FROM images WHERE parent IN (SELECT id FROM comments WHERE spot=old.id); DELETE FROM comments WHERE spot=old.id; END;`)
    for (const [table, columns] of Object.entries({
      accounts: [
        'staff INTEGER DEFAULT 0',
        'introduced INTEGER DEFAULT 1',
        'readUntil INTEGER NOT NULL DEFAULT 0',
        'coins INTEGER DEFAULT 0',
        "cosmetics TEXT DEFAULT '{}'",
        "links TEXT DEFAULT '{}'",
        "style TEXT DEFAULT '{}'",
        "recovery TEXT DEFAULT ''",
      ],
      ranks: ["gradient TEXT DEFAULT ''", "symbol TEXT DEFAULT 'check'", "permissions TEXT DEFAULT '[]'"],
      maps: ["color TEXT DEFAULT '#c3ef87'", "description TEXT DEFAULT ''"],
      members: ['manager INTEGER DEFAULT 0'],
      spots: ['risk INTEGER DEFAULT 0', "placeType TEXT NOT NULL DEFAULT ''"],
      posts: ["kit TEXT NOT NULL DEFAULT ''","gear TEXT NOT NULL DEFAULT '[]'"],
    })) {
      const existing = this.q('PRAGMA table_info(' + table + ')')
      for (const col of columns)
        if (!existing.some((x) => x.name === col.split(' ')[0]))
          this.q('ALTER TABLE ' + table + ' ADD COLUMN ' + col)
    }
    this
      .q(`CREATE TABLE IF NOT EXISTS recoveries(who TEXT PRIMARY KEY,hash TEXT UNIQUE,expires INTEGER);
CREATE TABLE IF NOT EXISTS signup_area(member TEXT PRIMARY KEY,country TEXT,city TEXT);
CREATE TABLE IF NOT EXISTS public_adds(member TEXT,at INTEGER);
CREATE INDEX IF NOT EXISTS adds_by_time ON public_adds(at);
CREATE INDEX IF NOT EXISTS adds_by_member ON public_adds(member,at);
CREATE TABLE IF NOT EXISTS posting_pauses(member TEXT PRIMARY KEY,until_ms INTEGER);
CREATE TRIGGER IF NOT EXISTS clear_admin_metadata AFTER DELETE ON accounts BEGIN
  DELETE FROM signup_area WHERE member=old.id;
  DELETE FROM public_adds WHERE member=old.id;
  DELETE FROM posting_pauses WHERE member=old.id;
END;
CREATE TABLE IF NOT EXISTS spot_visits(member TEXT,spot TEXT,PRIMARY KEY(member,spot));
CREATE TABLE IF NOT EXISTS shared_visits(spot TEXT,member TEXT,PRIMARY KEY(spot,member));
CREATE TRIGGER IF NOT EXISTS unshare_visit AFTER DELETE ON spot_visits BEGIN DELETE FROM shared_visits WHERE spot=old.spot AND member=old.member; END;
CREATE INDEX IF NOT EXISTS visited_spot ON spot_visits(spot);
CREATE TRIGGER IF NOT EXISTS clear_spot_visits AFTER DELETE ON spots BEGIN DELETE FROM spot_visits WHERE spot=old.id; END;
CREATE TRIGGER IF NOT EXISTS clear_member_visits AFTER DELETE ON accounts BEGIN DELETE FROM spot_visits WHERE member=old.id; END;
CREATE TABLE IF NOT EXISTS ratings(spot TEXT,member TEXT,stars INTEGER,PRIMARY KEY(spot,member));
CREATE TRIGGER IF NOT EXISTS clearvotes AFTER DELETE ON spots BEGIN DELETE FROM ratings WHERE spot=old.id; END;
CREATE TRIGGER IF NOT EXISTS clearrecovery AFTER UPDATE OF secret,recovery,blocked ON accounts BEGIN DELETE FROM recoveries WHERE who=old.id; END;`)
    this.q(`CREATE TABLE IF NOT EXISTS media_requests(
      who TEXT PRIMARY KEY, platform TEXT, username TEXT, created INTEGER, state TEXT);
      CREATE INDEX IF NOT EXISTS bytopic_author ON posts(parent,author);`)
    this.q(`CREATE TABLE IF NOT EXISTS requests(
      id INTEGER PRIMARY KEY,who TEXT NOT NULL,category TEXT NOT NULL,details TEXT NOT NULL,
      created INTEGER NOT NULL,resolved INTEGER,answer TEXT);
      CREATE INDEX IF NOT EXISTS by_requester ON requests(who,id);
      CREATE INDEX IF NOT EXISTS open_requests ON requests(resolved,id);
      CREATE TABLE IF NOT EXISTS agreements(who TEXT PRIMARY KEY,version TEXT,accepted INTEGER)`)
    this.q("CREATE INDEX IF NOT EXISTS topic_feed ON posts(parent,kit,created)")
    setupMessages(this.q)
    setupLibrary(this.q)
    initialiseCoins(this.q)
    migrate(ctx,this.q,this.one)
    this.q("CREATE TABLE IF NOT EXISTS backup_keys(who TEXT PRIMARY KEY,hash TEXT UNIQUE); CREATE TRIGGER IF NOT EXISTS invalidate_key AFTER UPDATE OF secret,blocked ON accounts BEGIN DELETE FROM backup_keys WHERE who=old.id; END;")
    this.ownerId='decayindex'
    if (!this.one("SELECT version FROM releases WHERE version='sole-admin'")) ctx.storage.transactionSync(()=>{
      const source=this.one("SELECT secret FROM accounts WHERE id='yuyh'")
      const prior=this.one("SELECT secret FROM accounts WHERE id='decayindex'")
      if(!source?.secret || (prior && prior.secret!=='linked-owner')) throw Error('Check official account migration')
      this.q('DROP TRIGGER IF EXISTS expire_official')
      this.q("INSERT OR IGNORE INTO accounts(id,created,introduced) VALUES('decayindex',?,1)",Date.now())
      this.q("UPDATE accounts SET staff=0 WHERE staff<>0")
      this.q("UPDATE accounts SET display='DecayIndex',secret=?,staff=1,blocked=0 WHERE id='decayindex'",'official:'+source.secret)
      this.q("UPDATE maps SET owner='decayindex' WHERE id='public'")
      this.q("DELETE FROM members WHERE map='public'")
      this.q("UPDATE ranks SET permissions='[]'")
      this.q("DELETE FROM recoveries WHERE who='decayindex'")
      this.q("INSERT INTO releases VALUES('sole-admin')")
    })
    // Retire only legacy built-ins. Unrelated custom badges remain assigned.
    if (this.one('SELECT id FROM ranks WHERE fixed=1')) {
      ctx.storage.transactionSync(() => {
        this.q(`UPDATE accounts SET badges=(
          SELECT json_group_array(value) FROM json_each(accounts.badges)
          WHERE value IN (SELECT id FROM ranks WHERE fixed=0)
        ) WHERE badges!='[]'`)
        this.q('DELETE FROM ranks WHERE fixed=1')
      })
    }
    if (!this.one("SELECT version FROM releases WHERE version='donator135'")) ctx.storage.transactionSync(()=>{
      if(!this.one("SELECT id FROM ranks WHERE lower(trim(title))='donator'"))
        this.q("INSERT INTO ranks(id,title,color,gradient,symbol,fixed) VALUES('donator135','Donator','#ff96bb','#ffd393','heart',0)")
      this.q("INSERT INTO releases VALUES('donator135')")
    })
    if (!this.one("SELECT version FROM releases WHERE version='first100'")) ctx.storage.transactionSync(()=>{
      this.q("CREATE TABLE pioneers(id TEXT PRIMARY KEY)")
      this.q("INSERT INTO pioneers SELECT id FROM accounts WHERE id<>'decayindex' ORDER BY created,rowid LIMIT 100")
      if(!this.one("SELECT id FROM ranks WHERE lower(trim(title))='og'"))
        this.q("INSERT INTO ranks(id,title,color,gradient,symbol,fixed) VALUES('first100','OG','#ffdb81','#ff9652','crown',0)")
      const og=this.one("SELECT id FROM ranks WHERE lower(trim(title))='og'").id
      this.q(`UPDATE accounts SET badges=json_insert(badges,'$[#]',?1) WHERE id IN (SELECT id FROM pioneers)
        AND NOT EXISTS(SELECT 1 FROM json_each(accounts.badges) WHERE value=?1)`,og)
      this.q("INSERT INTO releases VALUES('first100')")
    })
    if (!this.one("SELECT version FROM releases WHERE version='role-marks'")) ctx.storage.transactionSync(()=>{
      // Convert the former name-based presentation once. Membership stays on the same IDs.
      const rows=this.q('SELECT id,title FROM ranks ORDER BY rowid')
      for(const [symbol,title,color,aliases] of [
        ['staff','Staff','#ffb760',['staff','staffteam','decayindexstaff','moderator','admin','administrator','owner']],
        ['dev','Development Team','#c9a7ff',['developmentteam','devteam','developer','dev','development','developers','developerteam']],
        ['verified','Verified','#54baff',['verified','verifiedmember','verifieduser']]
      ]){
        const matches=rows.map(r=>({...r,order:aliases.indexOf(r.title.toLowerCase().replace(/[^a-z]/g,''))}))
          .filter(r=>r.order>=0).sort((a,b)=>a.order-b.order)
        for(const r of matches)
          this.q("UPDATE ranks SET symbol=?,color=?,gradient='' WHERE id=?",symbol,color,r.id)
        const id=matches[0]?.id || random()
        if(!matches.length)this.q('INSERT INTO ranks(id,title,color,symbol,fixed) VALUES(?,?,?,?,0)',id,title,color,symbol)
        if(symbol!=='dev')this.q(`UPDATE accounts SET badges=json_insert(badges,'$[#]',?1)
          WHERE id='decayindex' AND NOT EXISTS(SELECT 1 FROM json_each(accounts.badges) b JOIN ranks r ON b.value=r.id WHERE r.symbol=?2)`,id,symbol)
      }
      this.q("INSERT INTO releases VALUES('role-marks')")
    })
    this.q(`CREATE INDEX IF NOT EXISTS bysponsor ON accounts(sponsor);
      CREATE INDEX IF NOT EXISTS bycommenter ON comments(author);
      CREATE INDEX IF NOT EXISTS byreviewer ON ratings(member);
      CREATE INDEX IF NOT EXISTS byowner ON maps(owner);`)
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
      const p = await req.json().catch(()=>null)
      ok(p && typeof p.action==='string' && p.action.length<=48,'Invalid request',400)
      const a = p.action,
        now = Date.now(),
        q = this.q,
        one = this.one
      const tokens = (
        (req.headers.get('Cookie') || '').match(
          /(?:^|; *)__Host-di6=([a-f0-9.]+)/,
        )?.[1] || ''
      )
        .split('.')
        .filter((x) => x.length === 48)
        .slice(0, 3)
      const hashes = await Promise.all(tokens.map(digest))
      const session = hashes[0] || ''
      function saved() {
        const rows = []
        hashes.forEach((hash, i) => {
          const u = one(
            'SELECT id,display,accent,avatar FROM sessions JOIN accounts ON who=id WHERE hash=? AND expires>? AND blocked=0',
            hash,
            Date.now(),
          )
          if (u && !rows.some((v) => v.id === u.id))
            rows.push({ ...u, token: tokens[i], hash })
        })
        return rows
      }
      const jar = (list) => list.map((x) => x.token).join('.')
      if (a === 'devices')
        return reply(
          saved().map(({ id, display, accent, avatar }) => ({ id, display, accent, avatar })),
        )
      if (a === 'switch' || a === 'forget') {
        const list = saved(),
          match = list.find((x) => x.id === p.name)
        ok(match, 'Session expired. Sign in again.', 403)
        const rest = list.filter((x) => x !== match)
        if (a === 'forget') q('DELETE FROM sessions WHERE hash=?', match.hash)
        return reply({}, 200, jar(a === 'switch' ? [match, ...rest] : rest))
      }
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
          enc.encode((['yuyh','decayindex'].includes(name) ? 'vibecodrr' : name) + ':' + proof),
        )
        return (name==='decayindex'?'official:':'') + Array.from(new Uint8Array(bytes), (x) =>
          x.toString(16).padStart(2, '0'),
        ).join('')
      }
      if (a === 'recover') {
        this.rate('recover' + ip, 10, 60000)
        const hash = await digest(str(p.token, 48))
        const record = one(
          'SELECT who FROM recoveries WHERE hash=?1 AND expires>?2 UNION ALL SELECT who FROM backup_keys WHERE hash=?1',
          hash,
          Date.now(),
        )
        ok(
          record && record.who === handle(p.name),
          'Invalid username or expired recovery link',
        )
        const next = await password(record.who, p.proof)
        return tx(() => {
          ok(
            one(
              'SELECT who FROM recoveries WHERE hash=?1 AND expires>?2 UNION ALL SELECT who FROM backup_keys WHERE hash=?1',
              hash,
              Date.now(),
            ),
            'Link expired',
          )
          q('UPDATE accounts SET secret=? WHERE id=?', next, record.who)
          q('DELETE FROM sessions WHERE who=?', record.who)
          return reply({})
        })
      }
      if (a === 'signupConfig') return reply({siteKey:this.env.TURNSTILE_SITE_KEY || '',ownerHandle:this.ownerId})
      if (['apply','issue','cancelCode','invite','cancelInvite','decision','revokeInvite'].includes(a))
        return reply({error:'Access codes have retired. Refresh and create an account.'},403)
      if (['login', 'join'].includes(a)) {
        if (a === 'join') {
          this.rate('signup:'+ip, 12, 3600000)
          const host = new URL(req.headers.get("Origin")).hostname
          const secret = this.env.TURNSTILE_SECRET
          const local = (host === 'localhost' || host === '127.0.0.1') && this.env.TURNSTILE_SITE_KEY === '1x00000000000000000000AA'
          ok(secret && this.env.TURNSTILE_SITE_KEY &&
            (local || (host === 'decayindex.co.uk' && !secret.includes('000000000000000000'))),
            'Registration temporarily unavailable.',503)
          ok(typeof p.challenge === 'string' && p.challenge.length > 0 && p.challenge.length <= 2048, 'Complete the security check.')
          const body = new URLSearchParams({secret, response:p.challenge})
          if (req.headers.has('cf-connecting-ip')) body.set('remoteip',req.headers.get('cf-connecting-ip'))
          const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',
            {method:'POST',body,signal:AbortSignal.timeout(10000)}).then(r=>r.json()).catch(()=>null)
          ok(result?.success === true && ((local && result.metadata?.result_with_testing_key) ||
            (result.hostname === host && result.action === 'signup')), 'Security check failed. Please try again.')
        }
        if(a==='join')ok(p.adult===true && p.terms==='uk1','Read and accept the current terms to join.',400)
        this.rate('signin' + ip, 25, 60000)
        const name = handle(p.name)
        if(a==='join')ok(!inappropriateName(name),'Please choose a different username. Offensive names are not allowed.',400)
        const verified = await password(name, p.proof)
        const cookie = random(),
          ch = await digest(cookie)
        return tx(() => {
          const account = one('SELECT * FROM accounts WHERE id=?', name)
          if (a === 'login') {
            if (!account || account.secret !== verified) {
              ok(false, 'Check your username and password.')
            }
            ok(!account.blocked, 'This account has been suspended.')
          } else {
            ok(
              !account &&
                ![
                  'admin',
                  'administrator','vibecodrr','yuyh',
                  'owner',
                  'decayindex',
                  'support',
                ].includes(name),
              'Choose another username.',
              409,
            )
            const code = p.affiliate ? handle(p.affiliate) : null
            if (code) {
              ok(code !== name && one('SELECT id FROM accounts WHERE id=? AND blocked=0',code),'Invalid affiliate code',400)
              ok(!saved().some(x=>x.id===code),'Choose a code from another member or leave blank.',400)
            }
            this.rate('created:'+ip, 5, day)
            q('INSERT INTO accounts(id,secret,created,sponsor,introduced) VALUES(?,?,?,?,0)',name,verified,now,code)
            const [country,city]=JSON.parse(decodeURIComponent(req.headers.get('X-Signup-Area')||'[]'))
            if(country||city)q('INSERT INTO signup_area VALUES(?,?,?)',name,(country||'').slice(0,2),(city||'').slice(0,100))
            if(one('SELECT count(*) n FROM pioneers').n<100){
              const og=one("SELECT id FROM ranks WHERE lower(trim(title))='og'")
              if(og){
                q('INSERT OR IGNORE INTO pioneers VALUES(?)',name)
                q('UPDATE accounts SET badges=json_array(?) WHERE id=?',og.id,name)
              }
            }
            if (code) {
              this.rate('affiliate:'+ip+':'+code, 1,day)
              change(q,one,ok,code,10,'Referral',name,'ref:'+name)
            }
            q('INSERT INTO agreements VALUES(?,?,?)',name,p.terms,now)
            q('DELETE FROM applications WHERE id=?', name)
          }
          const others = saved().filter((x) => x.id !== name)
          ok(
            others.length < 3,
            'Remove a saved account before adding another.',
            409,
          )
          for (const x of saved())
            if (x.id === name) q('DELETE FROM sessions WHERE hash=?', x.hash)
          q('DELETE FROM sessions WHERE expires<?', now)
          q('INSERT INTO sessions VALUES(?,?,?)', ch, name, now + 30 * day)
          q('UPDATE accounts SET seen=? WHERE id=?', now, name)
          return reply({ id: name }, 200, jar([{ token: cookie }, ...others]))
        })
      }
      if (a === 'logout') {
        if (p.acting)
          ok(
            one(
              'SELECT who FROM sessions WHERE hash=? AND who=?',
              session,
              p.acting,
            ),
            'Account switched. Reload the page.',
            401,
          )
        q('DELETE FROM sessions WHERE hash=?', session)
        return reply({}, 200, jar(saved()))
      }
      const user = one(
        'SELECT accounts.* FROM accounts JOIN sessions ON who=id WHERE hash=? AND expires>? AND blocked=0',
        session,
        now,
      )
      ok(user, 'Sign in to continue', 401)
      const who = user.id,
        owner = who === this.ownerId,
        staff = owner
      const grants = ['members', 'forum', 'spots']
      const permissions = owner ? grants : []
      const can = key => permissions.includes(key)
      const admin = can('members')
      if (p.acting)
        ok(p.acting === who, 'Account switched. Reload the page.', 401)
      if(a==='acceptTerms'){
        ok(p.adult===true && p.terms==='uk1','Confirm your age and read the terms',400)
        q('INSERT OR IGNORE INTO agreements VALUES(?,?,?)',who,p.terms,now)
        return reply({})
      }
      if(a==='myRequests') return reply({items:q('SELECT * FROM requests WHERE who=? ORDER BY id DESC LIMIT 50',who)})
      if(a==='supportRequest'){
        this.rate('support:'+who,10,3600000)
        ok(['Erasure','Access','Correction','Objection','Safety','Copyright','Appeal','Bug','Content','Privacy complaint','Donation verification'].includes(p.category),'Choose a request type',400)
        const details=str(p.details||'',1400,p.category==='Erasure'?0:1)
        if(p.category==='Erasure')ok(p.confirm===who,'Type your username to confirm',400)
        const item=one('INSERT INTO requests(who,category,details,created) VALUES(?,?,?,?) RETURNING id',who,p.category,details,now)
        return reply(item)
      }
      if(a==='myReports') return reply({items:q("SELECT * FROM requests WHERE who=? AND category IN ('Safety','Copyright','Appeal','Bug','Content') ORDER BY id DESC LIMIT 50",who)})
      if(a==='reportQueue'){
        ok(owner)
        return reply({items:q("SELECT * FROM requests WHERE resolved IS NULL AND category IN ('Safety','Copyright','Appeal','Bug','Content') ORDER BY category='Safety' DESC,id LIMIT 100")})
      }
      if(a==='requestQueue'){
        ok(owner)
        return reply({items:q("SELECT * FROM requests WHERE resolved IS NULL AND category NOT IN ('Safety','Copyright','Appeal','Bug','Content') ORDER BY id LIMIT 100")})
      }
      if(a==='respondRequest'){
        ok(owner)
        ok(Number.isSafeInteger(p.id),'Invalid request',400)
        return tx(()=>{
          const ticket=one('UPDATE requests SET resolved=?,answer=? WHERE id=? AND resolved IS NULL RETURNING who,category',now,str(p.answer,1400),p.id)
          ok(ticket,'Already closed',409)
          if(p.awardDonator===true){
            ok(ticket.category==='Donation verification','Wrong request type',400)
            const rank=one("SELECT id FROM ranks WHERE lower(trim(title))='donator'")
            const account=one('SELECT badges FROM accounts WHERE id=?',ticket.who)
            ok(rank && account,'Check the Donator role and account first.',409)
            const badges=[...new Set([...JSON.parse(account.badges),rank.id])]
            ok(badges.length<=12,'Remove a role first. Maximum 12.',409)
            q('UPDATE accounts SET badges=? WHERE id=?',JSON.stringify(badges),ticket.who)
          }
          return reply({})
        })
      }
      if(a.startsWith('dm'))return reply(direct({q,one,p,who,ok,str:checkedText,handle,tx,now,rate:this.rate.bind(this)}))
      if (['email','resetLink','backupKey','revokeOthers'].includes(a)) {
        this.rate('email' + who, 6, 60000)
        const current = await password(who, p.current)
        ok(
          one(
            'SELECT who FROM sessions JOIN accounts ON id=who WHERE hash=? AND secret=? AND blocked=0 AND expires>?',
            session,
            current,
            Date.now(),
          ),
          'Check your password',
        )
        if(a==='backupKey'){
          const token=random(), hash=await digest(token)
          ok(one('SELECT id FROM accounts WHERE id=? AND secret=? AND blocked=0',who,current))
          q('INSERT OR REPLACE INTO backup_keys VALUES(?,?)',who,hash)
          return reply({token})
        }
        if(a==='revokeOthers'){
          q('DELETE FROM sessions WHERE who=? AND hash<>?',who,session)
          return reply({})
        }
        if (a === 'email') {
          const email = str(p.email || '', 254, 0)
          ok(
            !email || /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email),
            'Check your email address.',
            400,
          )
          q('UPDATE accounts SET recovery=? WHERE id=?', email, who)
          return reply({})
        }
        ok(owner && p.verified === true && handle(p.name) !== who)
        const target = one(
          'SELECT recovery FROM accounts WHERE id=? AND blocked=0',
          handle(p.name),
        )
        ok(
          target?.recovery && target.recovery === p.email,
          'Check the registered address again.',
        )
        const token = random(),
          hash = await digest(token)
        ok(
          one(
            'SELECT id FROM accounts WHERE id=? AND recovery=? AND blocked=0',
            handle(p.name),
            p.email,
          ),
        )
        q(
          'INSERT OR REPLACE INTO recoveries VALUES(?,?,?)',
          handle(p.name),
          hash,
          Date.now() + 900000,
        )
        return reply({ token })
      }
      if (now - user.seen > 300000)
        q('UPDATE accounts SET seen=? WHERE id=?', now, who)
      if(['buy','equip','adjustCoins','startDraw','endDraw','enterDraw','donate'].includes(a))
        return reply({error:'Coins are earn-only.'},403)
      if(a==='wallet') return reply(wallet(q,one,who))
      if(a==='security') return reply({
        hasKey:!!one('SELECT who FROM backup_keys WHERE who=?',who),
        devices:one('SELECT count(*) n FROM sessions WHERE who=? AND expires>?',who,now).n
      })
      if (['spot','post','import','newMap','share','updateProfile','rateSpot','follow'].includes(a))
        this.rate('write:'+who,45,60000)
      if (a === 'check') return reply({
        who, newUpdates:hasUpdates(one,user,now),
        unread:one('SELECT count(*) n FROM threads WHERE member=? AND unread>0',who).n
      })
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

      const fields =
        'id,display,bio,region,accent,avatar,cover,created,badges,links,style,cosmetics,' +
        "(SELECT count(*) FROM spots WHERE author=accounts.id AND map='public') publicPins," +
        "(SELECT count(*) FROM coin_log WHERE who=accounts.id AND reason='Highly rated') acclaimed," +
        "(SELECT min(count(*),7) FROM coin_log WHERE who=accounts.id AND reason='Daily login') visits," +
        "(SELECT min(count(*),1) FROM coin_log WHERE who=accounts.id AND reason='Referral') recruits"
      const profile = (id) =>
        one('SELECT ' + fields + ' FROM accounts WHERE id=? AND blocked=0', id)
      const ranks = () => q('SELECT * FROM ranks ORDER BY rowid')
      const posters = () => q(`SELECT author, count(*) total FROM posts
        JOIN accounts ON accounts.id=posts.author WHERE parent='' AND blocked=0
        GROUP BY author ORDER BY total DESC, max(posts.created), author LIMIT 10`)
      const mediaRole = () => one("SELECT * FROM ranks WHERE lower(title)='media'")
      const hasMedia = account => JSON.parse(account.badges).includes(mediaRole()?.id)
      const mediaState = () => hasMedia(user) ? 'approved' :
        one('SELECT state FROM media_requests WHERE who=?', who)?.state || ''
      if (a === 'applyMedia') {
        this.rate('mediaRequest'+who, 5, 60000)
        const username = str(p.username, 61).replace(/^@/, '')
        ok(!inappropriateName(username),'Choose a different social username.',400)
        ok(['Instagram','TikTok','YouTube','X','GitHub'].includes(p.platform) &&
          /^[a-zA-Z0-9_.-]{1,60}$/.test(username) && !/^\.+$/.test(username),
          'Enter your username, without a link.', 400)
        ok(!['approved','pending'].includes(mediaState()), 'Already approved or awaiting review.', 409)
        q("INSERT OR REPLACE INTO media_requests VALUES(?,?,?,?,'pending')", who, p.platform, username, now)
        return reply({})
      }
      const mediaFor = (id) =>
        q('SELECT id FROM images WHERE parent=? ORDER BY rowid', id).map(
          (x) => x.id,
        )
      const gallery = (x) => ({ ...x, photos: mediaFor(x.id) })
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
        if (record.kind === 'comment') {
          const spot = one(
            'SELECT map FROM spots JOIN comments ON spots.id=comments.spot WHERE comments.id=?',
            record.parent,
          )
          ok(spot)
          map(spot.map)
        } else if (record.kind === 'spot') {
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
              'Cross-Origin-Resource-Policy': 'same-site',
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
          posters: posters(),
        })
      if (a === 'profile') {
        const id = handle(p.name || who),
          person = can('members')
            ? one('SELECT ' + fields + ',blocked FROM accounts WHERE id=?', id)
            : profile(id)
        ok(person, 'Member unavailable', 404)
        const offset=p.offset??0
        ok(Number.isSafeInteger(offset) && offset>=0 && offset<=1000000,'Invalid page',400)
        const images = '(SELECT json_group_array(id ORDER BY rowid) FROM images WHERE parent=x.id) AS photos'
        const unpack=x=>({...x,photos:JSON.parse(x.photos)})
        const publicPosts=()=>q(
          `SELECT x.id,x.title,x.body,x.created,x.parent,x.kit,${images} FROM posts x
           WHERE author=? ORDER BY created DESC,x.rowid DESC LIMIT 30 OFFSET ?`,id,offset,
        ).map(unpack)
        const publicSpots=()=>q(
          `SELECT x.id,x.title,x.updated,x.placeType,x.risk,${images} FROM spots x
           WHERE x.map='public' AND author=? ORDER BY updated DESC,x.rowid DESC LIMIT 30 OFFSET ?`,id,offset,
        ).map(unpack)
        // Join through public contributions only, never profile art, private
        // map pins, DMs or media from a map the viewer hasn't joined.
        const album=()=>q(
          `SELECT i.id,work.target,work.kind,work.title FROM (
            SELECT id,CASE WHEN parent='' THEN id ELSE parent END target,
              'forum' kind,title,created stamp FROM posts WHERE author=?
            UNION ALL
            SELECT id,id target,'places' kind,title,updated stamp FROM spots WHERE author=? AND map='public'
          ) work JOIN images i ON i.parent=work.id
          ORDER BY work.stamp DESC,i.rowid DESC LIMIT 37 OFFSET ?`,id,id,offset)
        if(p.section==='posts')return reply({posts:publicPosts()})
        if(p.section==='spots')return reply({spots:publicSpots()})
        if(p.section==='photos')return reply({photos:album()})
        return reply({
          person,
          mediaState: id === who ? mediaState() : undefined,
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
          posters: posters(),
          posts:publicPosts(),
          spots:publicSpots(),
          photos:album(),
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
          (who === id || owner) &&
            one('SELECT id FROM accounts WHERE id=?', id),
        )
        ok(/^#[0-9a-f]{6}$/i.test(p.accent), 'Choose a colour', 400)
        return tx(() => {
          if (p.style) {
            const { tagline, interests, theme, shape, tab, position } = p.style
            ok(
              ['graphite', 'pine', 'ink', 'plum'].includes(theme) &&
                ['round', 'square'].includes(shape) &&
                ['portfolio', 'activity', 'places'].includes(tab) &&
                (['top', 'center', 'bottom'].includes(position) || (typeof position==='string' && /^(100|[0-9]{1,2})% (100|[0-9]{1,2})%$/.test(position))),
              'Choose valid profile options',
              400,
            )
            q(
              'UPDATE accounts SET style=? WHERE id=?',
              JSON.stringify({
                theme,
                shape,
                tab,
                position,
                tagline: str(tagline || '', 90, 0),
                interests: str(interests || '', 130, 0),
              }),
              id,
            )
          }
          if (p.links) {
            const links = {}
            for (const [key, host] of Object.entries({
              instagram: 'instagram.com',
              youtube: 'youtube.com',
              tiktok: 'tiktok.com',
              x: 'x.com',
              github: 'github.com',
            })) {
              const v = p.links[key]?.trim()
              if (!v) continue
              ok(
                /^[a-z0-9_.-]{1,60}$/i.test(v) && !/^\.+$/.test(v),
                'Enter a username without @ or a URL',
                400,
              )
              ok(!inappropriateName(v),'Choose a different social username.',400)
              links[key] =
                'https://' +
                host +
                '/' +
                (['youtube', 'tiktok'].includes(key) ? '@' : '') +
                v
            }
            q(
              'UPDATE accounts SET links=? WHERE id=?',
              JSON.stringify(links),
              id,
            )
          }
          const display = str(p.display || id, 36),
            bio = checkedText(p.bio || '', 480, 0),
            region = checkedText(p.region || '', 60, 0)
          ok(!inappropriateName(display) || display===one('SELECT display FROM accounts WHERE id=?',id).display,
            'Please choose a different display name. Offensive names are not allowed.',400)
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
      if (a === 'introduced') {
        q('UPDATE accounts SET introduced=1 WHERE id=?', who)
        return reply({})
      }
      if (a === 'home') tx(()=>{
        earn(q,one,ok,who,2,'Daily login','daily:'+who+':'+Math.floor(now/86400000))
        user.coins=one('SELECT coins FROM accounts WHERE id=?',who).coins
      })
      const manages = (m) =>
        m.owner === who ||
        !!one(
          'SELECT who FROM members WHERE who=? AND map=? AND accepted=1 AND manager=1',
          who,
          m.id,
        )
      const mapSnapshot = id => {
        const m = map(id)
        return {
          id: m.id,
          spots: q(
            `SELECT s.*, EXISTS(SELECT 1 FROM bookmarks WHERE member=?1 AND spot=s.id) saved,
             EXISTS(SELECT 1 FROM spot_visits WHERE member=?1 AND spot=s.id) visited,
             EXISTS(SELECT 1 FROM ratings WHERE member=?1 AND spot=s.id) reviewed,
             EXISTS(SELECT 1 FROM comments WHERE spot=s.id) discussed,
             (SELECT round(avg(stars),1) FROM ratings JOIN accounts ON accounts.id=ratings.member WHERE spot=s.id AND member<>s.author AND blocked=0) average, (SELECT json_group_array(id) FROM images WHERE parent=s.id) photos FROM spots s WHERE map=? ORDER BY updated DESC`,
            who, m.id,
          ).map((x) => ({ ...x, photos: JSON.parse(x.photos) })),
          manage: manages(m),
          members: manages(m)
            ? q('SELECT who,accepted,manager FROM members WHERE map=?', m.id)
            : [],
        }
      }
      if (a === 'home') {
        const maps = q(
          "SELECT m.*, (SELECT COUNT(*) FROM spots WHERE map=m.id) AS count FROM maps m WHERE kind='public' OR owner=? OR id IN(SELECT map FROM members WHERE who=? AND accepted=1) ORDER BY kind='public' DESC,title",
          who,
          who,
        )
        return reply({
          who,
          admin,
          permissions,
          needsAgreement:!one("SELECT who FROM agreements WHERE who=? AND version='uk1'",who),
          welcome: !user.introduced,
          mediaState: mediaState(),
          owner,
          newUpdates:hasUpdates(one,user,now),
          unread:one('SELECT count(*) n FROM threads WHERE member=? AND unread>0',who).n,
          coins:user.coins,
          staff,
          me: profile(who),
          recovery: user.recovery,
          ranks: ranks(),
          posters: posters(),
          maps,
          ...(typeof p.includeMap === 'string' && maps.length ? {
            snapshot: mapSnapshot((maps.find(m => m.id === p.includeMap) || maps[0]).id),
          } : {}),
          inbox: q(
            'SELECT * FROM maps WHERE id IN (SELECT map FROM members WHERE who=? AND accepted=0)',
            who,
          ),
        })
      }

      if (a==='library'||a==='updates'||a==='readUpdates') {
        this.rate('collections:'+who,90,60000)
        if(a==='library')return reply(library({q,who,p,ok,str}))
        if(a==='updates')return reply(updates(q,user,now))
        ok(Number.isSafeInteger(p.until)&&p.until>=0&&p.until<=now,'Invalid update time',400)
        q('UPDATE accounts SET readUntil=max(readUntil,?) WHERE id=?',p.until,who)
        return reply({ok:true})
      }
      if (a === 'bulkVisits') {
        ok(typeof p.visited==='boolean' && Array.isArray(p.ids) && p.ids.length>0 && p.ids.length<=500 &&
          p.ids.every(id=>typeof id==='string' && id.length<=64),'Choose up to 500 spots',400)
        this.rate('bulkVisits:'+who,15,60000)
        const ids=JSON.stringify(p.ids)
        tx(()=>{
          const owned=one("SELECT count(*) n FROM spots WHERE map='public' AND author=? AND id IN (SELECT value FROM json_each(?))",who,ids)
          ok(owned.n===p.ids.length,'Choose only your own public spots')
          if (p.visited) {
            q('INSERT OR IGNORE INTO spot_visits(member,spot) SELECT ?,value FROM json_each(?)',who,ids)
            q('INSERT OR IGNORE INTO shared_visits(member,spot) SELECT ?,value FROM json_each(?)',who,ids)
          } else {
            q('DELETE FROM spot_visits WHERE member=? AND spot IN (SELECT value FROM json_each(?))',who,ids)
          }
        })
        return reply({visited:p.visited})
      }
      if (['placePage', 'comment', 'uncomment', 'setVisited', 'rateSpot', 'bookmark'].includes(a)) {
        const x = one('SELECT * FROM spots WHERE id=?', str(p.id, 64))
        ok(x, 'Place unavailable', 404)
        const m = map(x.map)
        if (a === 'bookmark') {
          ok(typeof p.saved==='boolean','Choose a bookmark state',400)
          this.rate('bookmark:'+who,90,60000)
          if(p.saved) q('INSERT OR IGNORE INTO bookmarks VALUES(?,?,?)',who,x.id,now)
          else q('DELETE FROM bookmarks WHERE member=? AND spot=?',who,x.id)
          return reply({saved:p.saved})
        }
        if (a === 'setVisited') {
          ok(m.kind === 'public')
          ok(typeof p.visited==='boolean','Choose a visit status',400)
          this.rate('spotVisit:'+who,60,60000)
          tx(()=>{
            if (!p.visited) return q('DELETE FROM spot_visits WHERE member=? AND spot=?',who,x.id)
            q('INSERT OR IGNORE INTO spot_visits(member,spot) VALUES(?,?)',who,x.id)
            if (p.share===true) q('INSERT OR IGNORE INTO shared_visits(spot,member) VALUES(?,?)',x.id,who)
          })
          return reply({visited:p.visited})
        }
        if (a === 'rateSpot') {
          ok(m.kind === 'public')
          ok(x.author!==who,'You cannot rate your own spot.')
          this.rate('rating' + who, 40, 60000)
          ok(
            Number.isInteger(p.stars) && p.stars >= 0 && p.stars <= 5,
            'Choose 1 to 5 stars',
            400,
          )
          return tx(()=>{
          if (p.stars)
            q(
              'INSERT OR REPLACE INTO ratings VALUES(?,?,?)',
              x.id,
              who,
              p.stars,
            )
          else q('DELETE FROM ratings WHERE spot=? AND member=?', x.id, who)
          if(who!==x.author && p.stars>=4 && one(`SELECT count(*) n FROM ratings JOIN accounts ON member=id
            WHERE spot=? AND member<>? AND blocked=0 HAVING count(*)>=2 AND avg(stars)>=4`,x.id,x.author))
            earn(q,one,ok,x.author,5,'Highly rated','rated:'+x.id,5)
          return reply({})
          })
        }
        if (a === 'placePage')
          return reply({
            spot: gallery(x),
            saved:!!one("SELECT 1 FROM bookmarks WHERE member=? AND spot=?",who,x.id),
            visitors:m.kind==='public'?this.q("SELECT v.member FROM shared_visits v JOIN accounts a ON a.id=v.member WHERE v.spot=? AND a.blocked=0 ORDER BY v.member",x.id).map(r=>r.member):[],
            visited:!!one("SELECT 1 FROM spot_visits WHERE member=? AND spot=?",who,x.id),
            rating: one(
              'SELECT round(avg(stars),1) average,count(*) votes,max(case when member=? then stars else 0 end) mine FROM ratings JOIN accounts ON accounts.id=ratings.member WHERE spot=? AND member<>? AND blocked=0',
              who,
              x.id,x.author,
            ),
            comments: q(
              'SELECT * FROM comments WHERE spot=? ORDER BY created DESC',
              x.id,
            ).map(gallery),
            manage: manages(m) || (can('spots') && m.kind === 'public'),
          })
        this.rate('comment' + who, 15, 60000)
        return tx(() => {
          if (a === 'comment') {
            const id = random()
            q(
              'INSERT INTO comments VALUES(?,?,?,?,?)',
              id,
              x.id,
              who,
              checkedText(p.body, 2000),
              now,
            )
            attach(id, 'comment', p.photos)
          } else {
            const c = one(
              'SELECT * FROM comments WHERE id=? AND spot=?',
              str(p.comment, 64),
              x.id,
            )
            ok(
              c &&
                (c.author === who ||
                  manages(m) ||
                  (can('spots') && m.kind === 'public')),
            )
            q('DELETE FROM images WHERE parent=?', c.id)
            q('DELETE FROM comments WHERE id=?', c.id)
          }
          return reply({})
        })
      }
      if (a === 'map') return reply(mapSnapshot(p.map))
      if (['find', 'place', 'heights', 'atlas'].includes(a)) {
        this.rate(
          a + (a === 'heights' && p.live ? 'Live' : '') + who,
          a === 'place' ? 25 : a === 'atlas' ? 8 : 1,
          a === 'place' || a === 'atlas' ? 30000 : a === 'heights' && !p.live ? 800 : 8000,
        )
        return reply(await search(p))
      }
      if (a === 'forum' || a === 'thread') {
        // Fetch reactions and ordered gallery IDs alongside posts in a single query.
        const details = `p.*,
          (SELECT json_group_array(id ORDER BY rowid) FROM images WHERE parent=p.id) AS photos,
          (SELECT count(*) FROM likes WHERE post=p.id) AS likes,
          EXISTS(SELECT 1 FROM likes WHERE post=p.id AND member=?) AS liked`
        // Keep legacy feeds intact. The 1.1 client searches the whole board and
        // only fetches the authors and media IDs needed for the current page.
        const browsing = a === 'forum' && p.browse === true && p.withAuthors === true
        const browse = () => {
          const where = ["p.parent=''", "(p.kit!='')=?"]
          const args = [who,p.kit === true ? 1 : 0]
          const term = str(p.search ?? '',100,0)
          if (term) {
            where.push("instr(lower(p.title || ' ' || p.body || ' @' || p.author || ' ' || p.kit || ' ' || coalesce(p.gear,'')),lower(?)) > 0")
            args.push(term)
          }
          if (p.kit && p.category) {
            where.push("p.kit=?")
            args.push(str(p.category,32))
          }
          if (p.mine === true) {
            where.push('p.author=?')
            args.push(who)
          }
          if (p.unanswered === true) where.push("NOT EXISTS(SELECT 1 FROM posts r WHERE r.parent=p.id)")
          if (p.photos === true) where.push("EXISTS(SELECT 1 FROM images WHERE parent=p.id)")
          const offset = p.offset ?? 0
          ok(Number.isSafeInteger(offset) && offset>=0 && offset<=1000000,'Invalid page',400)
          const order = p.order === 'likes' ? 'likes DESC,' : p.order === 'replies' ? 'replies DESC,' : ''
          return q(`SELECT ${details}, (SELECT count(*) FROM posts WHERE parent=p.id) AS replies
            FROM posts p WHERE ${where.join(' AND ')}
            ORDER BY ${order} p.created DESC,p.rowid DESC LIMIT 21 OFFSET ?`,...args,offset)
        }
        const rows = (browsing ? browse() : a === 'forum' ? q(
          `SELECT ${details}, (SELECT count(*) FROM posts WHERE parent=p.id) AS replies
           FROM posts p WHERE parent='' AND (kit!='')=? ORDER BY created DESC LIMIT 150`,
          who, p.kit === true ? 1 : 0,
        ) : q(
          `SELECT ${details} FROM posts p WHERE id=? OR parent=? ORDER BY parent,created,p.rowid`,
          who, str(p.id, 64), p.id,
        )).map(x => ({...x,photos:JSON.parse(x.photos)}))
        if (p.withAuthors !== true) return reply(rows)
        const more = browsing && rows.length > 20
        if (more) rows.pop()
        const ids = [...new Set(rows.map(row => row.author))]
        const users = ids.length ? q(
          'SELECT ' + fields + ' FROM accounts WHERE blocked=0 AND id IN (SELECT value FROM json_each(?))',
          JSON.stringify(ids),
        ) : []
        return reply({ rows, users, ranks: ranks(), posters: posters(), more })
      }
      if (a === 'import') this.rate('import' + who, 150, 60000)
      else if (a==='admin'||a==='testModeration') {
        ok(owner)
        this.rate(a+':'+who,60,60000)
      } else this.rate('write' + who, 45, 60000)
      if (a === 'newMap') {
        ok(['private', 'shared'].includes(p.kind))
        const id = random()
        q(
          'INSERT INTO maps(id,title,owner,kind) VALUES(?,?,?,?)',
          id,
          checkedText(p.title, 64),
          who,
          p.kind,
        )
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
      if (
        ['share', 'remove', 'deleteMap', 'mapSettings', 'manager'].includes(a)
      ) {
        const m = map(p.map)
        ok(manages(m) && m.kind !== 'public')
        if (a === 'mapSettings') {
          ok(/^#[0-9a-f]{6}$/i.test(p.color))
          q(
            'UPDATE maps SET title=?,description=?,color=?,kind=? WHERE id=?',
            checkedText(p.title, 64),
            checkedText(p.description || '', 240, 0),
            p.color,
            p.shared ? 'shared' : m.kind,
            m.id,
          )
          return reply({})
        }
        if (a === 'manager') {
          ok(m.owner === who)
          q(
            'UPDATE members SET manager=? WHERE map=? AND who=? AND accepted=1',
            p.enabled ? 1 : 0,
            m.id,
            handle(p.name),
          )
          return reply({})
        }
        if (a === 'deleteMap') ok(m.owner === who)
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
            name !== m.owner &&
            (m.owner === who ||
              !one(
                'SELECT who FROM members WHERE manager=1 AND map=? AND who=?',
                m.id,
                name,
              )) &&
            who !== name &&
            one('SELECT id FROM accounts WHERE id=? AND blocked=0', name),
          'Choose another active member',
        )
        q(
          a === 'share'
            ? 'INSERT OR IGNORE INTO members(map,who,accepted) VALUES(?,?,0)'
            : 'DELETE FROM members WHERE map=? AND who=?',
          m.id,
          name,
        )
        return reply({})
      }
      // Run inside the spot transaction so failures and duplicate imports do not consume slots.
      const reservePublicSpot=()=>{
        const pause=one('SELECT until_ms FROM posting_pauses WHERE member=?',who)
        ok(!pause||pause.until_ms<=now,'Public posting is temporarily paused for your account.',403)
        q('DELETE FROM public_adds WHERE at<=?',now-3600000)
        for(const {minutes,max} of spotLimits){
          const windowMs=minutes*60000
          const usage=one('SELECT count(*) n,min(at) oldest FROM public_adds WHERE member=? AND at>?',who,now-windowMs)
          if(usage.n>=max)ok(false,'Public map limit of '+max+' spots per '+minutes+' min. Try again in '+Math.ceil((usage.oldest+windowMs-now)/60e3)+' min. For imports, use smaller batches. No spots from this request were saved.',429)
        }
        q('INSERT INTO public_adds VALUES(?,?)',who,now)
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
        if(m.kind==='public')ok(p.points.length<=spotLimits[0].max,'Import up to 5 public spots at a time.',400)
        let added = 0
        this.ctx.storage.transactionSync(() => {
          for (const x of p.points) {
            if (!validPoint(x?.lat, x?.lon)) continue
            const title = checkedText(x.title, 90)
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
            if(m.kind==='public')reservePublicSpot()
            q(
              'INSERT INTO spots(id,map,author,title,note,lat,lon,updated,placeType,risk) VALUES(?,?,?,?,?,?,?,?,?,?)',
              random(),
              m.id,
              who,
              title,
              checkedText(x.note || '', 1200, 0),
              x.lat,
              x.lon,
              now,
              validPlaceTypes.has(x.placeType)?x.placeType:'',
              Number.isInteger(x.risk)&&x.risk>=0&&x.risk<=5?x.risk:0,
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
          ok(x && (m.kind !== 'public' || x.author === who || can('spots')))
          if (a === 'deleteSpot') {
            q('DELETE FROM images WHERE parent=?', p.id)
            q('DELETE FROM spots WHERE id=?', p.id)
            return reply({})
          }
        }
        ok(a === 'spot' && validPoint(p.lat, p.lon), 'Check latitude (−90 to 90) and longitude (−180 to 180)', 400)
        const fields = [
          checkedText(p.title, 90),
          checkedText(p.note || '', 1200, 0),
          p.lat,
          p.lon,
          now,
        ]
        const sid = p.id || random()
        return tx(() => {
          if (!p.id && m.kind==='public')reservePublicSpot()
          if (p.id)
            q(
              'UPDATE spots SET title=?,note=?,lat=?,lon=?,updated=? WHERE id=?',
              ...fields,
              p.id,
            )
          else
            q(
              'INSERT INTO spots(id,map,author,title,note,lat,lon,updated) VALUES(?,?,?,?,?,?,?,?)',
              sid,
              m.id,
              who,
              ...fields,
            )
          if (p.risk !== undefined) {
            ok(
              Number.isInteger(p.risk) && p.risk >= 0 && p.risk <= 5,
              'Invalid risk level',
              400,
            )
            q('UPDATE spots SET risk=? WHERE id=?', p.risk, sid)
          }
          if (p.placeType!==undefined) {
            ok(validPlaceTypes.has(p.placeType),'Choose a valid place type',400)
            q('UPDATE spots SET placeType=? WHERE id=?',p.placeType,sid)
          }
          if (p.photos) attach(sid, 'spot', p.photos)
          if(!p.id && m.kind==='public')
            earn(q,one,ok,who,3,'Public spot','spot:'+who+':'+Math.round(p.lat*1000)+':'+Math.round(p.lon*1000),3)
          return reply({ id: sid, coins:one('SELECT coins FROM accounts WHERE id=?',who).coins })
        })
      }
      if (a === 'post') {
        const parent = p.parent ? str(p.parent, 64) : ''
        ok(
          !parent ||
            one("SELECT id FROM posts WHERE id=? AND parent=''", parent),
          'Discussion unavailable',
        )
        const kit = parent || !p.kit ? '' : str(p.kit,32)
        ok(!kit || ['Full kit','Lighting','Clothing','Photography','Safety','Other'].includes(kit),'Choose a kit category',400)
        const gear = []
        if(kit){
          ok(Array.isArray(p.gear) && p.gear.length>=1 && p.gear.length<=10,'Add 1 to 10 products',400)
          for(const item of p.gear){
            const name=checkedText(item?.name,100)
            let link=''
            if(item.link){
              let url
              try { url=new URL(str(item.link,1024)) } catch {}
              ok(url?.protocol==='https:' && !url.username && !url.password && url.href.length<=1024,'Use a valid HTTPS product link',400)
              link=url.href
            }
            gear.push({name,link})
          }
        }
        const id = random()
        return tx(() => {
          q(
            'INSERT INTO posts(id,parent,author,title,body,created,kit,gear) VALUES(?,?,?,?,?,?,?,?)',
            id,
            parent,
            who,
            parent ? '' : checkedText(p.title, 120),
            checkedText(p.body, 5000),
            now,kit,JSON.stringify(gear),
          )
          attach(id, 'post', p.photos)
          return reply({ id: parent || id })
        })
      }
      if (a === 'deletePost') {
        const post = one('SELECT author FROM posts WHERE id=?', str(p.id, 64))
        ok(post && (can('forum') || post.author === who))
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
      if(a==='testModeration'){
        ok(owner)
        const mode=p.mode
        ok(['username','display','text'].includes(mode),'Choose a test type',400)
        const value=str(p.value,5000)
        const format=mode==='username'&&!/^[a-z0-9_-]{3,24}$/i.test(value)?'Use 3–24 letters, numbers, underscores or hyphens':
          mode==='display'&&value.length>36?'Display names allow 36 characters':''
        const reason=moderationReason(value,mode)
        return reply({blocked:!!(format||reason),reason:[format,reason].filter(Boolean).join(' · ')})
      }
      if(a==='pausePublic'){
        ok(owner && typeof p.pause==='boolean')
        const id=handle(p.name)
        ok(id!==who && one('SELECT id FROM accounts WHERE id=?',id))
        if(p.pause)q('INSERT OR REPLACE INTO posting_pauses VALUES(?,?)',id,now+86400000)
        else q('DELETE FROM posting_pauses WHERE member=?',id)
        return reply({})
      }
      // Fetch one recovery address only when the owner starts a manual
      // verification. Browsing or filtering the admin list needs no emails.
      if(a==='adminRecovery'){
        ok(owner)
        const id=handle(p.name)
        const contact=one('SELECT recovery FROM accounts WHERE id=?',id)
        ok(id!==who&&contact?.recovery,'Recovery address unavailable',404)
        return reply({recovery:contact.recovery})
      }
      if (a === 'admin')
        return reply({
          spotLimits,
          recentPublic:q("SELECT id,title,author,updated FROM spots WHERE map='public' ORDER BY updated DESC LIMIT 12"),
          pioneers:one('SELECT count(*) n FROM pioneers').n,
          pendingReports:owner?one("SELECT count(*) n FROM requests WHERE resolved IS NULL AND category IN ('Safety','Copyright','Appeal','Bug','Content')").n:undefined,
          pendingRequests:owner?one("SELECT count(*) n FROM requests WHERE resolved IS NULL AND category NOT IN ('Safety','Copyright','Appeal','Bug','Content')").n:undefined,
          mediaRequests: owner ? q("SELECT who,platform,username,media_requests.created FROM media_requests JOIN accounts ON accounts.id=who WHERE state='pending' AND blocked=0 ORDER BY media_requests.created") : [],
          users: !can('members') ? [] : q(
            (owner ? 'SELECT length(coalesce(u.recovery,\'\'))>0 hasRecovery,g.city signupCity,g.country signupCountry,p.until_ms pauseUntil,coalesce(a.n,0) recentPins,coalesce(a.burst,0) burst,' : 'SELECT ') +
              'u.id,staff,display,avatar,badges,blocked,seen,created,sponsor,' + (staff ? 'coins,' : '') + 'region,accent,introduced,(SELECT COUNT(*) FROM comments WHERE author=u.id) comments,(SELECT COUNT(*) FROM ratings WHERE member=u.id) ratings,(SELECT COUNT(*) FROM follows WHERE target=u.id) followers,(SELECT COUNT(*) FROM accounts WHERE sponsor=u.id) referrals,(SELECT COUNT(*) FROM posts WHERE author=u.id) posts,(SELECT COUNT(*) FROM spots WHERE author=u.id) spots,(SELECT COUNT(*) FROM maps WHERE owner=u.id) maps,(SELECT COUNT(*) FROM sessions WHERE who=u.id AND expires>?) sessions FROM accounts u LEFT JOIN signup_area g ON g.member=u.id LEFT JOIN posting_pauses p ON p.member=u.id LEFT JOIN (SELECT member,count(*) n,sum(at>?) burst FROM public_adds WHERE at>? GROUP BY member) a ON a.member=u.id ORDER BY created DESC',
            now,now-spotLimits[0].minutes*60000,now-3600000,
          ),
          ranks: ranks(),
          posters: posters(),
        })
      ok(owner)
      if (a === 'reviewMedia') {
        const id = handle(p.name)
        return tx(() => {
          const request = one("SELECT created FROM media_requests WHERE who=? AND state='pending'", id)
          ok(request && request.created === p.created, 'Already reviewed. Refresh the queue.', 409)
          ok(['approve','decline'].includes(p.decision), 'Choose approve or decline.', 400)
          if (p.decision === 'approve') {
            const member = one('SELECT badges FROM accounts WHERE id=? AND blocked=0', id)
            ok(member, 'Account unavailable', 404)
            let role = mediaRole()
            ok((role?.id || '') === p.role && (role?.permissions || '[]') === p.permissions,
              'Media role changed. Refresh before approving.', 409)
            if (!role) {
              role = { id: random() }
              q("INSERT INTO ranks(id,title,color,fixed,symbol,gradient) VALUES(?,'Media','#ffcc83',0,'camera','#ff86c7')",role.id)
            }
            const badges = [...new Set([...JSON.parse(member.badges),role.id])]
            ok(badges.length <= 12, 'Remove a role first. Maximum 12.', 409)
            q('UPDATE accounts SET badges=? WHERE id=?', JSON.stringify(badges), id)
            q('DELETE FROM media_requests WHERE who=?',id)
          } else q("UPDATE media_requests SET state='declined',username='',platform='' WHERE who=?",id)
          return reply({})
        })
      }
      if (a === 'staff') ok(false,'Only DecayIndex can administer the site.')
      if (a === 'rank') {
        const name = checkedText(p.title, 24)
        if(p.id && one("SELECT id FROM ranks WHERE id=? AND lower(trim(title))='og'",str(p.id,64)))
          ok(name.trim().toLowerCase()==='og','Keep the OG role name for automatic awards.',400)
        const gradient = p.gradient ?? ''
        ok(typeof gradient === 'string' && (!gradient || /^#[a-f0-9]{6}$/i.test(gradient)), 'Invalid gradient', 400)
        const symbol = p.symbol ?? 'check'
        const selected = p.permissions ?? []
        ok(['check','camera','admin','maps','forum','high','star','bolt','crown','compass','layers','people','film','heart','gem','flag','eye','moon','flame','globe','music','trophy','key','aperture','staff','dev','verified'].includes(symbol) &&
          Array.isArray(selected) && selected.length === 0, 'Invalid icon or permissions', 400)
        const rights = JSON.stringify([...new Set(selected)])
        ok(
          typeof p.color === 'string' && /^#[a-f0-9]{6}$/i.test(p.color),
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
          q('UPDATE ranks SET title=?,color=?,symbol=?,permissions=?,gradient=? WHERE id=?', name, p.color, symbol, rights, gradient, p.id)
        } else q('INSERT INTO ranks(id,title,color,fixed,symbol,permissions,gradient) VALUES(?,?,?,0,?,?,?)', random(), name, p.color, symbol, rights, gradient)
        return reply({})
      }
      if (a === 'bulkRank') {
        const role = one('SELECT * FROM ranks WHERE id=?', str(p.id,64))
        ok(role && !role.fixed && role.id !== 'owner','Choose an editable role',400)
        ok(p.mode === 'give' || p.mode === 'remove','Choose give or remove',400)
        ok(Array.isArray(p.names) && p.names.length,'Select members',400)
        const names = [...new Set(p.names.map(handle))]
        const give = p.mode === 'give'
        return tx(() => {
          const rows = q('SELECT id,badges,blocked FROM accounts WHERE id IN (SELECT value FROM json_each(?))',JSON.stringify(names))
          ok(rows.length === names.length,'Member list changed. Refresh and try again.',409)
          const changes = []
          for (const row of rows) {
            const badges = JSON.parse(row.badges)
            if (badges.includes(role.id) === give) continue
            ok(!give || !row.blocked,'Cannot give roles to suspended members.',400)
            ok(!give || badges.length < 12,'@'+row.id+' already has 12 roles. No changes made.',400)
            changes.push([row.id,give ? [...badges,role.id] : badges.filter(id=>id!==role.id)])
          }
          if (changes.length) q(`UPDATE accounts SET badges=json_extract(batch.value,'$[1]')
            FROM json_each(?) AS batch WHERE accounts.id=json_extract(batch.value,'$[0]')`,JSON.stringify(changes))
          return reply({changed:changes.length})
        })
      }
      if (a === 'removeRank') {
        const rank = one('SELECT * FROM ranks WHERE id=?', str(p.id, 64))
        ok(rank && !rank.fixed && rank.title.trim().toLowerCase()!=='og','Cannot delete the automatic OG role.',400)
        tx(() => {
          q('UPDATE accounts SET badges=(SELECT json_group_array(value) FROM json_each(accounts.badges) WHERE value<>?) WHERE badges LIKE ?', rank.id, '%' + rank.id + '%')
          q('DELETE FROM ranks WHERE id=?', rank.id)
        })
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
          JSON.stringify([...new Set(p.ranks)]),
          id,
        )
        return reply({})
      }
      ok(id !== who, 'You cannot disable the owner.')
      if (a === 'block' || a === 'expire') {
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
    const root = 'https://decayindex.co.uk', app = 'https://app.decayindex.co.uk'
    const local = ['localhost','127.0.0.1'].includes(url.hostname)
    if(!local && url.protocol==='http:'){
      url.protocol='https:'
      return Response.redirect(url,308)
    }
    if(!local && ![root,app].includes(url.origin)) return new Response('Unknown host',{status:404})
    const legacy = /; wv\)/.test(req.headers.get('User-Agent')||'') &&
      !req.headers.get('User-Agent').includes('DecayIndexApp/')
    const memberRoute = /^\/(maps|finder|climb|high-points|forum|kit|members|admin|profile|places|invites|wallet|badges|messages|library|updates)(\/[-\w]+)?\/?$/
    if(req.method==='GET'){
      if(url.origin===root && !legacy && url.searchParams.get("standalone")!=="1" && (memberRoute.test(url.pathname)||url.pathname==='/lab/'))
        return Response.redirect(app+url.pathname+url.search,302)
      if(url.origin===app && /^\/login\/?$/.test(url.pathname)) return Response.redirect(root+'/login'+url.search,302)
    }
    if(!local && (url.pathname==='/api'||url.pathname.startsWith('/media/')) && req.method!=='OPTIONS'){
      const key=req.headers.get('cf-connecting-ip')||'unknown'
      const limiter=url.pathname==='/api'?env.API_LIMIT:env.MEDIA_LIMIT
      if(!(await limiter.limit({key})).success)
        return Response.json({error:'Too many requests. Please wait a minute.'},{status:429,headers:{
          'Retry-After':'60','Cache-Control':'no-store',
          ...(req.headers.get('Origin')===app?{'Access-Control-Allow-Origin':app,'Access-Control-Allow-Credentials':'true'}:{})
        }})
    }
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
      const origin=req.headers.get('Origin')
      const cross=url.origin===root && origin===app
      if(!cross && (origin!==url.origin || url.origin===app)) return reply({error:'Invalid origin'},403)
      const cors={
        'Access-Control-Allow-Origin': app,
        'Access-Control-Allow-Credentials':'true',
        'Access-Control-Allow-Methods':'POST',
        'Access-Control-Allow-Headers':'Content-Type',
        'Access-Control-Max-Age':'600',
        'Vary':'Origin',
      }
      if(cross && req.method==='OPTIONS' && req.headers.get('Access-Control-Request-Method')==='POST')
        return new Response(null,{status:204,headers:cors})
      if(req.method!=='POST'||req.headers.get('content-type')!=='application/json')
        return reply({error:'Invalid request'},403)
      const size=Number(req.headers.get('content-length'))
      if(!Number.isSafeInteger(size)||size<=0||size>3500000||req.headers.has('content-encoding'))
        return reply({error:'Invalid request size'},413)
      // Overwrite browser-supplied values at the trusted edge before forwarding.
      const internal=new Request(req)
      internal.headers.set('X-Signup-Area',encodeURIComponent(JSON.stringify([
        req.cf?.country || '',req.cf?.city || ''
      ])))
      const result=await env.HUB.getByName('community-v6').fetch(internal)
      if(!cross) return result
      const response=new Response(result.body,result)
      for(const [key,value] of Object.entries(cors)) response.headers.set(key,value)
      return response
    }
    const memberPage = memberRoute.test(url.pathname) || url.origin === app
    if (
      req.method === 'GET' &&
      (memberRoute.test(url.pathname) || /^\/login\/?$/.test(url.pathname))
    )
      url.pathname = '/'
    const build = /\bDecayIndexApp\/(\d+)/.exec(req.headers.get('User-Agent') || '')
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html') && build && Number(build[1]) < 9) {
      return new Response(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
        <title>Update DecayIndex</title><style>
        body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#0b1511;color:#fff;font:16px/1.55 system-ui}
        main{max-width:24rem;padding:32px}img{width:60px}strong{color:#c3ef87}h1{line-height:1.1}
        a{display:block;border-radius:18px;padding:15px;background:#c3ef87;color:#142016;font-weight:bold;text-align:center;text-decoration:none}
        p{color:#c1cdc6}</style><main><strong>DecayIndex · Android</strong><h1>Update required</h1>
        <p>Install the latest APK over your existing app, then reopen DecayIndex. You can keep your account and maps.</p>
        <a download href="https://decayindex.co.uk/android.apk">Download update</a>
        <p>Or open decayindex.co.uk/android.apk in your browser.</p></main></html>`, {
        headers:{'Content-Type':'text/html;charset=UTF-8','Cache-Control':'private, no-store','Vary':'User-Agent','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"}
      })
    }
    const asset = await env.ASSETS.fetch(new Request(url, req))
    const res = new Response(asset.body, asset)
    if (
      url.pathname.endsWith('/') ||
      /\.(?:css|js|html|apk)$/.test(url.pathname)
    )
      res.headers.set('Cache-Control', 'no-cache')
    if (asset.ok && (
      (/^\/[\w-]+\.(?:js|css)$/.test(url.pathname) && url.pathname !== '/sw.js' && url.searchParams.has('v')) ||
      /^\/(?:[\w-]+\.woff2|mark\.svg|mill\.webp|uk-labels\.json)$/.test(url.pathname)
    )) res.headers.set('Cache-Control', 'public, max-age=86400')
    res.headers.set(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; worker-src 'self' blob:; connect-src 'self' https://decayindex.co.uk https://challenges.cloudflare.com https://tiles.openfreemap.org https://server.arcgisonline.com https://s3.amazonaws.com/elevation-tiles-prod/; frame-src https://www.google.com https://challenges.cloudflare.com; img-src 'self' https://decayindex.co.uk data: https://tile.openstreetmap.org https://server.arcgisonline.com; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    )
    res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.headers.set('X-Content-Type-Options', 'nosniff')
    res.headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=(self)')
    res.headers.set('X-Frame-Options','DENY')
    res.headers.set('Strict-Transport-Security','max-age=31536000')
    if (memberPage && req.method === 'GET' && url.pathname === '/' && asset.ok) {
      return new HTMLRewriter()
        .on('html', { element(el) { el.setAttribute('class', 'launching') } })
        .on('link[as="image"]', { element(el) { el.remove() } })
        .on('head', { element(el) {
          // Prefetch the member map engine while the main scripts load.
          el.prepend('<link rel="preconnect" href="https://decayindex.co.uk" crossorigin="use-credentials">'+
            '<link rel="preload" as="script" href="/leaflet.js?v=ux128">'+
            '<link rel="preload" as="style" href="/leaflet.css?v=ux128">'+
            '<link rel="preload" as="script" href="/map-ui.js?v=110a">',{html:true})
        } })
        .transform(res)
    }
    return res
  },
}
