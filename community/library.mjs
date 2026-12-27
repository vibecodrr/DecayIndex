// Private bookmarks never grant access to a place. Recheck map membership on
// every read, including the activity feed, even for previously saved places.
const readable = `(m.kind='public' OR m.owner=?1 OR
  (m.kind='shared' AND EXISTS (
    SELECT 1 FROM members WHERE map=m.id AND who=?1 AND accepted=1
  )))`

export function setupLibrary(q) {
  q(`CREATE TABLE IF NOT EXISTS bookmarks(
       member TEXT NOT NULL,spot TEXT NOT NULL,savedAt INTEGER NOT NULL,
       PRIMARY KEY(member,spot));
     CREATE INDEX IF NOT EXISTS saved_order ON bookmarks(member,savedAt DESC);
     CREATE INDEX IF NOT EXISTS saved_by_spot ON bookmarks(spot);
     CREATE TRIGGER IF NOT EXISTS forget_deleted_spot AFTER DELETE ON spots BEGIN
       DELETE FROM bookmarks WHERE spot=old.id;
     END;
     CREATE TRIGGER IF NOT EXISTS forget_deleted_account AFTER DELETE ON accounts BEGIN
       DELETE FROM bookmarks WHERE member=old.id;
     END;
     CREATE TRIGGER IF NOT EXISTS forget_shared_map AFTER DELETE ON members BEGIN
       DELETE FROM bookmarks WHERE member=old.who AND spot IN (SELECT id FROM spots WHERE map=old.map);
     END;
     CREATE INDEX IF NOT EXISTS replies_by_date ON posts(parent,created);
     CREATE INDEX IF NOT EXISTS notes_by_date ON comments(spot,created);`)
}

export function library({q,who,p,ok,str}) {
  const filters = {
    saved: 'b.member IS NOT NULL',
    added: 's.author=?1',
    visited: "m.kind='public' AND v.member IS NOT NULL",
  }
  ok(typeof p.tab==='string' && Object.hasOwn(filters,p.tab),'Choose a collection',400)
  const offset=p.offset??0
  ok(Number.isSafeInteger(offset)&&offset>=0&&offset<=1000000,'Invalid page',400)
  const search=str(p.query??'',100,0)
  const pageSize=40
  const rows=q(`SELECT s.id,s.map,s.title,s.placeType,s.risk,s.author,s.updated,
      m.title AS mapTitle,m.kind, b.savedAt, b.member IS NOT NULL AS saved,
      v.member IS NOT NULL AS visited,
      (SELECT id FROM images WHERE parent=s.id ORDER BY rowid LIMIT 1) AS photo
    FROM spots s JOIN maps m ON m.id=s.map
    LEFT JOIN bookmarks b ON b.member=?1 AND b.spot=s.id
    LEFT JOIN spot_visits v ON v.member=?1 AND v.spot=s.id
    WHERE ${filters[p.tab]} AND ${readable}
      AND (?2='' OR instr(lower(s.title||' '||s.placeType||' @'||s.author||' '||m.title),lower(?2))>0)
    ORDER BY ${p.tab==='saved'?'b.savedAt':'s.updated'} DESC,s.id
    LIMIT ?3 OFFSET ?4`,who,search,pageSize+1,offset)
  return {rows:rows.slice(0,pageSize),more:rows.length>pageSize}
}

// Read the source posts and notes directly so deletion, blocking and revocation
// also remove the corresponding update. No duplicate message bodies are stored.
const source=`
  SELECT c.id,c.author,c.created,'spot' AS kind,s.id AS target,s.title,
         substr(c.body,1,180) AS snippet
  FROM spots s JOIN comments c ON c.spot=s.id JOIN maps m ON m.id=s.map
    JOIN accounts a ON a.id=c.author AND a.blocked=0
  WHERE s.author=?1 AND c.author<>?1 AND c.created>?2 AND ${readable}
  UNION ALL
  SELECT r.id,r.author,r.created,CASE WHEN p.kit='' THEN 'forum' ELSE 'kit' END,
         p.id,p.title,substr(r.body,1,180)
  FROM posts p JOIN posts r ON r.parent=p.id
    JOIN accounts a ON a.id=r.author AND a.blocked=0
  WHERE p.parent='' AND p.author=?1 AND r.author<>?1 AND r.created>?2`

const month=30*86400000
export function hasUpdates(one,user,now) {
  return !!one('SELECT 1 FROM ('+source+') LIMIT 1', user.id, Math.max(now-month,user.readUntil||0))
}
export function updates(q,user,now) {
  return {
    readUntil:user.readUntil||0,
    rows:q('SELECT * FROM ('+source+') ORDER BY created DESC,id LIMIT 60',user.id,now-month)
  }
}
