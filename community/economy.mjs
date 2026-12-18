// One atomic migration. Retain the old ledger for audit, never reapply the reset.
export function migrate(ctx,q,one) {
  q("CREATE TABLE IF NOT EXISTS releases(version TEXT PRIMARY KEY)")
  if(one("SELECT version FROM releases WHERE version='earn1'")) return
  ctx.storage.transactionSync(()=>{
    if(!one("SELECT id FROM accounts WHERE id='yuyh'")){
      const refs = {accounts:['id','sponsor'],sessions:['who'],images:['parent'],maps:['owner'],
        members:['who'],spots:['author'],posts:['author'],comments:['author'],ratings:['member'],
        follows:['member','target'],likes:['member'],recoveries:['who'],media_requests:['who'],
        invitations:['issuer','used'],passes:['issuer','used'],purchases:['who'],coin_log:['who','actor'],
        entries:['who'],giveaways:['winner']}
      for(const [table,cols] of Object.entries(refs)) for(const col of cols)
        q("UPDATE "+table+" SET "+col+"='yuyh' WHERE "+col+"='vibecodrr'")
      q("UPDATE accounts SET display='yuyh' WHERE id='yuyh' AND lower(display) IN ('vibecodrr','@vibecodrr')")
    }
    q("UPDATE accounts SET coins=0,cosmetics='{}'")
    q("ALTER TABLE coin_log RENAME TO archived_coin_log")
    q("DROP INDEX IF EXISTS wallet_history")
    initialiseCoins(q)
    q("UPDATE prize_pool SET amount=0")
    q("UPDATE giveaways SET ended=? WHERE ended IS NULL",Date.now())
    q("INSERT INTO releases VALUES('earn1')")
  })
}
export function initialiseCoins(q) {
  q(`CREATE TABLE IF NOT EXISTS coin_log(
    id INTEGER PRIMARY KEY, who TEXT, delta INTEGER, reason TEXT, actor TEXT, created INTEGER, ref TEXT UNIQUE);
    CREATE INDEX IF NOT EXISTS wallet_history ON coin_log(who,id); CREATE INDEX IF NOT EXISTS earnings ON coin_log(who,reason,created);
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


export function earn(q,one,ok,who,delta,reason,ref,limit=1){
  const today=Math.floor(Date.now()/86400000)*86400000
  if(one("SELECT id FROM coin_log WHERE ref=?",ref) ||
    one("SELECT count(*) n FROM coin_log WHERE who=? AND reason=? AND created>=?",who,reason,today).n>=limit) return
  change(q,one,ok,who,delta,reason,who,ref)
}
export function wallet(q,one,who){
  return {
    coins:one('SELECT coins FROM accounts WHERE id=?',who).coins,
    referrals:one("SELECT count(*) n FROM coin_log WHERE who=? AND reason='Referral'",who).n,
    history:q("SELECT delta,reason,created FROM coin_log WHERE who=? ORDER BY id DESC LIMIT 30",who)
  }
}
