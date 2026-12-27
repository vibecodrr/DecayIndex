import assert from 'node:assert/strict'
import { randomUUID, pbkdf2Sync } from 'node:crypto'
const origin = 'http://127.0.0.1:8768'
const proof = (id, password = 'test member password') =>
  pbkdf2Sync(password, 'DecayIndex/v6/' + id, 600000, 32, 'sha256').toString(
    'hex',
  )
function client() {
  let cookie = ''
  const call = async (action, props = {}, status = 200) => {
    const r = await fetch(origin + '/api', {
      method: 'POST',
      headers: { origin, cookie, 'X-Signup-Area':encodeURIComponent('["GB","ForgedCity"]'), 'content-type': 'application/json' },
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
await a('atlas',{lat:48.85,lon:2.35},401)
await owner('login', {
  name: 'decayindex',
  proof: proof('vibecodrr', 'local-test-owner-only'),
})
assert.equal((await owner('home')).owner,true)
await owner('atlas',{lat:999,lon:-70},400)
assert.deepEqual((await owner('place',{query:'-33.86, 151.21'}))[0],
  {name:'-33.86, 151.21',lat:-33.86,lon:151.21})
const aa = { name, proof: proof(name),adult:true,terms:'uk1' }
const challenge='XXXX.DUMMY.TOKEN.XXXX'
await a('apply',aa,403)
await a('join',aa,403)
await a('join',{...aa,challenge,adult:false},400)
await a('join',{...aa,challenge,terms:''},400)
await a('join',{...aa,challenge,name:'f_u_c_k_you'},400)
await a('join',{...aa,challenge})
assert.equal((await a('home')).needsAgreement,false)
await owner('acceptTerms',{adult:true,terms:'uk1'})
assert.equal((await owner('home')).needsAgreement,false)
const bb={adult:true,terms:'uk1',name:second,proof:proof(second),challenge,affiliate:name}
await b('join',bb)
await b('join',bb,409)
const og=(await owner('admin')).ranks.find(r=>r.title==='OG')
assert.ok(JSON.parse((await a('home')).me.badges).includes(og.id))
await a('invite',{},403)
await a('admin',{},403)
await a('testModeration',{mode:'text',value:'hello'},403)
await a('pausePublic',{name:second,pause:true},403)
const registration=(await owner('admin')).users.find(u=>u.id===name)
assert.notEqual(registration.signupCity,'ForgedCity')
assert.equal((await owner('testModeration',{mode:'username',value:'n4z1'})).blocked,true)
assert.equal((await owner('testModeration',{mode:'text',value:'fucking brilliant'})).blocked,false)
assert.equal((await owner('testModeration',{mode:'text',value:'kill yourself'})).blocked,true)
assert.equal((await a('wallet')).coins,12)
for (const action of ['buy','equip','adjustCoins','donate','startDraw','enterDraw','endDraw'])
  await owner(action,{},403)
assert.equal((await a('home')).coins,12)
assert.equal((await a('home')).coins,12)
await a('applyMedia', { platform:'TikTok', username:'https://invalid' }, 400)
await a('applyMedia', { platform:'TikTok', username:'@studio' })
assert.equal((await a('home')).mediaState, 'pending')
await a('applyMedia', { platform:'TikTok', username:'studio' },409)
const request = (await owner('admin')).mediaRequests.find(x => x.who === name)
assert.equal(request.username,'studio')
await b('reviewMedia', {name, created:request.created, decision:'approve'},403)
await owner('reviewMedia', {name, created:request.created, decision:'decline'})
assert.equal((await a('home')).mediaState, 'declined')
await a('applyMedia', { platform:'Instagram', username:'@newstudio' })
const retry = (await owner('admin')).mediaRequests.find(x => x.who === name)
const media = (await owner('admin')).ranks.find(x => x.title === 'Media')
const approval = {name,created:retry.created,role:media?.id || '',permissions:'[]',decision:'approve'}
await owner('reviewMedia', approval)
await owner('reviewMedia', approval,409)
assert.equal((await a('home')).mediaState,'approved')
assert.equal((await b('profile',{name})).mediaState,undefined)
await owner('rank', { title: 'Test ' + name, color: '#88bb22',gradient:'#5566bb',symbol:'trophy' })
const rank = (await owner('admin')).ranks.find(
  (r) => r.title === 'Test ' + name,
)
assert.equal(rank.gradient,'#5566bb')
assert.equal(rank.symbol,'trophy')
const roles=(await owner('admin')).ranks
const officialIds=JSON.parse((await owner('home')).me.badges)
for(const symbol of ['staff','verified'])assert.ok(roles.some(r=>r.symbol===symbol && officialIds.includes(r.id)))
const dev=roles.find(r=>r.symbol==='dev')
assert.ok(dev)
await owner('bulkRank',{id:dev.id,names:[name],mode:'give'})
await owner('rank',{...dev,title:'Engineering',permissions:[]})
assert.ok(JSON.parse((await a('home')).me.badges).includes(dev.id))
assert.ok((await a('home')).ranks.some(r=>r.id===dev.id && r.symbol==='dev' && r.title==='Engineering'))
await a('admin',{},403)
await owner('rank',{...dev,permissions:[]})
await owner('bulkRank',{id:dev.id,names:[name],mode:'remove'})
assert.ok(!JSON.parse((await a('home')).me.badges).includes(dev.id))
const bulk = {id:rank.id,names:[name,second,name],mode:'give'}
await a('bulkRank',bulk,403)
await owner('bulkRank',{...bulk,id:'owner'},400)
await owner('bulkRank',{...bulk,names:[name,'missing_116']},409)
assert.equal((await owner('bulkRank',bulk)).changed,2)
assert.equal((await owner('bulkRank',bulk)).changed,0)
assert.equal((await owner('bulkRank',{...bulk,mode:'remove'})).changed,2)
assert.equal((await owner('bulkRank',{...bulk,mode:'remove'})).changed,0)
await owner('rank', { ...rank, gradient:'invalid' },400)
await owner('assign', { name, ranks: ['owner'] }, 400)
assert.equal((await a('home')).welcome, true)
await a('introduced')
assert.equal((await a('home')).welcome, false)
await owner('assign', { name, ranks: [rank.id] })
await owner('rank', { ...rank, symbol: 'star', permissions: ['members'] },400)
await a('admin',{},403)
await a('decision', { name }, 403)
await a('issue', {}, 403)
await owner('rank', { ...rank, permissions: ['forum'] },400)
await a('admin',{},403)
await owner('rank', { ...rank, permissions: ['owner'] }, 400)
await owner('removeRank', { id: rank.id })
await a('admin', {}, 403)
assert.equal((await a('home')).me.badges, '[]')
await a('assign', { name, ranks: ['dev'] }, 403)
const profile = {
  name,
  display: 'Test profile',
  bio: 'UK research',
  region: 'Wales',
  accent: '#22ffbb',
}
await b('updateProfile', profile, 403)
await a('updateProfile',{...profile,display:'f.u.c.k.you'},400)
await owner('updateProfile', profile)
assert.equal((await b('profile', { name })).person.display, profile.display)
await a('follow', { name: second, on: true })
assert.equal((await a('profile', { name: second })).followers, 1)
assert.ok((await a('directory')).following.includes(second))
await a('follow', { name: second, on: false })
assert.equal((await a('profile', { name: second })).followers, 0)
await owner('issue',{},403)
const extra=client()
await extra('join',{adult:true,terms:'uk1',name:'c'+name,proof:proof('c'+name),challenge,affiliate:'decayindex'})
assert.equal((await owner('wallet')).referrals,1)
await owner('staff', {name,enabled:true},403)
await a('staff',{name:second,enabled:true},403)
await a('admin', {}, 403)
await a('updateProfile', { ...profile, links: { instagram: 'cityphoto' } })
assert.ok(
  JSON.parse((await a('profile')).person.links).instagram.endsWith(
    '/cityphoto',
  ),
)
const priv = (await a('newMap', { title: 'Me', kind: 'private' })).id
await owner('map', { map: priv }, 403)
await b('map', { map: priv }, 403)
assert.equal((await b('home', {includeMap:priv})).snapshot.id, 'public')
const map = (await a('newMap', { title: 'Team', kind: 'shared' })).id
await a('share', { map, name: second })
await b('map', { map }, 403)
await b('accept', { map })
const photo = Buffer.concat([
  Buffer.from([255, 216, 255]),
  Buffer.alloc(150),
  Buffer.from([255, 217]),
]).toString('base64')
await a('updateProfile', { ...profile, avatar: photo })
const avatar = (await a('devices')).find(x => x.id === name).avatar
assert.ok(avatar)
assert.equal(await a.media(avatar), 200)
await b('spot', {
  map,
  risk: 3,
  lat: 53.479,
  lon: -2.24,
  title: 'Test',
  placeType:'Hospitals & care',
  photos: [photo],
})
const pin = (await a('map', { map })).spots[0]
assert.deepEqual((await a('home', {includeMap:map})).snapshot.spots[0], pin)
assert.equal(pin.risk, 3)
assert.equal(pin.placeType,'Hospitals & care')
assert.equal(await b.media(pin.photos[0]), 200)
await a('spot', { ...pin, title: 'Updated' })
assert.equal((await b('map', { map })).spots[0].title, 'Updated')
await a('manager', { map, name: second, enabled: true })
await b('mapSettings', { map, title: 'Friends', color: '#ff7788' })
await b('deleteMap', { map }, 403)
await b('comment', { id: pin.id, body: 'Hi', photos: [photo] })
const image = (await a('placePage', { id: pin.id })).comments[0].photos[0]
assert.equal(await b.media(image), 200)
const getShelf=(member,tab='saved',query='')=>member('library',{tab,query})
await a('bookmark',{id:pin.id,saved:1},400)
await a('library',{tab:'invalid'},400)
await a('library',{tab:'saved',offset:-1},400)
await b('bookmark',{id:pin.id,saved:true})
await b('bookmark',{id:pin.id,saved:true})
assert.deepEqual((await getShelf(b)).rows.map(x=>x.id),[pin.id])
assert.equal((await getShelf(a)).rows.length,0)
assert.equal((await a('placePage',pin)).saved,false)
assert.equal((await b('placePage',pin)).saved,true)
assert.equal((await b('map',{map})).spots[0].saved,1)
assert.equal((await b('home')).newUpdates,false)
await a('comment',{id:pin.id,body:'New note'})
assert.equal((await b('updates')).rows[0].target,pin.id)
await a('remove', { map, name: second })
await b('bookmark',{id:pin.id,saved:true},403)
assert.equal((await getShelf(b)).rows.length,0)
assert.equal((await getShelf(b,'added')).rows.length,0)
assert.equal((await b('updates')).rows.length,0)
await b('map', { map }, 403)
assert.equal(await b.media(image), 403)
await b('placePage', { id: pin.id }, 403)
const pub = await a('spot', {
  map: 'public',
  title: 'Public',
  lat: 53.479,
  lon: -2.24,
  risk: 4,
})
assert.equal((await b('placePage', pub)).spot.risk, 4)
const oldSpot=(await a('placePage',pub)).spot
assert.equal(oldSpot.placeType,'')
await b('spot',{...oldSpot,placeType:'Industrial'},403)
await a('spot',{...oldSpot,placeType:'invalid'},400)
await a('spot',{...oldSpot,placeType:'Transport'})
assert.equal((await b('placePage',pub)).spot.placeType,'Transport')
assert.equal((await b('map',{map:'public'})).spots.find(x=>x.id===pub.id).placeType,'Transport')
await b('spot', { ...pin, title: 'No' }, 403)
assert.equal(await b.media(pin.photos[0]), 403)
assert.equal(await a.media(pin.photos[0]), 200)
// Brighton Palace Pier, beyond the simplified land polygon.
const pier = {map,title:'Coast',lat:50.8152,lon:-0.1368}
const coastal = await a('spot',pier)
assert.equal((await a('placePage',coastal)).spot.lat,pier.lat)
const overseas = {...pier,...coastal,lat:-33.8688,lon:151.2093}
await a('spot',overseas)
assert.equal((await a('placePage',coastal)).spot.lon,151.2093)
for(const [lat,lon] of [[90.01,0],[-91,0],[0,180.01],[0,-181],[null,0],[0,'12']])
  await a('spot',{...overseas,lat,lon},400)
const points = [
  { lat: 53.479, lon: -2.24, title: 'Import test' },
  { lat: 0, lon: 0, title: 'Equator' },
  { lat: 35.68, lon: 139.69, title: 'Tokyo' },
  { lat: -90, lon: 180, title: 'Boundary' },
  { lat: 91, lon: 0, title: 'Invalid' },
  { lat: 0, lon: -181, title: 'Invalid longitude' },
]
await b('import', { map, points }, 403)
assert.equal((await a('import', { map, points })).added, 4)
assert.equal((await a('import', { map, points })).added, 0)
const loadout={title:'My camera bag',kit:'Photography',body:'What I use on a day trip',photos:[photo],
  gear:[{name:'Tripod',link:'https://example.org/tripod'},{name:'Lens cloth'}]}
await a('post',{...loadout,gear:[]},400)
await a('post',{...loadout,gear:[{name:'Bad',link:'javascript:alert(1)'}]},400)
await a('post',{...loadout,kit:'Unknown'},400)
const kitPost=await a('post',loadout)
assert.ok(!(await b('forum')).some(x=>x.id===kitPost.id))
const kitReply=await b('post',{parent:kitPost.id,body:'Thanks!',kit:'Other'})
assert.equal(kitReply.id,kitPost.id)
const kitFeed=await b('forum',{kit:true})
assert.equal(kitFeed[0].replies,1)
const compactFeed = await b('forum',{kit:true,withAuthors:true})
assert.deepEqual(compactFeed.rows,kitFeed)
const browse={kit:true,withAuthors:true,browse:true}
const gearMatch=await a('forum',{...browse,category:'Photography',photos:true,mine:true,search:'triPod',order:'replies'})
assert.deepEqual(gearMatch.rows,kitFeed)
assert.equal(gearMatch.more,false)
for(const fields of [{mine:true},{unanswered:true},{search:'%_'},{category:'Safety'},{offset:1}])
  assert.deepEqual((await b('forum',{...browse,...fields})).rows,[])
await b('forum',{...browse,offset:-1},400)
await b('forum',{...browse,search:'x'.repeat(101)},400)
assert.deepEqual(compactFeed.users.map(u=>u.id),[kitFeed[0].author])
const discussion = await b('thread',{...kitPost,withAuthors:true})
assert.equal(discussion.users.length,2)
assert.ok(discussion.users.every(u => !('secret' in u) && !('recovery' in u)))
assert.equal(JSON.parse(kitFeed[0].gear)[0].link,loadout.gear[0].link)
assert.equal(await b.media(kitFeed[0].photos[0]),200)
assert.equal((await b('thread',kitPost))[1].kit,'')
await b('deletePost',kitPost,403)
await a('deletePost',kitPost)
assert.equal((await b('thread',kitPost)).length,0)
const topic = (
  await b('post', { title: 'Title', body: 'Topic', photos: [photo] })
).id
await a('post', { parent: topic, body: 'Reply', photos: [photo] })
const updates=await b('updates')
assert.equal(updates.rows[0].target,topic)
assert.equal(updates.rows[0].kind,'forum')
assert.equal((await b('home')).newUpdates,true)
assert.equal((await b('check')).newUpdates,true)
await b('readUpdates',{until:updates.rows[0].created})
assert.equal((await b('home')).newUpdates,false)
await a('readUpdates',{until:Date.now()+86400000},400)
const top = (await a('directory')).posters
assert.ok(top.find(p => p.author === second && p.total === 1))
assert.ok(!top.some(p => p.author === name))
assert.equal((await a('like', { id: topic, on: true })).likes, 1)
assert.equal((await a('like', { id: topic, on: true })).likes, 1)
assert.equal((await b('thread', { id: topic }))[0].likes, 1)
assert.equal((await b('forum',{...browse,kit:false,order:'likes',search:'@'+second})).rows[0].id,topic)
assert.equal((await a('like', { id: topic, on: false })).likes, 0)
const messages = await b('thread', { id: topic })
assert.equal(messages.length, 2)
assert.equal(await a.media(messages[1].photos[0]), 200)
const album=(await b('profile',{name,section:'photos'})).photos
assert.ok(album.some(x=>x.target===topic&&x.id===messages[1].photos[0]))
assert.deepEqual((await b('profile',{name,section:'photos',offset:1})).photos,album.slice(1))
assert.ok(!album.some(x=>x.id===pin.photos[0]))
assert.ok(!(await b('profile',{name,section:'spots'})).spots.some(x=>x.id===pin.id))
await b('profile',{name,section:'posts',offset:-1},400)
await a('deletePost', { id: topic }, 403)
await owner('deletePost',{id:topic})
await b('map',{map},403)
await b('spot',{...pub,title:'Moderated',map:'public',lat:53.479,lon:-2.24},403)
await b('deleteSpot', { ...pub, map:'public' }, 403)
assert.equal(await a.media(messages[1].photos[0]), 404)

await a('rateSpot', { ...pub, stars: 1 },403)
await a('rateSpot', { ...pub, stars: 4 },403)
const visits={ids:[pub.id],visited:true}
await b('bulkVisits',visits,403)
await a('bulkVisits',{...visits,ids:[pub.id,pin.id]},403)
assert.equal((await a('placePage',pub)).visited,false)
await a('bulkVisits',visits)
assert.deepEqual((await b('placePage',pub)).visitors,[name])
await a('bulkVisits',{...visits,visited:false})
assert.deepEqual((await b('placePage',pub)).visitors,[])
await b('bookmark',{...pub,saved:true})
assert.equal((await getShelf(b,'saved','transPORT')).rows[0].id,pub.id)
assert.equal((await getShelf(b,'saved','nomatch123')).rows.length,0)
assert.equal((await getShelf(b,'visited')).rows.length,0)
await b('bookmark',{...pub,saved:false})
assert.equal((await getShelf(b)).rows.length,0)
await b('setVisited',{...pub,visited:'true'},400)
await b('setVisited',{...pub,visited:true})
assert.equal((await b('placePage',pub)).visited,true)
assert.equal((await getShelf(b,'visited')).rows[0].id,pub.id)
assert.equal((await a('placePage',pub)).visited,false)
assert.deepEqual((await a('placePage',pub)).visitors,[])
await b('setVisited',{...pub,visited:true,share:true})
assert.deepEqual((await a('placePage',pub)).visitors,[second])
assert.equal((await b('map',{map:'public'})).spots.find(s=>s.id===pub.id).visited,1)
assert.equal((await b('placePage',pub)).rating.votes,0)
const balance=(await a('wallet')).coins
assert.equal(balance,15)
await b('rateSpot', { ...pub, stars: 5 })
await b('setVisited',{...pub,visited:false})
assert.equal((await b('placePage',pub)).visited,false)
assert.deepEqual((await a('placePage',pub)).visitors,[])
assert.equal((await a('wallet')).coins,balance)
await owner('rateSpot',{...pub,stars:4})
await owner('rateSpot',{...pub,stars:5})
assert.equal((await a('wallet')).coins,balance+5)
await owner('rateSpot',{...pub,stars:0})
assert.deepEqual((await a('placePage', pub)).rating, {
  mine: 0,
  average: 5,
  votes: 1,
})
await b('rateSpot', { ...pub, stars: 0 })
assert.equal((await a('placePage', pub)).rating.votes, 0)
await a('rateSpot', { id: pin.id, stars: 5 }, 403)
await b('rateSpot', { ...pub, stars: 6 }, 400)
const device = client()
for (const credentials of [
  aa,
  bb,
  { name: 'c' + name, proof: proof('c' + name) },
])
  await device('login', credentials)
assert.equal((await device('devices')).length, 3)
const ownerProof = proof('vibecodrr', 'local-test-owner-only')
await device('login', { name: 'yuyh', proof: ownerProof }, 409)
await device('switch', { name })
assert.equal((await device('home')).who, name)
await device('newMap', { acting: second, title: 'Stale', kind: 'private' }, 401)
await device('forget', { name: second })
assert.equal((await device('devices')).length, 2)
const email = 'demo@example.invalid'
await a('email', { current: aa.proof, email })
assert.equal((await a('home')).recovery, email)
const adminAccount=(await owner('admin')).users.find(u=>u.id===name)
assert.equal(adminAccount.hasRecovery,1)
assert.ok(!('recovery' in adminAccount))
await b('adminRecovery',{name},403)
assert.equal((await owner('adminRecovery',{name})).recovery,email)
assert.ok(!('recovery' in (await b('profile', { name })).person))
const issue = { email, name, current: ownerProof, verified: true }
await a('resetLink', { ...issue, current: aa.proof }, 403)
await owner('resetLink', { ...issue, verified: false }, 403)
const link = await owner('resetLink', issue)
const recovery = {
  name,
  token: link.token,
  proof: proof(name, 'changed password'),
}
await b('recover', { ...recovery, name: second }, 403)
await b('recover', recovery)
await b('recover', recovery, 403)
await a('home', {}, 401)
await device('home', {}, 401)
await a('login', aa, 403)
await a('login', { name, proof: recovery.proof })
await a('backupKey',{current:aa.proof},403)
const key=await a('backupKey',{current:recovery.proof})
assert.equal((await a('security')).hasKey,true)
await a('revokeOthers',{current:recovery.proof})
const reset={name,token:key.token,proof:aa.proof}
await b('recover',reset)
await b('recover',reset,403)
await a('home',{},401)
await a('login',aa)
assert.equal((await a('security')).hasKey,false)
const official=client()
await official('login',{name:'yuyh',proof:proof('vibecodrr','local-test-owner-only')})
await official('acceptTerms',{adult:true,terms:'uk1'})
assert.equal((await official('home')).owner,false)
assert.equal((await official('home')).staff,false)
await official('admin',{},403)
await official('requestQueue',{},403)
await a('reportQueue',{},403)
const donor=(await owner('admin')).ranks.find(r=>r.title==='Donator')
assert.equal(donor.symbol,'heart')
const gift=await a('supportRequest',{category:'Donation verification',details:'Test receipt'})
assert.ok((await owner('requestQueue')).items.some(r=>r.id===gift.id))
assert.ok(!(await owner('reportQueue')).items.some(r=>r.id===gift.id))
assert.ok(!JSON.parse((await a('home')).me.badges).includes(donor.id))
await a('respondRequest',{id:gift.id,answer:'Verified',awardDonator:true},403)
await owner('respondRequest',{id:gift.id,answer:'Verified',awardDonator:true})
assert.ok(JSON.parse((await a('home')).me.badges).includes(donor.id))
await owner('respondRequest',{id:gift.id,answer:'Verified',awardDonator:true},409)
const bug=await a('supportRequest',{category:'Bug',details:'Picture test'})
assert.ok((await owner('reportQueue')).items.some(r=>r.id===bug.id))
await owner('respondRequest',{id:bug.id,answer:'Test',awardDonator:true},400)
await owner('respondRequest',{id:bug.id,answer:'OK'})
assert.equal((await a('myReports')).items[0].answer,'OK')
await a('supportRequest',{category:'Erasure',confirm:second},400)
const ticket=await a('supportRequest',{category:'Erasure',confirm:name})
await official('respondRequest',{id:ticket.id,answer:'OK'},403)
await b('requestQueue',{},403)
assert.equal((await b('myRequests')).items.length,0)
assert.ok((await owner('requestQueue')).items.some(row=>row.id===ticket.id))
await b('respondRequest',{id:ticket.id,answer:'test'},403)
await owner('respondRequest',{id:ticket.id,answer:'response'})
assert.equal((await a('myRequests')).items[0].answer,'response')
const dm={name:second,body:'<b>private</b>',nonce:randomUUID()}
await a('dmSend',dm)
await a('dmSend',dm)
assert.equal((await b('dmInbox')).unread,1)
assert.equal((await b('check')).unread,1)
const options=(await b('dmPeople',{search:'@'+name})).users
assert.equal(options[0].id,name)
assert.deepEqual(Object.keys(options[0]).sort(),['accent','avatar','display','id'])
assert.ok(!(await b('dmPeople',{search:''})).users.some(u=>u.id===second))
assert.equal((await b('dmInbox',{search:name})).threads[0].peer,name)
assert.equal((await b('dmInbox',{search:'no-such-person-123'})).threads.length,0)
assert.equal((await owner('dmThread',{name})).rows.length,0)
assert.equal((await extra('dmThread',{name:second})).rows.length,0)
const conversation=await b('dmThread',{name})
assert.deepEqual((await b('dmThread',{name,after:conversation.rows.at(-1).id})).rows,[])
assert.deepEqual((await b('dmThread',{name,after:0})).rows,conversation.rows)
assert.equal(conversation.rows.length,1)
assert.equal(conversation.rows[0].body,dm.body)
assert.equal((await b('dmInbox')).unread,0)
await b('dmBlock',{name,off:true})
await a('dmSend',{...dm,nonce:randomUUID()},403)
await b('dmBlock',{name,off:false})
await b('dmSettings',{off:true})
await a('dmSend',{...dm,nonce:randomUUID()},403)
await b('dmSettings',{off:false})
await a('dmSend',{...dm,nonce:randomUUID()})
await a('dmSend',{...dm,nonce:randomUUID(),body:'kill yourself'},400)
assert.deepEqual((await owner('admin')).spotLimits,[{minutes:1,max:5},{minutes:60,max:100}])
const spam={map:'public',title:'Test public spot',lat:51,lon:-1}
await b('spot',{...spam,note:'send me nudes'},400)
await owner('pausePublic',{name:second,pause:true})
await b('spot',spam,403)
await b('import',{map:'public',points:[spam]},403)
await owner('pausePublic',{name:second,pause:false})
const firstPin=await b('spot',spam)
const batch=Array.from({length:4},(_,i)=>({...spam,lat:52+i}))
await b('import',{map:'public',points:[...batch,{...spam,lat:56}]},429)
assert.equal((await owner('admin')).users.find(u=>u.id===second).burst,1)
await b('import',{map:'public',points:batch})
await b('spot',spam,429)
await b('import',{map:'public',points:[{...spam,lat:56}]},429)
await b('spot',{...spam,id:firstPin.id,title:'Updated'})
assert.equal((await owner('admin')).users.find(u=>u.id===second).burst,5)
await owner('block', { name: second, blocked: true })
await b('home', {}, 401)
console.log(
  'Message privacy, blocks, registration, affiliates, earn-only rewards, recovery keys, ranks, member permissions, profiles, map sharing, photos, imports, replies and suspension passed',
)
