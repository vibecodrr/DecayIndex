export function setupMessages(q) {
  q(`CREATE TABLE IF NOT EXISTS messages(
    id INTEGER PRIMARY KEY, pair TEXT, sender TEXT, recipient TEXT, body TEXT, sent INTEGER, nonce TEXT, UNIQUE(sender,nonce));
    CREATE INDEX IF NOT EXISTS by_pair ON messages(pair,id);
    CREATE TABLE IF NOT EXISTS threads(member TEXT,peer TEXT,latest INTEGER,unread INTEGER,PRIMARY KEY(member,peer));
    CREATE INDEX IF NOT EXISTS by_recent ON threads(member,latest);
    CREATE INDEX IF NOT EXISTS by_unread ON threads(member,unread);
    CREATE TABLE IF NOT EXISTS muted(member TEXT,peer TEXT,PRIMARY KEY(member,peer));
    CREATE INDEX IF NOT EXISTS expiring ON limits(expires);`)
}

export function direct({q,one,p,who,ok,str,handle,tx,now,rate}) {
  rate('dmRead:'+who,90,60000)
  const muted=(a,b)=>!!one('SELECT 1 FROM muted WHERE member=? AND peer=?',a,b)
  const unread=()=>one('SELECT count(*) n FROM threads WHERE member=? AND unread>0',who).n
  const toggle=(peer)=>{
    ok(typeof p.off==='boolean','Invalid setting',400)
    q(p.off?'INSERT OR IGNORE INTO muted VALUES(?,?)':'DELETE FROM muted WHERE member=? AND peer=?',who,peer)
    if(peer && p.off) q('UPDATE threads SET unread=0 WHERE member=? AND peer=?',who,peer)
    return {}
  }
  if(p.action==='dmSettings')return toggle('')
  // Suggestions are limited to public profile fields of visible members.
  const query=()=>str(p.search??'',60,0).replace(/^@/,'').trim().toLowerCase()
  if(p.action==='dmPeople'){
    const term=query()
    const users=q(`SELECT id,display,avatar,accent FROM accounts
      WHERE blocked=0 AND id<>? AND (instr(id,?)>0 OR instr(lower(display),?)>0)
      ORDER BY id=? DESC,instr(id,?)=1 DESC,
        EXISTS(SELECT 1 FROM follows WHERE member=? AND target=accounts.id) DESC,id LIMIT 8`,
      who,term,term,term,term,who)
    return {users}
  }
  if(p.action==='dmInbox'){
    const before=Number.isSafeInteger(p.before)?p.before:Number.MAX_SAFE_INTEGER
    const term=query()
    const threads=q(`SELECT peer,latest,unread,body,sent,sender,display,avatar,accent FROM threads t
      JOIN messages m ON m.id=t.latest JOIN accounts a ON a.id=t.peer
      WHERE t.member=? AND latest<? AND blocked=0 AND
        (?='' OR instr(peer,?)>0 OR instr(lower(display),?)>0)
      ORDER BY latest DESC LIMIT 30`,who,before,term,term,term)
    return {threads,off:muted(who,''),unread:unread()}
  }
  const peer=handle(p.name)
  const person=one('SELECT id,display,avatar,accent FROM accounts WHERE id=? AND blocked=0',peer)
  ok(peer!==who && person,'Member unavailable',404)
  if(p.action==='dmBlock')return toggle(peer)
  const blocked=muted(who,peer), disabled=blocked||muted(peer,who)||muted(who,'')||muted(peer,'')
  const pair=[who,peer].sort().join(':')
  if(p.action==='dmSend'){
    ok(!disabled,'Messaging unavailable')
    const body=str(p.body,1500)
    ok(typeof p.nonce==='string' && /^[a-f0-9-]{36}$/.test(p.nonce),'Invalid message ID',400)
    rate('send:'+who,20,60000)
    if(!one('SELECT 1 FROM threads WHERE member=? AND peer=?',who,peer))
      rate('newDM:'+who,10,3600000)
    return tx(()=>{
      const row=one('INSERT OR IGNORE INTO messages(pair,sender,recipient,body,sent,nonce) VALUES(?,?,?,?,?,?) RETURNING id',pair,who,peer,body,now,p.nonce)
      if(!row)return {}
      q('INSERT OR REPLACE INTO threads VALUES(?,?,?,0)',who,peer,row.id)
      q('INSERT INTO threads VALUES(?,?,?,1) ON CONFLICT(member,peer) DO UPDATE SET latest=excluded.latest,unread=threads.unread+1',peer,who,row.id)
      return {}
    })
  }
  ok(p.action==='dmThread','Unknown action',400)
  const before=Number.isSafeInteger(p.before)?p.before:Number.MAX_SAFE_INTEGER
  const incremental = !p.before && Number.isSafeInteger(p.after) && p.after >= 0
  const rows = incremental
    ? q('SELECT id,sender,body,sent FROM messages WHERE pair=? AND id>? ORDER BY id LIMIT 50',pair,p.after)
    : q('SELECT id,sender,body,sent FROM messages WHERE pair=? AND id<? ORDER BY id DESC LIMIT 50',pair,before).reverse()
  if(!p.before && rows.length)
    q('UPDATE threads SET unread=0 WHERE member=? AND peer=? AND unread>0 AND latest<=?',who,peer,rows.at(-1).id)
  return {rows,blocked,disabled,unread:unread(),person:incremental||p.before?undefined:person}
}
