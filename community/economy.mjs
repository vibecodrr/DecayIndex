// IDs are also CSS classes. Only server catalogue entries can be equipped.
export const catalogue = [
  ['tide','theme','Midnight Tide',10,'Common'],
  ['ember','theme','Ember Glow',25,'Rare'],
  ['aurora','theme','Aurora',60,'Epic'],
  ['mono','font','Terminal',10,'Common'],
  ['editorial','font','Editorial',25,'Rare'],
  ['poster','font','Poster',60,'Epic'],
  ['center','layout','Spotlight',25,'Rare'],
  ['folio','layout','Photo journal',60,'Epic'],
  ['panorama','layout','Panorama',100,'Legendary'],
].map(([id,kind,name,price,rarity])=>({id,kind,name,price,rarity}))

export function initialiseCoins(q) {
  q(`CREATE TABLE IF NOT EXISTS coin_log(
    id INTEGER PRIMARY KEY, who TEXT, delta INTEGER, reason TEXT, actor TEXT, created INTEGER, ref TEXT UNIQUE);
    CREATE INDEX IF NOT EXISTS wallet_history ON coin_log(who,id);
    CREATE TABLE IF NOT EXISTS purchases(who TEXT,item TEXT,PRIMARY KEY(who,item));
    CREATE TABLE IF NOT EXISTS giveaways(id INTEGER PRIMARY KEY,prize INTEGER,started INTEGER,winner TEXT,ended INTEGER);
    CREATE TABLE IF NOT EXISTS entries(draw INTEGER,who TEXT,PRIMARY KEY(draw,who));
    CREATE TABLE IF NOT EXISTS prize_pool(id INTEGER PRIMARY KEY,amount INTEGER);
    INSERT OR IGNORE INTO prize_pool VALUES(1,0);`)
}

export function change(q,one,ok,who,delta,reason,actor,ref) {
  ok(Number.isSafeInteger(delta) && delta !== 0, 'Invalid coin amount',400)
  const row = one('UPDATE accounts SET coins=coins+? WHERE id=? AND coins+? BETWEEN 0 AND 999999999 RETURNING coins',delta,who,delta)
  ok(row,'Check account and coin balance',409)
  q('INSERT INTO coin_log(who,delta,reason,actor,created,ref) VALUES(?,?,?,?,?,?)',who,delta,reason,actor,Date.now(),ref)
}

export const walletActions = new Set(['wallet','buy','equip','donate','adjustCoins','startDraw','enterDraw','endDraw'])
export function wallet({q,one,ok,who,p,owner,staff,now,handle,tx}) {
  const active = () => one('SELECT * FROM giveaways WHERE ended IS NULL')
  const pool = () => one('SELECT amount FROM prize_pool WHERE id=1').amount
  const account = () => one('SELECT coins,cosmetics FROM accounts WHERE id=?',who)
  const owns = id => !!one('SELECT item FROM purchases WHERE who=? AND item=?',who,id)
  if (p.action === 'wallet') {
    const draw = active()
    return {
      ...account(),pool:pool(),catalogue,
      owned:q('SELECT item FROM purchases WHERE who=?',who).map(x=>x.item),
      referrals:one("SELECT count(*) n FROM coin_log WHERE who=? AND reason='Referral'",who).n,
      history:q('SELECT delta,reason,created FROM coin_log WHERE who=? ORDER BY id DESC LIMIT 15',who),
      previous:one('SELECT winner,prize,ended FROM giveaways WHERE ended IS NOT NULL ORDER BY id DESC LIMIT 1'),
      draw:draw && {...draw,
        joined:!!one('SELECT who FROM entries WHERE draw=? AND who=?',draw.id,who),
        total:one('SELECT count(*) n FROM entries JOIN accounts ON who=id WHERE draw=? AND blocked=0',draw.id).n},
    }
  }
  return tx(()=>{
    const a = p.action
    if (a === 'buy' || a === 'equip') {
      const item = catalogue.find(x=>x.id===p.item)
      ok(item,'Choose an item',400)
      if (a === 'buy') {
        ok(!owns(item.id),'Already purchased',409)
        change(q,one,ok,who,-item.price,item.name,who,'buy:'+who+':'+item.id)
        q('INSERT INTO purchases VALUES(?,?)',who,item.id)
      }
      ok(owns(item.id),'Purchase this item first')
      const look = JSON.parse(account().cosmetics)
      if (p.remove === true) delete look[item.kind]
      else look[item.kind]=item.id
      q('UPDATE accounts SET cosmetics=? WHERE id=?',JSON.stringify(look),who)
    } else if (a === 'donate' || a === 'adjustCoins') {
      const donation = a === 'donate'
      ok(donation || staff)
      ok(Number.isSafeInteger(p.amount) && Math.abs(p.amount)<=1000000 && (donation?p.amount>0:p.amount!==0),'Enter a valid whole amount',400)
      ok(typeof p.key==='string' && /^[a-f0-9-]{36}$/.test(p.key),'Invalid transaction',400)
      const ref = a+':'+who+':'+p.key
      ok(!one('SELECT id FROM coin_log WHERE ref=?',ref),'Transaction already processed',409)
      const target = donation ? who : handle(p.name)
      ok(owner || target !== 'vibecodrr','Only the owner can change the owner balance')
      if (!donation) ok(one('SELECT coins FROM accounts WHERE id=?',target)?.coins===p.expected,'Balance changed. Refresh first.',409)
      change(q,one,ok,target,donation?-p.amount:p.amount,donation?'Pool donation':'Admin adjustment',who,ref)
      if (donation) q('UPDATE prize_pool SET amount=amount+? WHERE id=1',p.amount)
    } else if (a === 'startDraw') {
      ok(owner)
      const amount = pool()
      ok(!active() && amount>0 && amount===p.prize,'Check the current prize pool',409)
      q('INSERT INTO giveaways(prize,started) VALUES(?,?)',amount,now)
      q('UPDATE prize_pool SET amount=0 WHERE id=1')
    } else {
      const draw=active()
      ok(draw && draw.id===p.draw,'Giveaway has changed',409)
      if (a==='enterDraw') {
        q('INSERT OR IGNORE INTO entries VALUES(?,?)',draw.id,who)
      } else {
        ok(owner && a==='endDraw')
        const entrants=q('SELECT who FROM entries JOIN accounts ON id=who WHERE draw=? AND blocked=0 ORDER BY who',draw.id)
        ok(entrants.length,'Wait for a member to enter',409)
        const n=entrants.length, limit=2**32-(2**32%n)
        let value
        do { value=crypto.getRandomValues(new Uint32Array(1))[0] } while(value>=limit)
        const winner=entrants[value%n].who
        change(q,one,ok,winner,draw.prize,'Giveaway prize',who,'draw:'+draw.id)
        q('UPDATE giveaways SET winner=?,ended=? WHERE id=?',winner,now,draw.id)
      }
    }
    return {}
  })
}
