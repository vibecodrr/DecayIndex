const appHost=location.hostname==='app.decayindex.co.uk'
const loginBase=appHost?'https://decayindex.co.uk':location.origin
const mediaBase=loginBase+'/media/'
const oldAndroid=/; wv\)/.test(navigator.userAgent) && !navigator.userAgent.includes('DecayIndexApp/')
const needsApp=location.hostname==='decayindex.co.uk' && !oldAndroid && !installed
function signInPage(){
  const next=location.pathname
  location.replace(loginBase+'/login'+(appHost?'?next='+encodeURIComponent(next):''))
}
// A cached page can briefly outlive its matching assets during a rollout.
if (!document.getElementById('features')) {
  const fresh = new URL(location.href)
  if (!fresh.searchParams.has('refreshUI')) {
    fresh.searchParams.set('refreshUI', 'glass1')
    location.replace(fresh)
  }
}
const $ = (id) => document.getElementById(id)
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const ext = (url, label) =>
  /^https:\/\//.test(url)
    ? '<a rel="noopener noreferrer" target="_blank" href="' +
      esc(url) +
      '">' +
      esc(label) +
      ' ↗</a>'
    : ''

const date = (t) =>
  new Date(t).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
const sessionEvents =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('di-session')
    : null
if (sessionEvents)
  sessionEvents.onmessage = () => {
    sessionStorage.clear()
    location.replace(loginBase+'/login')
  }
// A switch in the login tab does not broadcast across origins.
document.addEventListener('visibilitychange',async()=>{
  if((!appHost&&!installed)||document.hidden||!user||exampleMode)return
  try {
    const result=await api('check', {}, true)
    if(result.who!==user.who){sessionStorage.clear();return signInPage()}
    if(!exampleMode && !document.hidden){
      updateDot(result.newUpdates)
      unreadIndicator(result.unread||0)
    }
  } catch {
    if(navigator.onLine && !document.hidden) notify('Could not verify this session. Refresh to retry.')
  }
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload()
})
let user,
  map,
  layer,
  page,
  active = 'public',
  timer,
  sequence = 0
function notify(s) {
  clearTimeout(timer)
  const root = $('modal').open ? $('modal') : document.body
  if (!$('toast')) {
    const t = document.createElement('div')
    t.id = 'toast'
    t.setAttribute('role','status')
    root.append(t)
  }
  root.append($('toast'))
  $('toast').textContent = s
  $('toast').hidden = false
  timer = setTimeout(() => {
    if ($('toast')) $('toast').hidden = true
  }, Math.min(6000,2000+String(s).length*30))
}
let pendingActions = 0, activityDelay
async function api(action, p = {}, quiet = false, signal) {
  if (exampleMode) return exampleData(action, p)
  const controller = new AbortController()
  const cancel=()=>controller.abort()
  if(signal?.aborted)cancel()
  else signal?.addEventListener('abort',cancel,{once:true})
  const timeout = setTimeout(() => controller.abort(),
    ['heights','find','import'].includes(action) ? 120000 : 35000)
  if (!quiet && ++pendingActions === 1)
    activityDelay = setTimeout(() => { $('loadingBar').hidden = false }, 240)
  let res, data
  try {
    res = await fetch(appHost ? 'https://decayindex.co.uk/api' : '/api', {
      signal: controller.signal,
      credentials: 'include',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...p, action, acting: user?.who }),
    })
    data = await res.json()
  } catch (e) {
    if (controller.signal.aborted) throw Error('Request timed out. Check for changes before retrying.')
    if (!navigator.onLine) throw Error('You’re offline. Reconnect to continue.')
    throw Error('Couldn’t reach DecayIndex. Please try again shortly.')
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort',cancel)
    if (!quiet && --pendingActions === 0) {
      clearTimeout(activityDelay)
      $('loadingBar').hidden = true
    }
  }
  if (res.status === 401 && (user || appHost)) {
    sessionStorage.clear()
    signInPage()
    throw Error('Please sign in')
  }
  if (!res.ok) throw Error(data?.error || 'Service unavailable. Please try again.')
  if (
    [
      'login',
      'join',
      'switch',
      'forget',
      'logout',
      'recover',
      'password',
    ].includes(action)
  )
    sessionEvents?.postMessage('changed')
  return data
}
const on = (id, fn) => {
  if ($(id)) $(id).onclick = fn
}
const btn = (id, title, c = 'wide') =>
  '<button type="button" id="' +
  id +
  '" class="' +
  c +
  '">' +
  esc(title) +
  '</button>'
let nextField = 0
const field = (
  key,
  label,
  max = 90,
  value = '',
  type = 'text',
  required = true,
  id = 'field-' + ++nextField,
) =>
  '<label for="'+id+'">' +
  esc(label) +
  '</label>' +
  (type === 'note'
    ? '<textarea id="'+id+'" name="' +
      key +
      '" maxlength="' +
      max +
      '" ' +
      (required ? 'required' : '') +
      '>' +
      esc(value) +
      '</textarea>'
    : '<input id="'+id+'" name="' +
      key +
      '" type="' +
      type +
      '" maxlength="' +
      max +
      '" value="' +
      esc(value) +
      '" ' +
      (required ? 'required' : '') +
      ' autocomplete="' +
      (type === 'password' ? 'current-password' : 'off') +
      '">')
const form = (id, html, title) =>
  '<form id="' +
  id +
  '">' +
  html +
  '<button class="primary">' +
  esc(title) +
  '</button></form>'
function submit(id, fn) {
  $(id).onsubmit = async (e) => {
    e.preventDefault()
    const f = e.currentTarget,
      b =
        e.submitter ||
        f.querySelector('button.primary,button[type=submit],button:not([type])')
    if (b?.disabled || f.hasAttribute('aria-busy')) return
    f.setAttribute('aria-busy','true')
    if (b) b.disabled = true
    try {
      await fn(Object.fromEntries(new FormData(f)))
    } catch (err) {
      notify(err.message)
    } finally {
      f.removeAttribute('aria-busy')
      if (b) b.disabled = false
    }
  }
}
window.addEventListener('offline', () => notify('You’re offline. Reconnect to load or save changes.'))
window.addEventListener('online', () => notify('Back online'))
window.addEventListener('unhandledrejection', (e) => {
  notify(e.reason.message || 'Please try again')
})
const icons = {
  home:'M3 11l9-8 9 8v10h-7v-7h-4v7H3z',
  factory:'M3 21V10l6 3V9l6 4V3h4l2 18zM7 17h1m4 0h1m4 0h1',
  care:'M3 5h18v16H3zM9 5V2h6v3m-3 4v8m-4-4h8',
  book:'M12 5Q7 2 2 5v15q5-3 10 0 5-3 10 0V5Q17 2 12 5v15',
  tunnel:'M3 20v-8a9 9 0 0 1 18 0v8H3zm5 0v-8a4 4 0 0 1 8 0v8',
  rail:'M6 18l-2 4m14-4 2 4M5 3h14v14H5zM5 11h14m-7-8v8m-4 3h1m6 0h1',
  lodging:'M3 19V5m0 10h18v4m0-4v-5a2 2 0 0 0-2-2h-7v7M7 7a2 2 0 1 0 .1 0',
  store:'M2 10h20l-3-7H5zM4 10v11h16V10m-9 11v-7h5v7',
  church:'M12 8V2m-3 3h6M3 21V13l9-5 9 5v8H3zm7 0v-5a2 2 0 1 1 4 0v5',
  farm:'M12 22V4m0 9C2 14 4 4 4 4c7 0 8 5 8 9zm0 5c10 1 8-9 8-9-7 0-8 5-8 9z',
  heritage:'M2 8l10-6 10 6H2zM5 11v7m5-7v7m4-7v7m5-7v7M3 21h18',
  refresh:'M20 10a8 8 0 1 0-1.6 7.6M20 4v6h-6',
  settings:'M12 2l1.9 2.8 3.3-.6.7 3.3L21 9l-1.4 3 1.4 3-3.1 1.5-.7 3.3-3.3-.6L12 22l-1.9-2.8-3.3.6-.7-3.3L3 15l1.4-3L3 9l3.1-1.5.7-3.3 3.3.6L12 2zM15.3 12a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 0 1 6.6 0',
  library:'M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z',
  updates:'M5 10a7 7 0 0 1 14 0c0 4 1 5 2 7H3c1-2 2-3 2-7M10 20a2.4 2.4 0 0 0 4 0',
  pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  plus:'M12 5v14M5 12h14',
  zoomIn:'M10 3a7 7 0 1 0 .1 0M15 15l6 6M7 10h6m-3-3v6',
  zoomOut:'M10 3a7 7 0 1 0 .1 0M15 15l6 6M7 10h6',
  copy:'M9 9h12v12H9zM5 15H3V3h12v2',
  share:'M12 3v12M7 8l5-5 5 5M5 11H3v10h18V11h-2',
  back:'M20 12H4m7-7-7 7 7 7',
  more:'M5 12h.1m6.9 0h.1m6.9 0h.1',
  filter:'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  frame:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M9 12h6m-3-3v6',
  cloud:'M5 7a7 7 0 0 1 14 3 5 5 0 0 1 1 9M16 19H6a5 5 0 0 1-1-10M3 3l18 18',
  compassArrow:'M3 10 21 3l-7 18-3-8z',
  send:'m3 3 19 9-19 9 4-9zm4 9h14',
  time:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  close:'M5 5l14 14M5 19 19 5',
  arrow:'M5 12h14m-6-6 6 6-6 6',
  kit:'M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M8 6h8a5 5 0 0 1 5 5v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a5 5 0 0 1 5-5ZM7 22v-6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v6M9 10h6',
  maps: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15',
  finder: 'M10 4a7 7 0 1 0 .1 0M15 15l6 6',
  high: 'M12 4v4M7 21l5-13 5 13M9 16l7 4M15 16l-7 4M5 21h14M8 4q-3 3 0 6m8-6q3 3 0 6',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  layers: 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',
  forum:
    'M21 14a4 4 0 0 1-4 4H9l-6 4V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4zM8 9h8m-8 4h5',
  people:
    'M9 4a4 4 0 1 0 .1 0M2 21v-2c0-6 14-6 14 0v2M16 4a4 4 0 0 1 0 8m2 3q4 1 4 6',
  admin: 'M12 2 3 6v5q1 8 9 11 8-3 9-11V6zM8 11l3 3 5-5',
  coins: 'M3 6a9 4 0 1 0 18 0 9 4 0 1 0-18 0M3 6v12a9 4 0 0 0 18 0V6M3 12a9 4 0 0 0 18 0',
  invite: 'M4 5h16v14H4zM4 6l8 6 8-6',
  edit: 'M16 4l4 4M3 21l5-1L21 7l-4-4L4 16z',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 1 0 .1 0',
  check: 'M4 12l5 5L20 6',
  film: 'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4m10 0h4M3 15h4m10 0h4M7 12h10',
  heart: 'M12 21 4 13C-3 6 7-1 12 6c5-7 15 0 8 7z',
  gem: 'M2 9l5-6h10l5 6-10 12zM2 9h20M8 9l4 12 4-12-4-6z',
  flag: 'M5 22V4q4-3 8 0t7 0v10q-4 3-8 0t-7 0',
  eye: 'M2 12q10-16 20 0-10 16-20 0M12 9a3 3 0 1 0 .1 0',
  moon: 'M20 15A9 9 0 0 1 9 3a9.4 9.4 0 1 0 11 12z',
  flame: 'M12 22c-9 0-10-10-4-15l2 5q4-4 2-10c12 9 10 20 0 20z',
  globe: 'M12 2a10 10 0 1 0 .1 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  music: 'M9 18V5l12-2v13M9 9l12-2M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 16a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  trophy: 'M6 3h12v5a6 6 0 0 1-12 0zM6 5H2q0 7 6 7M18 5h4q0 7-6 7M12 14v7M7 21h10',
  key: 'M10 14a6 6 0 1 1 3 3l-5 5H2v-5l3-3zM16 7h.1',
  aperture: 'M12 2a10 10 0 1 0 .1 0M12 2l6 11M22 12H10M17 21l-6-11M2 12h8M6 4l6 11M6 20l6-11',
  star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7z',
  crown: 'M3 6l5 5 4-8 4 8 5-5-2 12H5zM6 21h12',
  compass: 'M12 2a10 10 0 1 0 .1 0M16 8l-2 6-6 2 2-6z',
  user: 'M12 3a4 4 0 1 0 .1 0M4 21c0-9 16-9 16 0',
}
const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' +
  icons[k] +
  '"/></svg>'
const avatar = (u, size = 34) =>
  '<span class="avatar" style="--diam:' +
  size +
  'px;--tint:' +
  (u.accent || '#c7fc77') +
  '" data-initial="'+esc((u.display||u.id||'?').slice(0,1).toUpperCase())+'">' +
  (!u.avatar && u.id==='decayindex' ? '<img src="/icon-192.png" alt="">' : u.avatar
    ? '<img loading="lazy" decoding="async" src="' + mediaBase + u.avatar + '" alt="">'
    : esc((u.display || u.id).slice(0, 1).toUpperCase())) +
  '</span>'
function gradientInk(a,b) {
  const brightness = colour => [1,3,5].reduce((sum,index,i) =>
    sum + parseInt(colour.slice(index,index+2),16) * [.299,.587,.114][i], 0)
  return brightness(a) + brightness(b) > 270 ? '#0b100f' : '#fff'
}
const badge = (r) => nameRole(r)
  ? '<span class="roleMarkLabel">'+roleMark(r)+'<span>'+esc(r.title)+'</span></span>' :
  '<span class="badge' + (r.gradient ? ' blend' : '') + '" style="--tone:' +
  r.color + (r.gradient ? ';--end:' + r.gradient + ';--ink:' + gradientInk(r.color,r.gradient) : '') +
  '" data-badge="'+esc(r.title)+'" tabindex="0" role="button" aria-label="'+esc(r.title)+'">' +
  icon(r.symbol || 'check') + '<span class="rankTitle">'+esc(r.title)+'</span>' +
  '</span>'
function achievementList(u){
  return [[u.publicPins>=1,'Cartographer · First public spot','maps','#86edcd'],
    [u.publicPins>=10,'Explorer · 10 public spots','compass','#93baff'],
    [u.acclaimed>=1,'Community pick · Highly rated spot','gem','#ffc77d'],
    [u.visits>=7,'Regular · 7 active days','flame','#ff9672'],
    [u.recruits>=1,'Connector · First referral','people','#bbadff'],
    [u.avatar && u.cover,'Curator · Avatar and cover','camera','#f5aedd'],
    [Date.now()-u.created>=90*86400000,'Veteran · 90 days','flag','#bbed98']]
 }
function achievements(u){
  return achievementList(u).filter(([active])=>active).map(([,title,symbol,color])=>badge({title,symbol,color})).join('')
}
function badgeHint(e){
  const b=e.target.closest?.('.badges [data-badge],.nameMark[data-badge]')
  if(!b)return
  if(e.type==='keydown' && !['Enter',' '].includes(e.key)) return
  if(e.type==='click'||e.type==='keydown'){e.preventDefault();e.stopPropagation()}
  $('badgeHint')?.remove()
  const hint=document.createElement('div')
  hint.id='badgeHint'
  hint.textContent=b.dataset.badge
  if(b.closest('dialog')) {
    b.parentNode.querySelector('.inlineHint')?.remove()
    hint.className='inlineHint';hint.style.position='static';b.parentNode.append(hint)
    setTimeout(()=>hint.remove(),2600);return
  }
  document.body.append(hint)
  const rect=b.getBoundingClientRect()
  hint.style.left=Math.max(6,Math.min(innerWidth-hint.offsetWidth-6,rect.left+rect.width/2-hint.offsetWidth/2))+'px'
  hint.style.top=(rect.top<50?rect.bottom+6:rect.top-hint.offsetHeight-6)+'px'
  setTimeout(()=>hint.remove(),2600)
}
for(const event of ['mouseover','click','keydown','focusin']) document.addEventListener(event,badgeHint,true)
function nameRole(r){
  return Object.hasOwn(marks,r.symbol) ? r.symbol : null
}
const marks={
  staff:['Staff','#ffb760','<path fill="currentColor" d="M12 1 22 5v6q0 7-10 12Q2 18 2 11V5z"/><path fill="#22180b" d="m12 5 2 4 4 .5-3 3 .6 4.5-3.6-2-3.6 2 .6-4.5-3-3L10 9z"/>'],
  dev:['Development team','#c9a7ff','<path stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" fill="none" d="m7 7-5 5 5 5m10-10 5 5-5 5M14 3 10 21"/>'],
  verified:['Verified','#54baff','<path fill="currentColor" d="M12 0l3.1 2.4 4-.1 1.1 3.9 3.3 2.3-1.3 3.6 1.3 3.8-3.3 2.2-1.2 3.8-4-.2-3 2.3-3-2.3-4 .2-1.2-3.8-3.3-2.2 1.3-3.8L.5 8.5l3.3-2.3L5 2.3l4 .1z"/><path d="m6.6 12 3.6 3.6 7-7" stroke="#071623" stroke-width="2.6" fill="none"/>']
}
function markIcon(key,color){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" style="color:'+color+'">'+marks[key][2]+'</svg>'
}
function roleMark(r,interactive=true){
  const label=esc(r.title)
  if(!interactive)return '<span class="nameMark" role="img" title="'+label+'" aria-label="'+label+'">'+markIcon(r.symbol,r.color)+'</span>'
  return '<span class="nameMark" tabindex="0" role="button" aria-label="'+label+'" data-badge="'+label+'">'+markIcon(r.symbol,r.color)+'</span>'
}
function identityMarks(u,interactive){
  const ids=JSON.parse(u.badges||'[]')
  return Object.keys(marks).map(key=>{
    const role=(user?.ranks||[]).find(r=>r.symbol===key && ids.includes(r.id))
    return role ? roleMark(role,interactive) : ''
  }).join('')
}
function badges(u, ranks = user.ranks) {
  const ids = JSON.parse(u.badges || '[]')
  return (
    '<div class="badges">' + posterBadge(u.id) + achievements(u) +
    ranks
      .filter((r) => ids.includes(r.id) && !nameRole(r))
      .map(badge)
      .join('') +
    '</div>'
  )
}
const handleName = (u,interactive=true) => esc(u.display || u.id) + identityMarks(u,interactive)
function titlebar() {
  $('profile').innerHTML =
    avatar(user.me) + '<span>' + handleName(user.me,false) + '</span>'
  $('wallet').innerHTML = icon('coins') + '<b>' + (user.coins || 0) + '</b>'
}
async function proof(name, password) {
  const e = new TextEncoder(),
    key = await crypto.subtle.importKey(
      'raw',
      e.encode(password),
      'PBKDF2',
      false,
      ['deriveBits'],
    )
  const bytes = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: e.encode('DecayIndex/v6/' + (['decayindex','yuyh'].includes(name.trim().toLowerCase())?'vibecodrr':name.trim().toLowerCase())),
      iterations: 600000,
      hash: 'SHA-256',
    },
    key,
    256,
  )
  return [...new Uint8Array(bytes)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
}
let incoming = new URLSearchParams(location.search).get('ref') || ''
function auth(tab = incoming ? 'join' : 'login', message = '', adult=false) {
  const login = tab === 'login'
  removeChallenge()
  if(!login && !adult)return ageQuestion(false)
  $('auth').innerHTML =
    '<small class="eyebrow">' +
    icon('user') +
    ' ' +
    (login ? 'Member access' : 'Public registration') +
    '</small><h2>' +
    (login ? 'Welcome back' : 'Join DecayIndex') +
    '</h2><p>' +
    (message ||
      (login
        ? 'Sign in to your maps and community.'
        : 'Choose a public username and a private password.')) +
    '</p>' +
    form(
      'access',
      '<label for="username">Username</label><input id="username" required spellcheck="false" autocomplete="username" name="name" maxlength="24" autocapitalize="none" pattern="[a-zA-Z0-9_\\-]{3,24}" placeholder="Username" title="3–24 letters, numbers, hyphens or underscores"><label for="password">Password</label><div class="pass"><input id="password" type="password" required autocomplete="' +
        (login ? 'current' : 'new') +
        '-password" minlength="12" maxlength="128" name="password" placeholder="' +
        (login ? 'Your password' : 'At least 12 characters') +
        '"><button type="button" class="plain" id="show" aria-label="Show password" aria-pressed="false">Show</button></div><small id="capsHint" hidden>Caps Lock is on</small>' +
        (login ? '' : field('affiliate','Affiliate code · optional',24,incoming,'text',false) +
          '<label class="termsCheck"><input type="checkbox" required name="terms" value="uk1"> I agree to the <a href="/terms" target="_blank" rel="noopener">Terms & safety rules</a>.</label><p class="notice">Your username and public contributions are visible to members. Read our <a href="/privacy" target="_blank" rel="noopener">privacy notice</a>. For abuse prevention, we save Cloudflare’s approximate signup city and country for owner review.</p>'+
          '<div id="challenge" aria-live="polite">Loading security check…</div>') +
        '<p role="alert" id="error" hidden></p>',
      login ? 'Sign in   →' : 'Create account   →',
    ) +
    (login
      ? '<div class="switch">'+btn('join','Create account','plain')+
        btn('helpLogin','Forgot password?','plain')+'</div>'
      : btn('back', '← Back to sign in', 'plain wide'))
  on('helpLogin',()=>recoveryForm(''))
  const password=$('password')
  password.onkeydown=password.onkeyup=e=>{$('capsHint').hidden=!e.getModifierState?.('CapsLock')}
  password.onblur=()=>{$('capsHint').hidden=true}
  on('show', () => {
    const p = $('password')
    p.type = p.type === 'password' ? 'text' : 'password'
    $('show').textContent = p.type === 'password' ? 'Show' : 'Hide'
    $('show').setAttribute('aria-pressed',String(p.type!=='password'))
    $('show').setAttribute('aria-label',$('show').textContent+' password')
  })
  if (!login) mountChallenge()
  on('back', () => auth('login'))
  on('join', () => auth('join'))
  submit('access', async (p) => {
    try {
      await api(tab, {
        name: p.name,
        proof: await proof(p.name, p.password),
        affiliate: p.affiliate?.trim(),
        adult:!login, terms:p.terms,
        challenge: p['cf-turnstile-response'],
      })
      removeChallenge()
      incoming = ''
      await start()
    } catch (e) {
      if (!login) resetChallenge()
      $('error').hidden = false
      $('error').textContent = e.message
    }
  })
}
document.addEventListener('error',event=>{
  const img=event.target
  if(!(img instanceof HTMLImageElement))return
  const holder=img.parentElement
  if(holder?.matches('.avatar'))holder.textContent=holder.dataset.initial||'?'
  else if(holder?.matches('.spotArt'))img.outerHTML=icon('pin')
  else if(holder?.matches('.miniCover,.rowArt'))img.remove()
  else if(holder?.matches('.zoom')){
    holder.disabled=true
    holder.innerHTML=icon('camera')+'<span>Photo unavailable</span>'
  }
},true)
document.addEventListener('load', e=>{
  const img=e.target
  if(img.matches?.('.gallery .zoom img') && img.naturalHeight>4*img.naturalWidth)img.classList.add('stretched')
},true)
function photoGrid(ids = [],subject='Member photograph',sources=[]) {
  return ids.length
    ? '<div class="gallery g' +
        ids.length +
        '">' +
        ids
          .map(
            (id,i) =>
              '<button type="button" class="zoom" data-img="' +
              id +
              '"'+(sources[i]?' data-original="'+esc(sources[i].target)+'" data-source="'+esc(sources[i].kind)+'"':'')+
              '><img loading="lazy" decoding="async" alt="'+esc(sources[i]?.title||subject)+' · photo '+(i+1)+' of '+ids.length+'" src="' + mediaBase +
              id +
              '"></button>',
          )
          .join('') +
        '</div>'
    : ''
}
document.addEventListener('click', (e) => {
  const image = e.target.closest('[data-img]')
  if (image) {
    const viewer = $('viewer')
    const gallery = [...(image.closest('.gallery') || image.parentElement).querySelectorAll('[data-img]:not(:disabled)')]
    let index = gallery.indexOf(image)
    viewer.innerHTML =
      '<img alt="'+esc(image.querySelector('img')?.alt||'Member photograph')+'" src="' + mediaBase +
      image.dataset.img +
      '">' +
      '<div class="viewTools">'+actionButton('zoomPhoto','zoomIn','Zoom in','',true)+actionButton('dismiss','close','Close photo','',true)+'</div>'+
      (gallery.length > 1 ? '<div class="photoNav"><button aria-label="Previous photo" id="prevPhoto">‹</button><span id="photoCount" aria-live="polite"></span><button aria-label="Next photo" id="nextPhoto">›</button></div>' : '') +
      '<div class="photoActions">'+(image.dataset.original?btn('viewOriginal',image.dataset.source==='places'?'View place':'View post','fit'):'')+
      '<select id="photoFit" aria-label="Correct stretched photo"><option value="">Original size</option><option value="0.5625">Portrait 9:16</option><option value="0.75">Portrait 3:4</option><option value="1">Square</option><option value="1.333333">Landscape 4:3</option><option value="1.777778">Landscape 16:9</option></select></div>'
    viewer.showModal()
    on('viewOriginal',()=>{
      const {source,original}=gallery[index].dataset
      viewer.close()
      if(source==='places')placePage(original)
      else thread(original)
    })
    const photo = viewer.querySelector('img'), fit = $('photoFit')
    const zoom=photoZoom(viewer,photo)
    fit.onchange = () => {
      zoom.reset()
      const ratio = Number(fit.value)
      photo.style.width = ratio ? 'min(100vw,'+(ratio*100)+'dvh)' : ''
      photo.style.height = ratio ? 'min(100dvh,'+(100/ratio)+'vw)' : ''
      photo.style.objectFit = ratio ? 'fill' : ''
    }
    const adjust = () => {
      if(photo.naturalWidth && photo.naturalHeight > 4*photo.naturalWidth){
        fit.value='0.5625'
        fit.onchange()
      }
    }
    photo.onload=adjust
    if(photo.complete)adjust()
    function changePhoto(delta) {
      index = (index + delta + gallery.length) % gallery.length
      const next = gallery[index]
      fit.value = ''
      fit.onchange()
      if($('viewOriginal'))$('viewOriginal').textContent=next.dataset.source==='places'?'View place':'View post'
      photo.alt = next.querySelector('img')?.alt || 'Member photograph'
      photo.src = mediaBase + next.dataset.img
      $('photoCount').textContent = (index+1)+' / '+gallery.length
      if (!reduced()) photo.animate([{opacity:.6,translate:delta*12+'px 0'},{opacity:1,translate:'0 0'}],{duration:190,easing:'ease-out'})
    }
    on('prevPhoto',()=>changePhoto(-1))
    on('nextPhoto',()=>changePhoto(1))
    if ($('photoCount')) $('photoCount').textContent = (index+1)+' / '+gallery.length
    viewer.onkeydown = e => {
      if(e.target===fit || e.metaKey || e.ctrlKey || e.altKey)return
      if(zoom.key(e))return
      if (gallery.length < 2 || !['ArrowLeft','ArrowRight'].includes(e.key)) return
      e.preventDefault()
      changePhoto(e.key === 'ArrowLeft' ? -1 : 1)
    }
    let touch
    photo.ontouchstart = e => {touch = !zoom.active() && e.touches.length === 1 ? e.touches[0] : null}
    photo.ontouchend = e => {
      if (!touch || gallery.length < 2 || window.visualViewport?.scale > 1) return
      const end = e.changedTouches[0], dx = end.clientX - touch.clientX
      if (Math.abs(dx) > 48 && Math.abs(dx) > 1.5*Math.abs(end.clientY-touch.clientY)) changePhoto(dx < 0 ? 1 : -1)
      touch = null
    }
    viewer.onclick = e => {if (e.target === viewer || e.target.closest('#dismiss')) viewer.close()}
  }
  const u = e.target.closest('[data-profile]')
  if (u) {
    $('modal').close()
    profile(u.dataset.profile)
  }
})
async function jpeg(file, limit) {
  if (!file?.size || file.size > 22000000)
    throw Error('Choose a non-empty photo under 22 MB.')
  // Some Android providers return image/jpg, a generic MIME type or no type.
  const header = new Uint8Array(await file.slice(0, 128).arrayBuffer())
  const ascii = String.fromCharCode(...header)
  let type
  if (ascii.startsWith('\xff\xd8\xff')) type='image/jpeg'
  else if (ascii.startsWith('\x89PNG\r\n\x1a\n')) type='image/png'
  else if (ascii.startsWith('RIFF') && ascii.slice(8,12)==='WEBP') type='image/webp'
  else if (ascii.slice(4,8)==='ftyp' && /avif|avis/.test(ascii.slice(8))) type='image/avif'
  else throw Error('Choose a JPEG, WebP, AVIF or PNG photo.')
  const blob = file.type === type ? file : file.slice(0,file.size,type)
  let im
  try {
    im = await createImageBitmap(blob)
  } catch {
    try {
      im = new Image()
      im.src = await new Promise((resolve,reject)=>{
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      })
      await im.decode()
    } catch {
      throw Error('Cannot read this photo. Try saving a new JPEG copy.')
    }
  }
  try {
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d')
    for (let max = limit; max >= 240; max = Math.floor(max * 0.8)) {
      const ratio = Math.min(1, max / Math.max(im.width, im.height))
      canvas.width = Math.max(1, Math.round(im.width * ratio))
      canvas.height = Math.max(1, Math.round(im.height * ratio))
      ctx.drawImage(im, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/jpeg', 0.83).split(',')[1]
      if (data.length < 355000) return data
    }
    throw Error('Choose a smaller photo.')
  } finally {
    im.close?.()
  }
}
function picker(
  box,
  initial = [],
  limit = 4,
  title = 'Add photos',
  width = 1600,
) {
  const target = $(box),
    values = initial.slice()
  let busy = false
  function render() {
    target.innerHTML =
      '<div class="thumbs">' +
      values
        .map(
          (v, i) =>
            '<button type="button" aria-label="Remove photo" data-remove="' +
            i +
            '"><img alt="" src="' +
            (v.length === 48 ? mediaBase + v : 'data:image/jpeg;base64,' + v) +
            '"><span>×</span></button>',
        )
        .join('') +
      '</div><label class="upload">' +
      icon('camera') +
      esc(title) +
      ' · ' +
      values.length +
      '/' +
      limit +
      '<input type="file" accept="image/jpeg,image/jpg,image/png,image/webp,image/avif,.jpg,.jpeg,.jfif,.png,.webp,.avif" ' +
      (limit > 1 ? 'multiple' : '') +
      '></label>'
    target.querySelectorAll('[data-remove]').forEach(
      (el) =>
        (el.onclick = () => {
          values.splice(+el.dataset.remove, 1)
          render()
        }),
    )
    target.querySelector('input').onchange = async (e) => {
      const files = Array.from(e.target.files)
      if (!files.length) return
      busy = true
      try {
        if (limit !== 1 && files.length + values.length > limit)
          throw Error('Choose up to four photos.')
        target.innerHTML = '<div class="busy"></div>'
        for (const f of files) {
          const next = await jpeg(f, width)
          if (limit === 1) values.length = 0
          values.push(next)
        }
      } catch (e) {
        notify(e.message)
      } finally {
        busy = false
        render()
      }
    }
  }
  render()
  return () => {
    if (busy) throw Error('Please wait for your photos to finish processing.')
    return values
  }
}

const sections = [
  ['maps', 'Maps', 'Worldwide pins on satellite, street and 3D maps.'],
  ['finder', 'Spot Finder', 'Compare local news, heritage records and photos.'],
  ['high', 'Climb', 'Explore cranes, masts and industrial towers worldwide.'],
  ['forum', 'Forum', 'Post photo stories and join discussions.'],
  ['people', 'Members', 'Follow explorers and browse their portfolios.'],
]
const personal = [
  ['library','My places','Saved spots, visits and pins you added.'],
  ['updates','Updates','Spot comments, forum replies and kit discussions.'],
  ['reports','Reports','Track problems you report.','flag'],
  ['kit','Kit','Share your gear, compare products and ask for recommendations.'],
  ['messages','Messages','Chat privately with other members.','invite'],
  ['badges','Badge guide','Track your achievements and see how to earn each badge.','trophy'],
  ['profile', 'Profile', 'Customise your gallery, social links and badges.', 'user'],
  ['wallet', 'Earn coins', 'Earn coins for visits, spots, ratings and referrals. Preview profile styles.', 'coins'],
]
const featureList = [
  sections[0],
  ['layers', 'Private & shared maps', 'Keep pins private or invite editors and map admins.'],
  ['upload', 'Marker imports', 'Bring pins from Google Earth, My Maps and Map Marker via KML, KMZ, GPX, GeoJSON or CSV.'],
  sections[1], sections[2],
  ['camera', 'Place pages', 'Preview pins, add photos and comments, and compare ratings with reported risk.'],
  sections[3], sections[4], ...personal,
  ['check', 'Quick login', 'Switch between up to three accounts and generate a private recovery key.'],
  ['grid', 'On every screen', 'Install on iOS, download the Android app or use DecayIndex in a desktop browser.'],
]
if(!appHost)$('features').innerHTML = featureList.map(([key, name, text, symbol]) =>
  '<article class="feature tilt reveal">' + icon(symbol || key) +
  '<h3>' + esc(name) + '</h3><p>' + esc(text) + '</p></article>'
).join('')

function navigation() {
  const links = user.admin
    ? [...sections, ['admin', 'Admin', 'Manage community access and roles.']]
    : sections
  $('nav').innerHTML = [...links, ['openMenu', 'All features']].map(([key, name]) =>
    '<button type="button" id="' + key + '" aria-label="' + name +
    '" title="' + name + '">' + icon(key === 'openMenu' ? 'grid' : key) + '</button>'
  ).join('')
  const menu = $('directoryMenu')
  const actions = {
    maps: () => maps(), finder: () => research(false), high: () => research(true),
    forum, people, admin: () => admin(),
  }
  for (const [key] of links) on(key, actions[key])
  $('nav').style.setProperty('--count', links.length + 1)
  bindDock($('nav'))
  $('openMenu').setAttribute('aria-haspopup', 'dialog')
  on('openMenu', () => {
    $('destinations').innerHTML = [...links, ...personal].map(([key, name, text, symbol],i) =>
      '<button data-order="'+i+'" data-go="' + key + '"' + (page === key ? ' aria-current="page"' : '') +
      '>' + icon(symbol || key) + '<span><b>' + esc(name) +
      '</b><span>' + esc(text) + '</span></span></button>'
    ).join('')
    const filter = $('featureSearch')
    filter.value = ''
    $('noFeature').hidden = true
    $('menuVersion').hidden=false
    menu.showModal()
    menu.scrollTop = 0
    if (matchMedia('(pointer:fine)').matches) filter.focus({preventScroll:true})
  })
  $('featureSearch').oninput = e => {
    const q = e.target.value.trim().toLowerCase()
    $('menuVersion').hidden=!!q
    const container=$('destinations')
    const ranked=[...container.children].map(button=>{
      const key=button.dataset.go
      const label=button.querySelector('b').textContent.toLowerCase()
      const alias={high:'high points',people:'explorers',messages:'dms',kit:'gear',badges:'achievements',library:'favourites favorites bookmarks saved visited pins',updates:'notifications inbox comments'}[key]||''
      const rank=!q||key===q||label===q?0:label.includes(q)||key.includes(q)||alias.includes(q)?1:
        button.textContent.toLowerCase().includes(q)?2:3
      button.hidden=rank===3
      return {button,rank}
    })
    if(!q)ranked.sort((a,b)=>a.button.dataset.order-b.button.dataset.order)
    else ranked.sort((a,b)=>a.rank-b.rank)
    container.append(...ranked.map(r=>r.button))
    $('noFeature').hidden=ranked.some(r=>r.rank<3)
  }
  $('featureSearch').onkeydown = e => {
    const first = $('destinations').querySelector('button:not([hidden])')
    if (e.key === 'Enter') {e.preventDefault(); first?.click()}
    if (e.key === 'ArrowDown') {e.preventDefault(); first?.focus()}
  }
  on('dismissMenu', () => menu.close())
  on('directoryMenu', (e) => {
    const target = e.target.closest('[data-go]')
    if (target) {
      menu.close()
      const key = target.dataset.go
      if (key === 'reports') reportCentre()
      else if (key === 'kit') kitFeed()
      else if (key === 'badges') badgeGuide().catch(e=>notify(e.message))
      else if (key === 'profile') profile()
      else $(key).click()
    } else if (e.target === menu) menu.close()
  })
}

// Load the map engine alongside the signed-in request, never on the login page.
let mapEngine
const satelliteSource='https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
function loadMapEngine() {
  if (mapEngine) return mapEngine
  function asset(style) {
    return new Promise((resolve, reject) => {
      const el = document.createElement(style ? 'link' : 'script')
      el.onload = resolve
      el.onerror = () => reject(Error('Map tools couldn’t load. Refresh to retry.'))
      if (style) {
        el.rel = 'stylesheet'
        el.href = '/leaflet.css?v=ux128'
        document.head.insertBefore(el,document.querySelector('link[rel=stylesheet]'))
      } else {
        el.src = '/leaflet.js?v=ux128'
        document.head.append(el)
      }
    })
  }
  return mapEngine = Promise.all([asset(true),asset(false),loadFeature('map-ui')]).catch(e=>{
    mapEngine=null
    throw e
  })
}
async function start() {
  if(needsApp){
    const next=new URLSearchParams(location.search).get('next')
    return location.replace('https://app.decayindex.co.uk'+(/^\/[a-z-]+(\/[-\w]+)?\/?$/.test(next||'') && next!='/login'?next:'/'))
  }
  const [, section, selected] = location.pathname.split('/')
  const includeMap = section === 'maps' ? selected || active :
    ['', 'login', 'invites', 'wallet'].includes(section) ? active : undefined
  const [home] = await Promise.all([api('home', {includeMap}), loadMapEngine()])
  user = home
  document.documentElement.classList.remove('launching')
  if(user.needsAgreement)return ageQuestion(true)
  $('gate').hidden = true
  $('learn').hidden = true
  $('toTop').hidden = true
  window.scrollTo(0, 0)
  $('auth').replaceChildren()
  document.body.classList.add('signed')
  localStorage.removeItem('ticket')
  // Wait until the destination is known before loading a map preview.
  $('mapTools').hidden = true
  $('app').hidden = false
  if (!map) {
    map = L.map('map', {
      minZoom: 0,
      maxZoom: 19,
      zoomControl: false,
      preferCanvas: true,
      worldCopyJump: true,
      zoomAnimation: !reduced(),
      fadeAnimation: !reduced(),
      inertia: !reduced(),
      wheelDebounceTime: 60,
      wheelPxPerZoomLevel: 95,
      bounceAtZoomLimits: false,
      attributionControl: true,
    }).setView([53.479, -2.24], 13)
    map.attributionControl.setPrefix(false)
    const satellite = L.tileLayer(
      satelliteSource,
      {
        maxZoom: 19,
        keepBuffer: liteMode() ? 1 : 3,
        updateWhenIdle: liteMode(),
        updateInterval: 180,
        maxNativeZoom: 18,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      },
    )
    map.once('showbase', () => {
      if (!reliefMap) (aerial ? satellite : streets).addTo(map)
      placeLabels(map)
    })
    let aerial = true
    const streets = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 19,
        keepBuffer: liteMode() ? 1 : 3,
        updateWhenIdle: liteMode(),
        updateInterval: 180,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      },
    )
    function switchTiles() {
      map.removeLayer(aerial ? satellite : streets)
      aerial = !aerial
      ;(aerial ? satellite : streets).addTo(map)
      $('basemap').classList.toggle('road', !aerial)
      $('map').classList.toggle('streets', !aerial)
      map.fire('basemapchange')
    }
    map.on('terrainopen', () => map.removeLayer(aerial ? satellite : streets))
    map.on('terrainclose', () => (aerial ? satellite : streets).addTo(map))
    on('basemap', () => chooseLayers(aerial, switchTiles))
    monitorBasemap(map,satellite,streets,switchTiles)
    bindLocation()
    layer = L.layerGroup().addTo(map)
    // Wait for the second tap before creating a preview during double-tap zoom.
    let pendingPin
    const cancelPin = () => clearTimeout(pendingPin)
    map.on('dblclick movestart dragstart zoomstart', cancelPin)
    map.on('click', (e) => {
      cancelPin()
      if (page !== 'maps' || e.originalEvent?.detail > 1 || currentSpotCanvas?.openAt(e)) return
      const version = sequence
      pendingPin = setTimeout(() => {
        if (page === 'maps' && version === sequence && !$('directoryMenu').open)
          previewPin(e.latlng)
      }, 300)
    })
  }
  titlebar()
  $('library').innerHTML=icon('library')
  $('updates').innerHTML=icon('updates')
  updateDot(user.newUpdates)
  on('library',()=>myPlaces())
  on('updates',showUpdates)
  on('zoomMore',()=>reliefMap?reliefMap.zoomIn():map.zoomIn())
  on('zoomLess',()=>reliefMap?reliefMap.zoomOut():map.zoomOut())
  $('messages').innerHTML=icon('invite')
  unreadIndicator(user.unread||0)
  on('messages',()=>messages())
  on('wallet', () => openWallet())
  navigation()
  $('command').innerHTML=icon('finder')+'Find a feature<kbd>'+(/Mac|iPad|iPhone/.test(navigator.platform)?'⌘':'Ctrl')+' K</kbd>'
  on('command',()=>$('openMenu').click())
  on('releaseNotes',showRelease)
  on('menuVersion',()=>{$('directoryMenu').close();showRelease()})
  on('brand', () => location.assign(loginBase+'/login'))
  on('profile', previewAccount)
  on('collapse', () => {
    const sheet = $('panel')
    if (!sheet.hidden && !reduced()) {
      const content = sheet.firstChild
      $('collapse').disabled = true
      sheet
        .animate(
          [
            { opacity: 1, translate: '0 0' },
            { opacity: 0, translate: innerWidth <= 820 ? '0 45px' : '-36px 0' },
          ],
          { duration: 230, easing: 'ease-in' },
        )
        .finished.then(() => {
          if (sheet.firstChild === content) sheet.hidden = true
        }, () => {}).finally(() => {
          $('collapse').disabled = false
        })
      $('collapse').textContent = 'Show panel'
      return
    }
    sheet.hidden = !sheet.hidden
    $('collapse').textContent = $('panel').hidden ? 'Show panel' : 'Full map'
  })
  $('search').querySelector('button').innerHTML = icon('finder')
  let searchPin, suggestionTimer, queryVersion=0
  const dismiss=()=>{clearTimeout(suggestionTimer); queryVersion++;$('hits').replaceChildren()}
  $('hits').addEventListener('dismiss',dismiss)
  const query = $('search').elements.q
  let sourceMap
  resetMapSearch = (nextPage,nextMap) => {
    dismiss()
    if(sourceMap && (nextPage!=='maps'||nextMap!==sourceMap)){
      searchPin?.remove()
      searchPin=sourceMap=null
      query.value=''
    }
  }
  query.oninput = () => {
    dismiss()
    if (!query.value.trim()) searchPin?.remove()
    if (query.value.trim().length >= 3) suggestionTimer=setTimeout(()=>findPlaces(query.value,true).catch(()=>{}),600)
  }
  $('search').onkeydown = e => {
    if (e.key === 'Escape') {
      if ($('hits').childElementCount) e.preventDefault()
      dismiss()
      query.focus()
    }
    if (!['ArrowDown','ArrowUp'].includes(e.key)) return
    const choices = [...$('hits').querySelectorAll('button')]
    if (!choices.length) return
    e.preventDefault()
    const at = choices.indexOf(document.activeElement)
    const next = at < 0 ? (e.key === 'ArrowDown' ? 0 : choices.length - 1) : at + (e.key === 'ArrowDown' ? 1 : -1)
    ;(choices[next] || query).focus()
  }
  document.addEventListener('keydown',e=>{
    if(e.key!=='/' || e.metaKey || e.ctrlKey || e.altKey || $('app').hidden || $('app').classList.contains('full') ||
      document.querySelector('dialog[open]') || e.target.closest('input,textarea,select,[contenteditable]')) return
    e.preventDefault()
    query.focus()
    query.select()
  })
  document.addEventListener('pointerdown',e=>{if(!$('search').contains(e.target))dismiss()})
  submit('search', p => findPlaces(p.q,false))
  async function findPlaces(input,suggest) {
    clearTimeout(suggestionTimer)
    const version=++queryVersion
    $('hits').replaceChildren()
    const term = input.trim()
    if (!term) return
    const pair = /^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/.exec(term)
    if (pair && (Math.abs(pair[1]) > 90 || Math.abs(pair[2]) > 180))
      throw Error('Enter a latitude from −90 to 90 and a longitude from −180 to 180.')
    const local = page==='maps' ? searchablePins.filter(x=>x.title.toLowerCase().includes(term.toLowerCase()))
      .slice(0,3).map(x=>({name:x.title+', Saved spot · @'+x.author,lat:x.lat,lon:x.lon,id:x.id})) : []
    const hits = pair ? [{name:term,lat:+pair[1],lon:+pair[2]}] : suggest && local.length ? local : [
      ...local, ...await api('place', {query:term,suggest},suggest).catch(e=>{
        if (local.length || version!==queryVersion) return []
        throw e
      }),
    ]
    if(version!==queryVersion)return
    $('hits').innerHTML=hits.map((x,i)=>{
      const [name,...rest]=x.name.split(', ')
      return '<button type="button" id="place'+i+'" class="placeHit"><b>'+esc(name)+'</b><small>'+esc(rest.join(', '))+'</small></button>'
    }).join('')
    $('hits').scrollTop=0
    if (!suggest && matchMedia('(pointer:coarse)').matches) query.blur()
    if (!hits.length && !suggest) $('hits').innerHTML = '<p>No matches. Try a town, postcode or coordinates.</p>'
    hits.forEach((x, i) =>
      on('place' + i, () => {
        map.fire('manualdestination')
        sourceMap=x.id?active:null
        $('search').elements.q.value = x.name
        searchPin?.remove()
        const pos = [+x.lat,+x.lon], zoom = x.zoom || 16
        const title = document.createElement('span')
        title.textContent = x.name
        searchPin=L.marker(pos,{
          icon:L.divIcon({className:'searchDestination',iconSize:[30,40],iconAnchor:[15,40],html:'<i></i>'}),
          title:x.name, zIndexOffset:1500, bubblingMouseEvents:false,
        }).addTo(map).bindTooltip(title,{offset:[0,-32],direction:'top'})
          .on('click',()=>x.id && page==='maps' ? placePage(x.id) : previewPin(L.latLng(pos)))
        if ($('panel').classList.contains('expanded')) $('grip')?.dispatchEvent(new Event('lower'))
        if (reliefMap) reliefMap.easeTo({center:[+x.lon,+x.lat],zoom:zoom-1,duration:reduced()?0:500})
        else map.setView(pos,zoom,{animate:false})
        dismiss()
        query.blur()
        if(page==='finder'&&$('results')?.childElementCount)research(false)
      }),
    )
    if (pair && !suggest) $('place0').click()
  }
  await route(user)
  if (user.welcome) tour(true)
  const candidate = sessionStorage.getItem('candidate-' + user.who)
  if (candidate) {
    sessionStorage.removeItem('candidate-' + user.who)
    const x = JSON.parse(candidate)
    focus(x)
    editSpot(x)
  }
}
let stopLocation
function bindLocation() {
  const button = $('locate')
  let here, watch, active, following, revision = 0, cancelPrompt
  function label(text, busy = false) {
    button.querySelector('span').textContent = text
    button.title = active ? 'Stop tracking my location' : 'My location'
    button.setAttribute('aria-label', button.title)
    button.setAttribute('aria-pressed', String(!!active))
    if (busy) button.setAttribute('aria-busy','true')
    else button.removeAttribute('aria-busy')
  }
  function pause() {
    revision++
    cancelPrompt?.()
    if (watch != null) navigator.geolocation.clearWatch(watch)
    watch = null
  }
  stopLocation = () => {
    active = following = false
    pause()
    here?.remove()
    here = null
    refreshRelief()
    label('My location')
  }
  function fail(message) {
    stopLocation()
    notify(message)
  }
  function begin() {
    const id = ++revision
    const denied = () => fail('Allow location in device settings for DecayIndex or your browser.')
    function startWatch() {
      if (revision !== id || document.hidden) return
      watch = navigator.geolocation.watchPosition(({coords:c}) => {
        if (revision !== id) return
        const pos = [c.latitude,c.longitude]
        if (!here) {
          here = L.marker(pos, {
            icon: L.divIcon({className:'locationDot', iconSize:[19,19]}),
            interactive:false, keyboard:false, fillColor:'#438dff',
          }).addTo(map)
          if(following){
            $('hits').replaceChildren()
            focus({lat:c.latitude,lon:c.longitude}, true)
          }
          notify((following?'Following your location':'GPS active')+' · ±' + Math.ceil(c.accuracy) + ' m')
          label('Stop GPS')
        } else {
          here.setLatLng(pos)
          if (following) {
            if (reliefMap) reliefMap.easeTo({center:[c.longitude,c.latitude],duration:reduced()?0:350})
            else if (map.distance(map.getCenter(),pos)>3)
              map.panTo(pos,{animate:!reduced(),duration:0.35})
          }
        }
        refreshRelief()
      }, error => {
        if (revision !== id) return
        if (error.code === 1) return denied()
        if (!here) fail('No location fix. Check GPS and try again.')
      }, {enableHighAccuracy:true,timeout:25000,maximumAge:0})
    }
    if (androidBuild < 9 || here) return startWatch()
    function permission(e) {
      cancelPrompt()
      if (e.detail) startWatch()
      else denied()
    }
    const timer = setTimeout(() => fail('Location request timed out. Try again.'),60000)
    cancelPrompt = () => {
      clearTimeout(timer)
      window.removeEventListener('diLocation',permission)
      cancelPrompt = null
    }
    window.addEventListener('diLocation',permission)
    location.href = 'decayindex://location'
  }
  on('locate', () => {
    if (active) return stopLocation()
    if (!navigator.geolocation) return notify('Location unavailable on this device')
    active = following = true
    label('Locating…', true)
    begin()
  })
  map.on('dragstart manualdestination', () => { following = false })
  document.addEventListener('pointerdown', e => {
    if (e.target.closest('#relief')) following = false
  })
  document.addEventListener('visibilitychange', () => {
    if (!active || cancelPrompt) return
    if (document.hidden) pause()
    else if (watch == null) begin()
  })
  window.addEventListener('pagehide',stopLocation)
}
let searchablePins = [], resetMapSearch
let stopPlot
function panel(k, html, clear = true, path) {
  if (!['maps','high','finder','places'].includes(k)) closeTerrain()
  if (!['maps','high','finder'].includes(k)) stopLocation?.()
  clearInterval(dmTimer)
  stopPlot?.()
  stopPlot = null
  searchablePins = []
  resetMapSearch?.(k,active)
  go(
    path ||
      '/' +
        ({ people: 'members', high: 'climb', maps: 'maps/' + active }[
          k
        ] || k),
  )
  if($('toast')&&page!==k)$('toast').hidden=true
  $('app').dataset.page=k
  $('mapZoom').hidden=$('mapTools').hidden = !['maps','high','finder'].includes(k)
  for(const id of ['updates','library','messages','profile']){
    if(k===id)$(id).setAttribute('aria-current','page')
    else $(id).removeAttribute('aria-current')
  }
  $('panel').getAnimations().filter(a=>a.id==='sheet-snap').forEach(a=>a.cancel())
  $('panel').classList.remove('expanded','dragging','peek')
  $('panel').style.removeProperty('clip-path')
  $('panel').style.removeProperty('translate')
  map.closePopup()
  page = k
  const pageName=({maps:'Maps',kit:'Kit',people:'Members',library:'My places',updates:'Updates',messages:'Messages',high:'Climb',finder:'Spot Finder',places:'Spot',forum:'Forum',admin:'Admin',badges:'Badges',profile:'Profile'})[k]
  document.title=(pageName?pageName+' · ':'')+'DecayIndex'
  $('app').classList.toggle(
    'full',
    ['forum','kit', 'profile', 'people', 'admin', 'places','badges','messages','updates','library'].includes(k),
  )
  if (!document.querySelector('#app.full'))
    requestAnimationFrame(() => {
      if ($('app').classList.contains('full')) return
      map.invalidateSize({ pan: false, debounceMoveend: true })
      map.fire('showbase')
    })
  sequence++
  if (clear) layer.clearLayers()
  $('cross').hidden = k !== 'finder'
  $('panel').hidden = false
  $('collapse').textContent = 'Full map'
  $('panel').classList.toggle('tall', ['forum','kit', 'admin', 'profile'].includes(k))
  $('panel').innerHTML = '<div class="content">' + html + '</div>'
  if (!$('app').classList.contains('full')) {
    $('panel').insertAdjacentHTML(
      'afterbegin',
      '<button class="grip" type="button" id="grip" aria-label="Expand or shrink panel"></button>',
    )
    bindSheet(k)
  }
  $('panel').scrollTop = 0
  $('toTop').hidden = true
  if (!reduced() && !liteMode())
    $('panel')
      .querySelectorAll('article,.memberCard,.stats,.cover,.tabs')
      .forEach((el, i) => {
        if (i < 10)
          el.animate(
            [
              { opacity: 0, translate: '0 15px' },
              { opacity: 1, translate: '0 0' },
            ],
            {
              duration: 340,
              delay: Math.min(i * 26, 110),
              fill: 'backwards',
              easing: 'cubic-bezier(.2,.85,.25,1)',
            },
          )
      })
  const dockKey=({kit:'forum',places:'maps',updates:'openMenu',messages:'openMenu',library:'openMenu',badges:'openMenu',profile:'openMenu'})[k]||k
  document
    .querySelectorAll('#nav button')
    .forEach((x, i) => {
      if (x.id === dockKey) $('nav').style.setProperty('--selected', i)
      x.classList.toggle('active', x.id === dockKey)
      if (x.id === dockKey) x.setAttribute('aria-current', 'page')
      else x.removeAttribute('aria-current')
    })
}
// Ignore late dialog responses after navigation, dismissal or another popup.
let dialogIntent=0
function pendingDialog(){
  const modal=$('modal'), current=sequence, intent=++dialogIntent, wasOpen=modal.open
  return ()=>current===sequence && intent===dialogIntent && modal.open===wasOpen
}
function popup(title, body) {
  dialogIntent++
  const m = $('modal')
  m.innerHTML =
    '<div class="row"><h3>' +
    esc(title) +
    '</h3>' +
    btn('close', '×', 'plain') +
    '</div>' +
    body
  m.setAttribute('aria-label',title)
  $('close').setAttribute('aria-label','Close dialog')
  if (!m.open) m.showModal()
  else if (!reduced()) m.animate(
    [{ opacity: .55, transform: 'translateY(12px) scale(.98)' }, { opacity: 1, transform: 'none' }],
    { duration: 320, easing: 'cubic-bezier(.2,.85,.22,1)' }
  )
  on('close', () => {
    dialogIntent++
    if (reduced()) return m.close()
    const target = m.firstChild
    m.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'translateY(18px) scale(.975)' },
      ],
      { duration: 215, easing: 'cubic-bezier(.4,0,1,1)' },
    ).finished.then(() => {
      if (m.firstChild === target) m.close()
    })
  })
}
function pinIcon(color,visited=false) {
  const dot = document.createElement('span')
  dot.style.backgroundColor = color
  return L.divIcon({className: visited?'spotDot visitedDot':'spotDot', iconSize: [18, 18], html: dot})
}
// Pick the longitude in the world copy closest to the viewport. Stored
// coordinates always remain in the canonical -180..180 range.
function nearestLongitude(lon,centre) {
  return lon+360*Math.round((centre-lon)/360)
}
// Keep one dot per location. Large sets share Leaflet's canvas instead of hundreds of DOM nodes.
function plotDots(pins, rows, point, colour, open) {
  const bounds = reliefMap ? L.latLngBounds(
    reliefMap.getBounds().toArray().map(([lng,lat]) => [lat,lng])
  ).pad(.15) : map.getBounds().pad(.4)
  const visible = new Set()
  const centre=bounds.getCenter().lng
  for (const row of rows) {
    const x = point(row)
    const lon=nearestLongitude(x.lon,centre)
    if (!bounds.contains([x.lat,lon])) continue
    visible.add(x)
    const prior=pins.get(x)
    if(prior){
      if(prior.getLatLng().lng!==lon)prior.setLatLng([x.lat,lon])
      continue
    }
    const color = colour(row)
    const select = () => open(x)
    if (rows.length <= 250 || x.visited) {
      const pin=marker(x,select,color,lon)
      pins.set(x,pin)
      continue
    }
    const title = document.createElement('span')
    title.textContent = x.title || x.name
    pins.set(x,L.circleMarker([x.lat,lon], {
      radius:6, weight:1.5, color:'#142016', fillColor:color, fillOpacity:1,
      bubblingMouseEvents:false,
    }).addTo(layer).bindTooltip(title).on('click',select))
  }
  for (const [x,pin] of pins) if (!visible.has(x)) {
    layer.removeLayer(pin)
    pins.delete(x)
  }
}
function marker(x, fn, color = '#c3ef87',lon=x.lon) {
  const title = document.createElement('span')
  title.textContent = x.title || x.name
  return L.marker([x.lat, lon], {
    icon: pinIcon(color,x.visited),
    fillColor: color,
    title: title.textContent+(x.visited?' · Been here':''),
    alt: title.textContent,
    bubblingMouseEvents: false,
  })
    .addTo(layer)
    .bindTooltip(title)
    .on('click', fn)
}
function focus(x, exact = false) {
  if(!exact)map.fire('manualdestination')
  if (reliefMap) {
    reliefMap.easeTo({center:[+x.lon,+x.lat],zoom:16,duration:reduced()?0:550})
    return
  }
  const target = map.unproject(
    map.project([x.lat, nearestLongitude(+x.lon,map.getCenter().lng)], 16).add(exact || $('panel').hidden ? [0, 0] : compactLandscape() ? [-158,0] : innerWidth > 820 ? [-186, 0] : [0, 54]),
    16,
  )
  map.stop().flyTo(target, 16, { animate: !reduced(), duration: 0.78 })
}
function item(id, title, note) {
  return (
    '<button class="item" id="' +
    id +
    '">' +
    esc(title) +
    '<span>' +
    esc(note) +
    '</span></button>'
  )
}
function mapChoices(current, excludePublic = false) {
  return user.maps
    .filter((m) => !excludePublic || m.kind !== 'public')
    .map(
      (m) =>
        '<option value="' +
        m.id +
        '" ' +
        (m.id === current ? 'selected' : '') +
        '>' +
        esc(m.title) +
        ' · ' +
        m.kind +
        '</option>',
    )
    .join('')
}
async function maps(id = active, fit = true, initialHome) {
  const n = ++sequence
  const me = initialHome || await api('home', {includeMap:id})
  if (n !== sequence) return
  user = me
  unreadIndicator(user.unread||0)
  updateDot(user.newUpdates)
  const m = user.maps.find((m) => m.id === id) || user.maps[0]
  const d = me.snapshot?.id === m.id ? me.snapshot : await api('map', {map:m.id})
  delete me.snapshot
  if (n !== sequence) return
  const changedMap = active !== m.id
  active = m.id
  panel(
    'maps',
    '<div class="mapPicker"><select id="choose" aria-label="Select map">' +
      mapChoices(active) + '</select>' + actionButton('new','plus','New map','iconOnly',true) + '</div>' +
      '<div class="mapActions pinActions">' + actionButton('add','pin','Add spot','primary') +
      actionButton('import','upload','Import') +
      (m.kind === 'public' ? '' : actionButton('manage','settings',d.manage?'Manage map':'Leave map','iconOnly',true)) +
      '</div>' +
      (user.inbox.length ? btn('inbox', 'Map invitations · ' + user.inbox.length) : '') +
      (m.description ? '<p>' + esc(m.description) + '</p>' : '') +
      (m.kind==='public'?'':'<p class="mapHint">'+(m.kind==='private'?'Private · Only you':'Shared · @'+esc(m.owner))+'</p>') +
      (d.spots.length ? filtersMarkup() :
        blankState('pin','Add your first spot','Tap a place on the map or import a list of pins.',btn('discover','Open Spot Finder','fit'))),
  )
  $('choose').onchange = (e) => maps(e.target.value)
  on('discover', () => research(false))
  on('new', () => newMap())
  on('inbox', () => {
    popup(
      'Map invitations',
      user.inbox
        .map(
          (x, i) =>
            '<p>' +
            esc(x.title) +
            ' · @' +
            esc(x.owner) +
            '</p><div class="row">' +
            btn('yes' + i, 'Accept') +
            btn('no' + i, 'Decline') +
            '</div>',
        )
        .join(''),
    )
    user.inbox.forEach((x, i) => {
      for (const a of ['yes', 'no'])
        on(a + i, async () => {
          await api(a === 'yes' ? 'accept' : 'decline', { map: x.id })
          $('modal').close()
          maps(a === 'yes' ? x.id : active)
        })
    })
  })
  on('manage', async () => {
    if (!d.manage) {
      if (confirm('Leave this map?')) {
        await api('decline', { map: active })
        maps('public')
      }
      return
    }
    popup(
      'Manage map',
      form(
        'customMap',
        field('title', 'Map name', 64, m.title) +
          field(
            'description',
            'Description',
            240,
            m.description,
            'note',
            false,
          ) +
          '<label>Pin colour</label><input name="color" type="color" value="' +
          m.color +
          '">' +
          (m.kind === 'private'
            ? '<label><input type="checkbox" name="shared"> Enable editor invitations</label>'
            : ''),
        'Save map',
      ) +
        (m.kind === 'shared'
          ? form(
              'share',
              field('name', 'Member username', 24),
              'Invite editor',
            ) +
            d.members
              .map(
                (x, i) =>
                  (m.owner === user.who && x.accepted
                    ? btn(
                        'role' + i,
                        (x.manager
                          ? 'Remove map admin rights from @'
                          : 'Make map admin · @') + x.who,
                      )
                    : '') +
                  (x.manager && m.owner !== user.who
                    ? ''
                    : btn(
                        'remove' + i,
                        'Remove @' + x.who + (x.accepted ? '' : ' · pending'),
                      )),
              )
              .join('')
          : '<p>This map is private to you.</p>') +
        (m.kind==='private'&&m.owner===user.who&&d.spots.length?actionButton('exportMap','layers','Export private pins','wide'):'')+
        (m.owner === user.who
          ? btn('deleteMap', 'Delete map and pins', 'danger wide')
          : btn('leave', 'Leave map')),
    )
    const refreshMap = () => {
      $('modal').close()
      maps(active, false)
    }
    submit('customMap', async (p) => {
      await api('mapSettings', { ...p, map: m.id })
      refreshMap()
    })
    on('leave', async () => {
      await api('decline', { map: m.id })
      $('modal').close()
      maps('public')
    })
    d.members.forEach((x, i) =>
      on('role' + i, async () => {
        await api('manager', { map: m.id, name: x.who, enabled: !x.manager })
        refreshMap()
      }),
    )
    if ($('share'))
      submit('share', async (p) => {
        await api('share', { ...p, map: active })
        $('modal').close()
        notify('Invitation sent')
        maps(active, false)
      })
    d.members.forEach((x, i) =>
      on('remove' + i, async () => {
        await api('remove', { map: active, name: x.who })
        $('modal').close()
        maps(active, false)
      }),
    )
    on('exportMap',async()=>{
      const current=pendingDialog()
      await loadFeature('import')
      if(current())exportMap(m,d.spots)
    })
    on('deleteMap', async () => {
      if (confirm('Permanently delete this map and all its spots?')) {
        await api('deleteMap', { map: active })
        $('modal').close()
        maps('public')
      }
    })
  })
  on('import', async e=>{
    const button=e.currentTarget,current=pendingDialog()
    button.disabled=true
    try{await loadFeature('import');if(button.isConnected&&current())importMap()}
    finally{button.disabled=false}
  })
  on('add', () => {
    const c = reliefMap?.getCenter() || map.getCenter()
    editSpot({ lat: c.lat, lon: L.Util.wrapNum(c.lng, [-180,180], true) })
  })
  if (fit && d.spots.length && (!reliefMap || changedMap)) fitSpots(d.spots, false)
  searchablePins = d.spots
  if (d.spots.length) bindFilters(d.spots, m)
  if($('choose')&&m.kind==='public')$('choose').selectedOptions[0].textContent=m.title
}
const compactLandscape = () => matchMedia('(min-width:620px) and (max-width:820px) and (max-height:500px)').matches
// Cut the longitude circle at its largest empty gap. A map of neighbouring
// Pacific islands should frame the islands rather than the whole world.
function spotExtent(spots){
  const edges=L.latLngBounds(spots.map(x=>[x.lat,x.lon]))
  if(edges.getEast()-edges.getWest()<=180)return edges
  const sorted=spots.map(x=>x.lon).sort((a,b)=>a-b)
  let gap=360+sorted[0]-sorted.at(-1),start=sorted[0]
  for(let i=1;i<sorted.length;i++){
    const distance=sorted[i]-sorted[i-1]
    if(distance>gap){gap=distance;start=sorted[i]}
  }
  const span=360-gap
  if(start+span/2>180)start-=360
  return L.latLngBounds([[edges.getSouth(),start],[edges.getNorth(),start+span]])
}
function fitSpots(spots, animate = true) {
  if(!spots.length)return
  map.fire('manualdestination')
  const mobile = innerWidth <= 820
  const wide = compactLandscape()
  const available = Math.max(0, innerHeight - 275)
  map.fitBounds(spotExtent(spots), {
    animate: animate && !reduced(),
    maxZoom: 15,
    paddingTopLeft: [wide ? innerWidth*.43 : mobile ? 22 : 415, Math.min(164,innerHeight*.30)],
    paddingBottomRight: [30, wide ? 80 : mobile ? Math.min(available,Math.max(152,innerHeight*.24) + 96) : 100],
  })
}
function newMap() {
  popup(
    'Create map',
    form(
      'create',
      field('title', 'Map title', 64) +
        '<select name="kind"><option value="private">Private · only me</option><option value="shared">Shared · invited editors</option></select>',
      'Create map',
    ),
  )
  submit('create', async (p) => {
    const r = await api('newMap', p)
    $('modal').close()
    maps(r.id, false)
  })
}
function editSpot(x) {
  popup(
    x.id ? 'Edit spot' : 'Save a spot',
    form(
      'save',
      (!x.id
        ? '<label>Destination</label><select name="map">' +
          mapChoices(active) +
          '</select>'
        : '') +
        field('title', 'Name', 90, x.title || x.name || '') +
        placePicker(x.placeType) +
        field('note', 'Field notes', 1200, x.note || '', 'note', false) +
        '<div id="riskPick"><label>Difficulty / reported risk</label><select name="risk">' +
        riskNames
          .map(
            (t, i) =>
              '<option value="' +
              i +
              '" ' +
              (x.risk === i ? 'selected' : '') +
              '>' +
              t +
              '</option>',
          )
          .join('') +
        '</select></div><div id="spotPhotos"></div>' +
        '<div class="row"><div>' +
        field('lat', 'Latitude', 15, x.lat.toFixed(6)) +
        '</div><div>' +
        field('lon', 'Longitude', 15, x.lon.toFixed(6)) +
        '</div></div>',
      'Review pin →',
    ) + (x.id ? btn('deleteSpot', 'Delete spot', 'danger wide') : ''),
  )
  const photos = picker('spotPhotos', x.photos || [])
  submit('save', async (p) => {
    const target = p.map || active
    const images = photos()
    const m = user.maps.find((x) => x.id === target)
    if (
      !m ||
      !Number.isFinite(+p.lat) ||
      !Number.isFinite(+p.lon) ||
      !p.lat.trim() || !p.lon.trim() ||
      Math.abs(+p.lat) > 90 ||
      Math.abs(+p.lon) > 180
    )
      throw Error('Check the map, latitude (−90 to 90) and longitude (−180 to 180)')
    const editor = $('save'),
      del = $('deleteSpot')
    const review = document.createElement('section')
    review.id = 'reviewPin'
    review.innerHTML =
      '<small class="eyebrow">Preview · ' +
      esc(m.title) +
      '</small><h2>' +
      esc(p.title) +
      '</h2><small>'+esc(spotTypeLabel(p.placeType))+'</small><p>@' +
      esc(x.id ? x.author : user.who) +
      ' · ' +
      (+p.lat).toFixed(5) +
      ', ' +
      (+p.lon).toFixed(5) +
      '</p><div id="miniPin" aria-label="Pin location preview"></div><div class="gallery g' +
      images.length +
      '">' +
      images
        .map(
          (v) =>
            '<img alt="Photograph attached to this pin" src="' +
            (v.length === 48 ? mediaBase + v : 'data:image/jpeg;base64,' + v) +
            '">',
        )
        .join('') +
      '</div><p class="notes">' +
      esc(p.note) +
      '</p>' +
      (target === 'public'
        ? riskMeter({ map: target, risk: +p.risk }) +
          '<p>All members will see this location, notes and photos.</p>'
        : '<p>' +
          (m.kind === 'shared'
            ? 'Visible to this map’s members.'
            : 'Only you can view this pin.') +
          '</p>') +
      btn(
        'publishPin',
        target === 'public' ? 'Publish to community' : 'Save to map',
        'primary',
      ) +
      btn('revisePin', '← Continue editing')
    editor.hidden = true
    if (del) del.hidden = true
    $('modal').append(review)
    $('modal').scrollTop = 0
    const pinMap = L.map('miniPin', {
      dragging: false,
      zoomControl: false,
      touchZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      scrollWheelZoom: false,
      trackResize: false,
    }).setView([+p.lat, +p.lon], 16)
    pinMap.attributionControl.setPrefix(false)
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { attribution: 'Esri · Maxar · Earthstar Geographics' },
    ).addTo(pinMap)
    L.marker([+p.lat, +p.lon], {
      icon: pinIcon(pinColour({ risk: +p.risk }, m)),
      interactive: false,
      keyboard: false,
    }).addTo(pinMap)
    const clean = () => {
      pinMap.remove()
      $('modal').removeEventListener('close', clean)
    }
    $('modal').addEventListener('close', clean)
    on('revisePin', () => {
      editor.hidden = false
      if (del) del.hidden = false
      clean()
      review.remove()
    })
    on('publishPin', async (e) => {
      const submitter = e.currentTarget
      submitter.disabled = true
      $('revisePin').disabled = true
      try {
        const saved = await api('spot', {
          ...p,
          id: x.id,
          risk: +p.risk,
          photos: photos(),
          map: target,
          lat: Number(p.lat),
          lon: Number(p.lon),
        })
        $('modal').close()
        user.coins=saved.coins
        titlebar()
        active = target
        await placePage(saved.id)
      } catch (e) {
        notify(e.message)
        submitter.disabled = false
        if ($('revisePin')) $('revisePin').disabled = false
      }
    })
  })
  on('deleteSpot', async () => {
    if (confirm('Delete this pin?')) {
      await api('deleteSpot', { map: active, id: x.id })
      $('modal').close()
      maps(active, false)
    }
  })
}

function panelScroll() {
  return innerWidth <= 820 && !$('app').classList.contains('full')
    ? $('panel').querySelector('.content') || $('panel') : $('panel')
}
function revealResults(results) {
  if (!results.isConnected || $('panel').hidden) return
  const scroller = panelScroll()
  if (scroller !== $('panel') && !compactLandscape()) {
    if ($('panel').classList.contains('peek')) return
    $('grip')?.dispatchEvent(new Event('expand'))
  }
  requestAnimationFrame(() => {
    if (!results.isConnected) return
    scroller.scrollTo({
      top: scroller.scrollTop + results.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 10,
      behavior: reduced() ? 'auto' : 'smooth',
    })
  })
}
function research(high) {
  if(high){
    if(typeof openAtlas==='function')return openAtlas(view)
    panel('high','<h2>Climb</h2><p role="status">Opening the structure map…</p><div class="loadingRows"></div>')
    const current=sequence
    return loadFeature('atlas').then(()=>{
      if(sequence===current)openAtlas(view)
    }).catch(e=>{
      if(sequence!==current)return
      panel('high',blankState('cloud','Climb unavailable',e.message,btn('retryClimb','Try again','primary fit')))
      on('retryClimb',()=>research(true))
    })
  }
  openFinder(view)
  function view(x) {
    focus(x)
    popup(
      x.name,
      (high ? structureCard(x) : '<p>' + esc(x.info || x.reasons?.join(' · ')) + '</p><small>Research lead · current use unverified</small>') +
        (x.evidence || [])
          .map(
            (e) =>
              '<div class="card evidenceCard">' +
              esc(e.text) +
              ' ' +
              ext(e.url, e.title || 'Source') +
              '</div>',
          )
          .join('') +
        (x.url ? ext(x.url, 'Source record') : '') +
        (x.alternate ? ' · ' + ext(x.alternate, 'Wikidata') : '') +
        '<p>' +
        ext(
          'https://www.google.co.uk/search?q=' +
            encodeURIComponent(
              (x.name || '') +
                ' ' +
                (x.locality || '') +
                (high ? ' industrial history' : ' UK history redevelopment reopened'),
            ),
          'Research on Google',
        ) +
        '<br>' +
        ext(
          'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' +
            x.lat +
            ',' +
            x.lon,
          'Street View',
        ) +
        '</p>' +
        btn('saveLead', 'Save to map', 'primary'),
    )
    on('saveLead', () =>
      editSpot({
        ...x,
        id: null,
        note: [x.info || x.reasons?.join(' · '), x.url || x.evidence?.[0]?.url]
          .filter(Boolean)
          .join(' ')
          .slice(0, 1200),
      }),
    )
  }

}
const byline = (u) =>
  '<button class="byline" data-profile="' +
  esc(u.id) +
  '">' +
  avatar(u) +
  '<span><b>' +
  handleName(u,false) +
  '</b><small>@' +
  esc(u.id) +
  '</small></span></button>'
const metric = (n, label) =>
  '<div class="metric"><strong>' +
  n +
  '</strong><span>' +
  esc(label) +
  '</span></div>'
async function profile(id = user.who) {
  const n = ++sequence,
    d = await api('profile', { name: id })
  if (sequence !== n) return
  const u = d.person,
    own = u.id === user.who
  if (own) {
    user.me = u
    user.mediaState = d.mediaState
    titlebar()
  }
  user.ranks = d.ranks
  user.posters = d.posters
  const style = appearance(u)
  const official=u.id==='decayindex'&&!u.cover
  const cover=u.cover?mediaBase+u.cover:official?'/official.jpeg':''
  const roleTools=own?'<div class="roleTools">'+actionButton('guide','trophy','Badge guide','plain')+mediaButton('applyMedia')+'</div>':''
  const introduction=style.tagline?'<p class="tagline">'+esc(style.tagline)+'</p>':''
  const topics=style.interests.split(',').map(t=>t.trim()).filter(Boolean).slice(0,8)
  panel('profile',
    '<section class="profilePage theme-'+style.theme+' shape-'+style.shape+'" style="--tint:'+u.accent+'">'+
    '<div class="cover'+(official?' officialCover':'')+'"'+(cover?' style="background-image:url('+cover+');background-position:'+coverFocus(style.position)+'"':'')+'>'+
    (u.region?'<div class="coverLabel">'+icon('pin')+esc(u.region)+'</div>':'')+
    '</div><div class="identity">'+avatar(u,108)+'<div class="row tools">'+
    (own||user.owner?actionButton('editProfile','edit',own?'Edit profile':'Edit member','',!own):'')+
    (own?actionButton('settings','settings','Account settings','',true):
     btn('follow',d.following?'Following':'Follow',d.following?'':'primary fit')+actionButton('sendDM','invite','Message','',true))+
    actionButton('shareProfile','share','Share profile','',true)+'</div></div>'+
    '<div class="bio"><h2>'+handleName(u)+'</h2>'+
    '<div class="handle">@'+esc(u.id)+' <span>·</span> Joined '+date(u.created)+'</div>'+
    introduction+(u.bio?'<p class="memberBio">'+esc(u.bio)+'</p>':'')+socials(u)+
    '<div class="interests">'+topics.map(t=>'<span>'+esc(t)+'</span>').join('')+'</div>'+
    badges(u)+roleTools+'</div>'+
    '<div class="stats">'+metric(d.counts.spots,'Public spots')+metric(d.counts.posts,'Posts & replies')+
    metric(d.followers,'Followers')+'</div>'+
    '<div id="subnav" class="tabs segments">'+btn('portfolio','Photos','')+btn('activity','Posts','')+btn('places','Spots','')+'</div>'+
    '<div id="stream"></div>'+btn('streamMore','Show more')+
    (!own?btn('reportProfile','Report profile','plain'):'')+'</section>',true,'/profile/'+u.id)
  const stream=$('stream'),more=$('streamMore')
  const album=d.photos||[]
  const entries={portfolio:album.slice(0,36),activity:d.posts,places:d.spots}
  const offsets={portfolio:entries.portfolio.length,activity:d.posts.length,places:d.spots.length}
  const extra={portfolio:album.length>36,activity:d.counts.posts>d.posts.length,places:d.counts.spots>d.spots.length}
  const sections={portfolio:'photos',activity:'posts',places:'spots'}
  const labels={portfolio:['camera','No public photos','Photos from public spots and discussions appear here.'],
    activity:['forum','No posts yet','Public posts, kit and replies appear here.'],
    places:['maps','No public spots','Pins on private and shared maps stay off this profile.']}
  let token=0,current
  function view(tab,append=false){
    current=tab
    token++
    for(const b of document.querySelectorAll('#subnav button')){
      b.classList.toggle('active',b.id===tab)
      b.setAttribute('aria-pressed',String(b.id===tab))
    }
    more.hidden=!extra[tab]
    more.disabled=false
    const rows=entries[tab]
    if(!rows.length){
      stream.innerHTML=blankState(...labels[tab],own?btn('profileStart',tab==='activity'?'Browse forum':'Open map','fit'):'')
      on('profileStart',()=>tab==='activity'?forum():maps())
      return
    }
    if(tab==='portfolio'){
      const gallery=append&&stream.querySelector('.gallery')
      const photos=gallery?rows.slice(gallery.childElementCount):rows
      const grid=photoGrid(photos.map(x=>x.id),'@'+u.id,photos)
      if(gallery&&grid){
        const template=document.createElement('template')
        template.innerHTML=grid
        gallery.append(...Array.from(template.content.firstChild.children))
      }else if(!gallery)stream.innerHTML=grid
      return
    }
    const posts=tab==='activity'
    stream.innerHTML=rows.map((x,i)=>{
      const label=posts?(x.parent?'Reply':x.kit?'Kit · '+x.kit:'Discussion'):spotTypeLabel(x.placeType)
      const img=x.photos?.[0]
      return '<button id="entry'+i+'" type="button" class="streamRow">'+
        '<span class="rowArt">'+(img?'<img loading="lazy" alt="" src="'+mediaBase+img+'">':icon(posts?(x.kit?'kit':'forum'):'pin'))+'</span>'+
        '<span><small>'+esc(label)+' · '+timeStamp(posts?x.created:x.updated)+'</small>'+
        (x.title?'<b>'+esc(x.title)+'</b>':'')+(posts?'<span>'+esc(x.body.slice(0,150))+'</span>':'')+
        '</span>'+icon('arrow')+'</button>'
    }).join('')
    rows.forEach((x,i)=>on('entry'+i,async()=>{
      if(!posts)return placePage(x.id)
      await thread(x.parent||x.id)
      if(x.parent)highlightContribution(x.id)
    }))
  }
  for(const id of Object.keys(entries))on(id,()=>view(id))
  on('streamMore',async()=>{
    const tab=current,section=sections[tab],request=++token
    more.disabled=true
    try{
      const result=await api('profile',{name:u.id,section,offset:offsets[tab]})
      if(request!==token||!stream.isConnected)return
      const incoming=result[section]
      const seen=new Set(entries[tab].map(x=>x.id))
      const rows=tab==='portfolio'?incoming.slice(0,36):incoming
      offsets[tab]+=rows.length
      entries[tab].push(...rows.filter(x=>!seen.has(x.id)))
      extra[tab]=tab==='portfolio'?incoming.length>36:rows.length===30&&offsets[tab]<d.counts[section]
      view(tab,true)
    }finally{if(request===token)more.disabled=false}
  })
  view(Object.hasOwn(entries,style.tab)?style.tab:'portfolio')
  on('shareProfile',()=>sharePage('@'+u.id))
  on('guide',badgeGuide)
  on('applyMedia', () => mediaForm(true))
  on('settings', account)
  on('reportProfile',()=>reportForm('Profile @'+id))
  on('sendDM',()=>messages(u.id))
  on('follow', async (e) => {
    const button=e.currentTarget, current=sequence
    button.disabled=true
    try {
      await api('follow', {name:u.id,on:!d.following})
      if(current===sequence && button.isConnected)await profile(u.id)
    } catch(error) {
      notify(error.message)
    } finally {
      button.disabled=false
    }
  })
  on('editProfile', () => editProfile(u, () => profile(u.id)))
}
// Public receiving details only. Never put wallet secrets here.
const donationWallets = [
  { coin:'BTC', network:'Bitcoin', address:'bc1qtfm7ghvp3hewnts8h9542scd7svrrpzl4ntjxw' },
  { coin:'ETH', network:'Ethereum', address:'0x0852fed810fF7DC868caF0e43EdaAb132e071Dc8' },
  { coin:'USDT', network:'Ethereum (ERC-20)', address:'0x0852fed810fF7DC868caF0e43EdaAb132e071Dc8' },
  { coin:'SOL', network:'Solana', address:'uDb6b4kLX8ypKX6VFVb2AQfKQFE9LRNCanHdoVtyS88' },
  { coin:'LTC', network:'Litecoin', address:'LXVmNiyRCCskveT9BnBSWseKtAzCR3njFb' },
  { coin:'XRP', network:'XRP Ledger', address:'rUCT25ajas4fD7nP7ZHQcH4siro3HuE5Cv' },
]
const donationCheckout = ''
on('loginDonate',()=>{
  popup('Support DecayIndex',donationDetails(true))
  donationWallets.forEach(({address},i)=>on('walletCopy'+i,()=>copyText(address)))
})
function donationDetails(guest=false) {
  const checkout = /^https:\/\/link\.depay\.com\/[a-zA-Z0-9]+$/.test(donationCheckout)
    ? ext(donationCheckout, 'Donate with DePay ↗') : ''
  const wallets = donationWallets.map(({coin, network, address, memo}, i) =>
    '<details><summary>' + esc(coin) + ' · ' + esc(network) + '</summary>' +
    '<img loading="lazy" width="185" height="185" style="display:block;margin:14px auto" src="/donate/' + address + '.png" alt="' + esc(coin) + ' receiving address QR code">' +
    '<p>Send ' + esc(coin) + ' on ' + esc(network) + ' only.' + (coin === 'XRP' && !memo ? ' No destination tag needed.' : '') + '</p>' +
    '<code style="overflow-wrap:anywhere;user-select:all">' + esc(address) + '</code>' +
    (memo ? '<p>Required memo or tag · <strong>' + esc(memo) + '</strong></p>' : '') +
    btn('walletCopy' + i, 'Copy address') + '</details>'
  ).join('')
  return (guest?'':'<details class="wide"><summary>Support DecayIndex</summary>') +
    '<p>Optional donations help cover hosting and keep the maps free for everyone. You get the same features either way.</p>' +
    '<p>Already donated? Once the owner verifies your donation, you can receive the Donator heart badge on your profile.</p>' +
    (guest?'':btn('verifyGift','Request Donator badge')) +
    (checkout || wallets ? '<strong>Crypto preferred</strong><p>Check the network and address before sending. Transfers can’t be reversed.</p>' +
      checkout + wallets + '<hr>' : '') +
    '<p>'+ext('https://github.com/sponsors/vibecodrr', 'Sponsor on GitHub ↗')+'</p>'+
    ext('https://buymeacoffee.com/decayindex', 'Donate on Buy Me a Coffee ↗') + (guest?'':'</details>')
}
function account() {
  popup(
    'My account',
    '<div class="accountHome"><div class="whoami">'+avatar(user.me,50)+'<span><b>'+handleName(user.me)+'</b><small>@'+esc(user.who)+'</small></span>'+
      actionButton('devices','people','Switch or add account','',true)+'</div>'+
      '<div class="accountRows">'+
      actionButton('security','key','Security & recovery key')+
      actionButton('recoveryEmail','invite',user.recovery?'Manage recovery email':'Link recovery email')+
      actionButton('change','lock','Change password')+
      actionButton('rights','admin','Privacy, reports & account deletion')+'</div>'+
      preferencesMarkup()+
      '<div class="accountRows">'+actionButton('openShop','coins','Coins & style previews')+
      actionButton('tourAgain','compass','Replay introduction')+
      mediaButton('accountMedia')+actionButton('whatsNew','layers','What’s new in 1.1')+'</div>'+
      btn('logout','Sign out','wide danger')+'</div>'+
      donationDetails() +
      '<footer><a href="mailto:support@decayindex.co.uk">support@decayindex.co.uk</a>' +
      ext('https://dcd.gg/decayindex', 'Discord') +
      ext('https://github.com/vibecodrr/DecayIndex', 'GitHub') +
      '<a class="download androidDownload" href="/android.apk" download="DecayIndex-Android.apk" aria-label="Download for Android (APK)"><span>Download for </span>Android<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v10m-4-4 4 4 4-4M3 13v3h14v-3"/></svg></a></footer>',
  )
  adaptDownload()
  on('verifyGift', () => supportForm('Donation verification'))
  donationWallets.forEach(({address}, i) => on('walletCopy' + i, () => copyText(address)))
  on('accountMedia', () => mediaForm(false))
  on('whatsNew',showRelease)
  bindPreferences()
  on('tourAgain', () => tour(false))
  on('security',securitySettings)
  on('rights',supportCentre)
  on('devices', () => location.assign(loginBase+'/login'))
  on('recoveryEmail', editEmail)
  on('openShop', () => openWallet())
  on('change', () => {
    popup(
      'Change password',
      form(
        'pwForm',
        field('old', 'Current password', 128, '', 'password') +
          field(
            'next',
            'New password · 12+ characters',
            128,
            '',
            'password',
          ).replace('current-password', 'new-password'),
        'Change and sign out other devices',
      ),
    )
    submit('pwForm', async (p) => {
      if (p.next.length < 12) throw Error('Choose at least 12 characters.')
      await api('password', {
        current: await proof(user.who, p.old),
        proof: await proof(user.who, p.next),
      })
      $('modal').close()
      notify('Password updated.')
    })
  })
  on('logout', async () => {
    await api('logout')
    sessionStorage.clear()
    location.replace(loginBase+'/login')
  })
}
function editProfile(u, back) {
  popup(
    'Edit @' + u.id,
    form(
      'update',
      '<div id="stylePreview"></div><input type="hidden" name="position"><div id="cropControls" hidden><div class="row"><b>Drag the banner to reposition</b><button type="button" id="centreCover" class="plain">Reset</button></div><label><span id="cropAxis">Vertical position</span><input id="cropRange" type="range" min="0" max="100"></label></div><div class="row choices"><div id="uploadAvatar"></div><div id="uploadCover"></div></div>' +
        field('display', 'Display name', 36, u.display || u.id) +
        styleFields(u) +
        field('region', 'Region · optional', 60, u.region, 'text', false) +
        field('bio', 'Bio', 480, u.bio, 'note', false) +
        '<details><summary>Social profiles</summary>' +
        socialFields(u) +
        '</details><label>Profile colour</label><input name="accent" type="color" value="' +
        u.accent +
        '">',
      'Save changes',
    ),
  )
  const face = picker(
      'uploadAvatar',
      u.avatar ? [u.avatar] : [],
      1,
      'Avatar',
      512,
    ),
    cover = picker('uploadCover', u.cover ? [u.cover] : [], 1, 'Cover', 1600)
  const preview = $('stylePreview'),
    editor = $('update')
  const position = editor.elements.position, slider = $('cropRange')
  position.value = coverFocus(appearance(u).position)
  let axis = 1, lastCover
  function reposition(x,y) {
    const values = [x,y].map(v=>Math.round(Math.max(0,Math.min(100,v))))
    position.value = values.join('% ')+'%'
    slider.value = values[axis]
    preview.querySelector('.cover').style.backgroundPosition = position.value
  }
  const coords = () => position.value.split(' ').map(parseFloat)
  slider.oninput = e => {
    e.stopPropagation()
    const values=coords()
    values[axis]=+slider.value
    reposition(...values)
  }
  on('centreCover',()=>reposition(50,50))
  function renderStyle() {
    const p = Object.fromEntries(new FormData(editor))
    const img = (id) =>
      $(id)?.querySelector('.thumbs img')?.getAttribute('src') || ''
    const pic = img('uploadAvatar'),
      coverSrc = img('uploadCover')
    preview.className = 'profilePage shape-' + p.shape + ' theme-' + p.theme
    preview.style.setProperty('--tint', p.accent)
    preview.innerHTML =
      '<div class="cover"></div><div class="identity"><span class="avatar" style="--diam:54px">' +
      (pic
        ? '<img alt="" src="' + esc(pic) + '">'
        : esc((p.display || u.id)[0].toUpperCase())) +
      '</span><strong>' +
      esc(p.display || u.id) +
      '</strong></div><p class="tagline">' +
      esc(p.tagline || '@' + u.id) +
      '</p>'
    const card = preview.querySelector('.cover')
    $('cropControls').hidden = !coverSrc
    if (!coverSrc) return
    if (coverSrc !== lastCover && coverSrc.startsWith('data:')) position.value='50% 50%'
    lastCover=coverSrc
    card.style.backgroundImage = 'url("' + coverSrc + '")'
    const photo = $('uploadCover').querySelector('.thumbs img')
    const actual = document.querySelector('#panel .profilePage .cover')
    if (actual?.clientWidth) {
      card.style.height='auto'
      card.style.aspectRatio=actual.clientWidth+' / '+actual.clientHeight
    }
    function geometry(){
      const scale = Math.max(card.clientWidth/photo.naturalWidth,card.clientHeight/photo.naturalHeight)
      return [photo.naturalWidth*scale-card.clientWidth,photo.naturalHeight*scale-card.clientHeight]
    }
    function refresh(){
      if(!card.isConnected || !photo.naturalWidth)return
      const [w,h]=geometry()
      axis=w>h?0:1
      $('cropAxis').textContent=axis?'Vertical position':'Horizontal position'
      reposition(...coords())
    }
    photo.onload=refresh
    refresh()
    card.style.backgroundPosition=position.value
    let drag
    card.onpointerdown=e=>{
      if(!photo.naturalWidth || !e.isPrimary)return
      card.setPointerCapture(e.pointerId)
      drag={x:e.clientX,y:e.clientY,start:coords(),extra:geometry()}
    }
    card.onpointermove=e=>{
      if(!drag || !e.isPrimary)return
      const {x,y,start,extra}=drag
      reposition(start[0]-(extra[0]>1?(e.clientX-x)*100/extra[0]:0),
        start[1]-(extra[1]>1?(e.clientY-y)*100/extra[1]:0))
    }
    card.onlostpointercapture=()=>{drag=null}
  }
  editor.addEventListener('input', renderStyle)
  for (const id of ['uploadAvatar', 'uploadCover'])
    new MutationObserver(renderStyle).observe($(id), { childList: true })
  renderStyle()
  submit('update', async (p) => {
    const a = face()[0] || '',
      b = cover()[0] || ''
    await api('updateProfile', {
      ...p,
      name: u.id,
      style: Object.fromEntries(
        Object.keys(appearance({})).map((k) => [k, p[k]]),
      ),
      links: Object.fromEntries(networks.map((k) => [k, p[k]])),
      avatar: a === u.avatar ? undefined : a,
      cover: b === u.cover ? undefined : b,
    })
    $('modal').close()
    notify('Profile saved')
    await back()
  })
}
function empty(t, p) {
  return (
    '<div class="empty">' +
    icon('camera') +
    '<h3>' +
    esc(t) +
    '</h3><p>' +
    esc(p) +
    '</p></div>'
  )
}
async function people() {
  const n = ++sequence,
    d = await api('directory')
  if (n !== sequence) return
  user.ranks = d.ranks
  user.posters = d.posters
  panel(
    'people',
    pageHeading('Community','Members',actionButton('myPage','user','My profile','fit'))+
      '<div class="directoryTools"><div class="searchField">'+icon('finder')+'<input id="memberSearch" type="search" aria-label="Search members" placeholder="Name, @user or region"></div>'+
      '<select id="memberOrder" aria-label="Sort members"><option value="new">Newest</option><option value="name">Name A–Z</option><option value="spots">Most pins</option></select>'+
      '<div class="tabs segments">'+btn('everyone','All · '+d.users.length,'active')+btn('following','Following · '+d.following.length,'')+'</div></div>'+
      '<div id="directoryEmpty"></div><div class="memberGrid" id="directory"></div>'+btn('moreMembers','Show more members'),
  )
  on('myPage',()=>profile())
  const order=$('memberOrder')
  const following = new Set(d.following)
  const index = d.users.map(u => [u.id,u.display,u.region].join(' ').toLowerCase())
  let onlyFollowing = false, matches, shown, frame
  function more() {
    const batch = matches.slice(shown, shown+24)
    $('directory').insertAdjacentHTML('beforeend', batch.map(u => {
      const cover = u.cover ? mediaBase+u.cover : u.id==='decayindex' ? '/official.jpeg' : ''
      return '<button data-profile="'+u.id+'" class="memberCard" style="--tint:'+u.accent+'">' +
        '<div class="miniCover'+(u.id==='decayindex'&&!u.cover?' officialCover':'')+'">' + (cover ? '<img alt="" loading="lazy" decoding="async" src="'+cover+
          '" style="object-position:'+coverFocus(appearance(u).position)+'">' : '') + '</div>' +
        avatar(u,62)+'<strong>'+handleName(u,false)+'</strong><p>@'+esc(u.id)+'</p>'+
        '<div class="memberDetails"><span>'+icon('pin')+(u.publicPins||0)+' '+(u.publicPins===1?'spot':'spots')+'</span>'+
        (following.has(u.id)?'<span>'+icon('check')+' Following</span>':'')+'</div></button>'
    }).join(''))
    shown += batch.length
    $('moreMembers').hidden = shown >= matches.length
    $('moreMembers').textContent = 'Show more members · '+(matches.length-shown)+' left'
  }
  function draw() {
    const term = $('memberSearch').value.trim().replace(/^@/,'').toLowerCase()
    matches = d.users.filter((u,i) => (!onlyFollowing || following.has(u.id)) && index[i].includes(term))
    shown = 0
    if(order.value==='name')matches.sort((a,b)=>(a.display||a.id).localeCompare(b.display||b.id))
    if(order.value==='spots')matches.sort((a,b)=>b.publicPins-a.publicPins)
    $('directory').replaceChildren()
    $('directoryEmpty').innerHTML = matches.length ? '' : blankState('people',onlyFollowing&&!term?'Not following anyone yet':'No matching members','Search by a shorter name or browse all members.',btn('everyoneAgain','All members','fit'))
    on('everyoneAgain',()=>{$('memberSearch').value='';$('everyone').click()})
    more()
  }
  order.onchange=draw
  on('moreMembers', more)
  $('memberSearch').oninput = e => {
    const input = e.target
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => { if(input.isConnected) draw() })
  }
  draw()
  for (const k of ['everyone', 'following'])
    on(k, () => {
      onlyFollowing = k === 'following'
      $('following').classList.toggle('active', onlyFollowing)
      $('everyone').classList.toggle('active', !onlyFollowing)
      draw()
    })
}
const author = (users, id) =>
  users.find((u) => u.id === id) || { id, display: id }
function bulkRoles(d,role) {
  const selected = new Set()
  popup('Manage role members',
    badge(role) + '<p>Cosmetic role only</p>' +
    '<select id="bulkMode" aria-label="Action"><option value="give">Give role</option><option value="remove">Remove role</option></select>' +
    '<input type="search" id="bulkSearch" aria-label="Search members" placeholder="Search members or regions">' +
    '<div class="row">'+btn('bulkAll','Select matches','fit')+btn('bulkClear','Clear','plain')+'</div>' +
    '<div id="bulkList"></div><small id="bulkCount" aria-live="polite"></small>' +
    btn('bulkApply','Review changes','primary wide'))
  const list = $('bulkList'), mode = $('bulkMode'), search = $('bulkSearch')
  let matches = []
  function count() {
    $('bulkCount').textContent = selected.size+' selected · '+matches.length+' matches'
    $('bulkApply').disabled = !selected.size
    $('bulkAll').disabled = !matches.length
  }
  function draw() {
    const term = search.value.trim().toLowerCase()
    matches = d.users.filter(u => {
      const has = JSON.parse(u.badges).includes(role.id)
      return (mode.value==='give' ? !has && !u.blocked : has) &&
        [u.id,'@'+u.id,u.display,u.region].join(' ').toLowerCase().includes(term)
    })
    list.innerHTML = matches.map(u => '<label><input type="checkbox" value="'+esc(u.id)+'" '+
      (selected.has(u.id)?'checked':'')+'> @'+esc(u.id)+(u.blocked?' · Suspended':'')+'</label>').join('') ||
      '<p>No eligible members match.</p>'
    count()
  }
  list.onchange = e => {
    if (e.target.checked) selected.add(e.target.value)
    else selected.delete(e.target.value)
    count()
  }
  mode.onchange = () => {selected.clear();draw()}
  search.oninput = draw
  on('bulkAll',()=>{matches.forEach(u=>selected.add(u.id));draw()})
  on('bulkClear',()=>{selected.clear();draw()})
  on('bulkApply',async()=>{
    const names = [...selected], give = mode.value==='give'
    const summary = (give?'Give ':'Remove ')+role.title+(give?' to ':' from ')+names.length+
      ' member'+(names.length===1?'':'s')+'?\n'+names.slice(0,8).map(n=>'@'+n).join(', ')+
      (names.length>8?' and '+(names.length-8)+' more':'')
    if(!names.length || !confirm(summary))return
    const button = $('bulkApply')
    button.disabled = true
    try {
      const result = await api('bulkRank',{names,mode:mode.value,id:role.id})
      $('modal').close()
      await admin('ranks')
      notify(result.changed+' memberships changed')
    } finally { button.disabled = false }
  })
  draw()
}
function signupArea(u){
  let country=u.signupCountry
  if(country)try{country=new Intl.DisplayNames(['en'],{type:'region'}).of(country)}catch{}
  return [u.signupCity,country].filter(Boolean).join(', ')||'Unavailable'
}
function adminInsights(box,d){
  const today=new Date()
  today.setHours(0,0,0,0)
  const days=Array.from({length:7},(_,i)=>{
    const day=new Date(today),end=new Date(today)
    day.setDate(today.getDate()+i-6)
    end.setDate(today.getDate()+i-5)
    return [day.toLocaleDateString('en-GB',{weekday:'short',day:'numeric'}),d.users.filter(u=>u.created>=day&&u.created<end).length]
  })
  const counts=new Map()
  for(const u of d.users)if(u.signupCountry){
    const country=signupArea({signupCountry:u.signupCountry})
    counts.set(country,(counts.get(country)||0)+1)
  }
  function bars(title,rows){
    const peak=Math.max(1,...rows.map(r=>r[1]))
    return '<article class="adminGraph"><h3>'+title+'</h3>'+rows.map(([label,n])=>
      '<div><span>'+esc(label)+'</span><progress max="'+peak+'" value="'+n+'"></progress><b>'+n+'</b></div>').join('')+'</article>'
  }
  const total=key=>d.users.reduce((n,u)=>n+(u[key]||0),0)
  const count=d.users.length
  const blocked=d.users.filter(u=>u.blocked).length
  const prior=d.users.filter(u=>u.created>=today.getTime()-13*86400000&&u.created<today.getTime()-6*86400000).length
  const current=days.reduce((n,[,amount])=>n+amount,0)
  box.innerHTML='<div class="stats">'+metric(d.users.filter(u=>u.seen>Date.now()-86400000&&!u.blocked).length,'Active · 24h')+
    metric(days[6][1],'Joined today')+metric(d.users.filter(u=>u.created>=today.getTime()&&u.sponsor).length,'Referred today')+'</div>'+
    '<div class="stats">'+metric(count-blocked,'Enabled')+metric(blocked,'Suspended')+metric(total('sessions'),'Live sessions')+'</div>'+
    '<div class="stats">'+metric(total('maps'),'Maps')+metric(total('spots'),'Spots')+metric(total('posts'),'Posts & replies')+'</div>'+
    bars('New accounts · 7 days',days)+'<p>'+current+' joins including today · '+prior+' in the previous seven days.</p>'+
    (counts.size?bars('Signup countries · Top 10',[...counts].sort((a,b)=>b[1]-a[1]).slice(0,10)):'')+
    '<small>Estimated from signup networks. '+d.users.filter(u=>!u.signupCountry).length+' accounts have no country recorded.</small>'
}
function moderationPanel(box,d){
  const paused=u=>u.pauseUntil>Date.now()
  const recent=d.users.filter(u=>u.recentPins||paused(u)).sort((a,b)=>b.recentPins-a.recentPins)
  box.innerHTML='<article><h3>Test the filter</h3><p>Check wording without posting or saving it. Ordinary swearing is allowed. Rules check for hate, threats and sexual abuse.</p>'+
    form('policyTest','<select name="mode" aria-label="Check as"><option value="username">Username</option><option value="display">Display name</option><option value="text">Message or post</option></select>'+
      '<textarea required name="value" maxlength="5000" placeholder="Enter a sample" aria-label="Sample text"></textarea>','Check sample')+
    '<output id="policyResult" aria-live="polite"></output></article>'+
    '<article><h3>Public map activity</h3><p>Per account · '+d.spotLimits.map(l=>l.max+' new spots in '+l.minutes+' min').join(' · ')+
    '. Imports count too. Edits and private maps are excluded.</p><small>Pause new public spots for 24 hours from Members → Manage.</small></article>'+
    (recent.map(u=>'<article>'+byline(u)+'<p>'+u.burst+' in '+d.spotLimits[0].minutes+' min · '+u.recentPins+' in 1 hour'+(paused(u)?' · Paused':u.burst>=d.spotLimits[0].max||u.recentPins>=d.spotLimits[1].max?' · At limit':'')+'</p></article>').join('')||'<small>No recent additions or active pauses.</small>')+
    '<h3>Recently updated public spots</h3>'+d.recentPublic.map((x,i)=>item('reviewPublic'+i,x.title,'@'+x.author+' · '+date(x.updated))).join('')
  d.recentPublic.forEach((x,i)=>on('reviewPublic'+i,()=>placePage(x.id)))
  const result=$('policyResult'),formEl=$('policyTest')
  formEl.oninput=()=>{result.textContent='';delete result.dataset.blocked}
  submit('policyTest',async p=>{
    const r=await api('testModeration',p)
    if(formEl.elements.value.value!==p.value||formEl.elements.mode.value!==p.mode)return
    result.dataset.blocked=String(r.blocked)
    result.textContent=r.blocked?'Blocked · '+r.reason:'Allowed · No rule matched'
  })
}
const accountFilters={query:'',scope:'',sort:'created'}
async function admin(section='members',snapshot,stamp=0){
  const n=++sequence
  const reuse=snapshot&&Date.now()-stamp<15000
  const d=reuse?snapshot:await api('admin')
  if(n!==sequence)return
  const updated=reuse?stamp:Date.now()
  user.ranks=d.ranks
  user.posters=d.posters
  const tabs=[
    ...(allowed('members')?[['members','Members','people']]:[]),
    ...(d.pendingReports!=null?[['reports','Reports','flag',d.pendingReports]]:[]),
    ...(user.owner?[
      ['requests','Requests','invite',d.pendingRequests],
      ['media','Media','camera',d.mediaRequests?.length],
      ['insights','Insights','layers'],['moderation','Moderation','admin'],['ranks','Roles','trophy']
    ]:[])
  ]
  panel('admin',pageHeading('Community','Admin',actionButton('refresh','refresh','Refresh','fit'))+
    adminSummary(d)+'<div class="adminLayout"><div class="adminRail"><div class="tabs adminTabs">'+
      tabs.map(([id,title,symbol,count])=>'<button type="button" id="'+id+'"'+(section===id?' class="active" aria-current="page"':'')+'>'+
        icon(symbol)+'<span>'+title+'</span>'+(count?'<b>'+count+'</b>':'')+'</button>').join('')+
      actionButton('example','eye','Preview','plain')+
      '</div><p>Preview opens the read-only Example Account.</p></div><div id="adminBody"></div></div>',
    true,
    '/admin/' + section,
  )
  $('example').setAttribute('aria-label','Example Account · preview new member')
  $('example').title='Example Account · preview new member'
  on('example', openExample)
  on('refresh', () => admin(section))
  for (const id of ['members', 'media', 'ranks','requests','reports','insights','moderation'])
    on(id, () => admin(id,d,updated))
  const run = async (action, p) => {
    await api(action, p)
    $('modal').close()
    await admin(section)
    notify('Changes saved')
  }
  const box = $('adminBody')
  if(section==='insights')return adminInsights(box,d)
  if(section==='moderation')return moderationPanel(box,d)
  if(section==='reports')return requestQueue(box,true)
  if(section==='requests')return requestQueue(box)
  if (section === 'media') {
    mediaQueue(box, d, run)
  } else if (section === 'members') {
    box.innerHTML='<div class="adminControls"><div class="searchField">'+icon('finder')+'<input id="lookup" type="search" placeholder="Name, city, country or role" aria-label="Filter members"></div>'+
      '<select aria-label="Member status" id="statusFilter"><option value="">All members</option><option value="active">Active · 7d</option><option value="suspended">Suspended</option><option value="new">New · 7d</option><option value="posting">Posting · 1h</option><option value="paused">Paused</option></select>'+
      '<select id="adminSort" aria-label="Sort accounts"><option value="created">Newest</option><option value="seen">Last active</option><option value="recentPins">Pins · 1h</option><option value="spots">Most spots</option><option value="posts">Most posts</option><option value="referrals">Referrals</option></select></div>'+
      '<div class="adminCount"><small id="adminCount" role="status"></small>'+btn('resetAccounts','Clear filters','plain')+'</div>'+
      '<div id="accounts"></div>'+btn('moreAccounts','More accounts')
    const list=$('accounts'),search=$('lookup'),scope=$('statusFilter'),order=$('adminSort')
    search.value=accountFilters.query
    scope.value=accountFilters.scope
    order.value=accountFilters.sort
    const roles=new Map(d.ranks.map(r=>[r.id,r.title]))
    const entries=d.users.map(u=>({u,index:[u.id,u.display,u.region,u.signupCountry,signupArea(u),
      ...JSON.parse(u.badges||'[]').map(id=>roles.get(id))].join(' ').toLowerCase()}))
    let matches=[],shown,frame
    function more(){
      const batch=matches.slice(shown,shown+24)
      list.insertAdjacentHTML('beforeend',batch.map(({u},j)=>{
        const status=u.blocked?'Suspended':u.pauseUntil>Date.now()?'Posting paused':u.seen>Date.now()-604800000?'Active this week':'Enabled'
        return '<article class="accountRow">'+byline(u)+
          '<span class="accountStats"><b class="'+(u.blocked?'danger':u.pauseUntil>Date.now()?'accent':'')+'">'+status+'</b>'+
          '<span>'+u.spots+' spots · '+u.posts+' posts</span></span>'+
          btn('manage'+(shown+j),'Manage','')+'</article>'
      }).join(''))
      batch.forEach(({u},j)=>on('manage'+(shown+j),()=>manage(u)))
      shown+=batch.length
      $('moreAccounts').hidden=shown>=matches.length
      $('moreAccounts').textContent='More accounts · '+(matches.length-shown)+' left'
    }
    function draw(){
      if(!list.isConnected)return
      Object.assign(accountFilters,{query:search.value,scope:scope.value,sort:order.value})
      const term=search.value.trim().toLowerCase().replace(/^@/,'')
      const now=Date.now()
      matches=entries.filter(({u,index})=>index.includes(term)&&({
        posting:u.recentPins>0,paused:u.pauseUntil>now,active:!u.blocked&&u.seen>now-604800000,
        suspended:!!u.blocked,new:u.created>now-604800000,'':true
      })[scope.value]).sort(({u:a},{u:b})=>b[order.value]-a[order.value])
      shown=0
      list.innerHTML=matches.length?'':blankState('people','No matching accounts','Try a different status or clear the filters.')
      $('adminCount').textContent=matches.length+' of '+d.users.length+' members'
      $('resetAccounts').hidden=!(search.value||scope.value||order.value!=='created')
      more()
    }
    on('moreAccounts',more)
    on('resetAccounts',()=>{search.value=scope.value='';order.value='created';draw()})
    order.onchange=scope.onchange=draw
    search.oninput=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
    draw()
    function manage(u) {
      const own = u.id === user.who
      popup(
        '@' + u.id,
        '<div class="stats">' +
          metric(u.maps, 'Maps') +
          metric(u.spots, 'Spots') +
          metric(u.sessions, 'Sessions') +
          '</div><div class="stats">' +
          metric(u.comments, 'Comments') + metric(u.ratings, 'Ratings') + metric(u.followers, 'Followers') +
          '</div><p>' + esc(u.region || 'Region not set') + ' · ' + u.referrals + ' referrals · ' +
          (u.id === 'decayindex' ? 'Official admin' : 'Member') +
          ' · ' + (u.introduced ? 'Tour completed' : 'Tour pending') + '</p><div>' + badges(u) +
          '</div><p>Joined ' +
          date(u.created) +
          '<br>Last active ' +
          (u.seen ? new Date(u.seen).toLocaleString('en-GB') : 'Never') +
          '<br>Approx. signup location · '+esc(signupArea(u))+
          '<br>Public spots · '+u.burst+' in '+d.spotLimits[0].minutes+' min · '+u.recentPins+' in 1 hour'+
          '<br>Joined via ' +
          esc(u.sponsor || 'Direct') + '</p>' +
          (!own&&user.owner? (u.pauseUntil>Date.now()?'<small>Paused until '+new Date(u.pauseUntil).toLocaleString('en-GB')+'</small>':'')+
            btn('pausePublic',u.pauseUntil>Date.now()?'Resume public posting':'Pause public spots · 24h'):'')+
          (user.staff ? '<div class="card"><b>' + u.coins + ' coins</b>' + '</div>' : '') +
          (user.owner && !own && u.hasRecovery
            ? btn('resetLink', 'Review recovery address')
            : '') +
          (!user.owner
            ? '<p>Only the owner can change profiles and permissions.</p>'
            : btn('editUser', 'Edit profile') +
              form(
                'assign',
                '<small>Roles</small><div class="rankGrid">' +
                  d.ranks
                    .filter((r) => r.id !== 'owner')
                    .map(
                      (r) =>
                        '<label><input name="rank" type="checkbox" value="' +
                        r.id +
                        '" ' +
                        (JSON.parse(u.badges).includes(r.id) ? 'checked' : '') +
                        '>' +
                        badge(r) +
                        '</label>',
                    )
                    .join('') +
                  '</div>',
                'Save roles',
              ) +

              (!own
                ? btn('expire', 'Sign out all devices') +
                  btn(
                    'suspend',
                    u.blocked ? 'Restore access' : 'Suspend account',
                    'danger wide',
                  )
                : '')),
      )

      if (!user.owner) return
      on('pausePublic',()=>{
        const pause=!(u.pauseUntil>Date.now())
        if(confirm((pause?'Pause new public spots for 24 hours for @':'Resume public posting for @')+u.id+'?'))
          run('pausePublic',{name:u.id,pause})
      })
      on('resetLink',async()=>{
        const current=pendingDialog()
        const result=await api('adminRecovery',{name:u.id})
        if(current())issueReset({...u,recovery:result.recovery})
      })
      on('editUser', async () =>
        editProfile((await api('profile', { name: u.id })).person, () =>
          admin(section),
        ),
      )
      submit('assign', () =>
        run('assign', {
          name: u.id,
          ranks: new FormData($('assign')).getAll('rank'),
        }),
      )
      on('expire',()=>{
        if(confirm('Sign @'+u.id+' out of all devices?'))run('expire',{name:u.id})
      })

      on('suspend', () => {
        if (confirm('Change access for @' + u.id + '?'))
          run('block', { name: u.id, blocked: !u.blocked })
      })
    }
  } else {
    box.innerHTML =
      '<p>Choose a name icon to show a role beside the username. Regular icons appear below. OG goes to the first 100 members. Roles do not grant admin access.</p>' +
      '<article class="ogCounter"><b>OG · '+d.pioneers+' / 100</b><progress aria-label="Founding members" value="'+d.pioneers+'" max="100"></progress></article>' +
      btn('createRank', '＋ Create role', 'primary') +
      d.ranks
        .map(
          (r, i) =>
            '<div class="card rankItem"><div class="roleDetail">' +
            badge(r) +
            '<small>' + d.users.filter(u => JSON.parse(u.badges).includes(r.id)).length +
            ' assigned · ' + (nameRole(r)?'Beside name':'Profile') + '</small></div>' +
            btn('bulkRank' + i, 'Members', 'fit') + btn('editRank' + i, 'Edit', 'plain') +
            '</div>',
        )
        .join('')
    d.ranks.forEach((r,i)=>on('bulkRank'+i,()=>bulkRoles(d,r)))
    function edit(r = {}) {
      popup(
        'Custom role',
        form(
          'rank',
          field('title', 'Name', 24, r.title || '') +
            badgeControls(r) + roleOptions(r),
          'Save role',
        ) + (r.id ? btn('removeRank', 'Delete role', 'danger wide') : ''),
      )
      const preview = () => {
        const data = Object.fromEntries(new FormData($('rank')))
        $('rankPreview').innerHTML = badge({...data,title:data.title || 'Preview', gradient:data.blend ? data.gradient : ''})
        const special=!!nameRole(data)
        $('endColour').hidden = special || !data.blend
        $('rank').elements.blend.closest('label').hidden=special
        if(special)$('rank').elements.blend.checked=false
      }
      $('rank').oninput = e=>{
        if(e.target.name==='symbol' && Object.hasOwn(marks,e.target.value))
          $('rank').elements.color.value=marks[e.target.value][1]
        preview()
      }
      preview()
      submit('rank', (p) => run('rank', {
        id: r.id, ...p, gradient: p.blend ? p.gradient : '', permissions: new FormData($('rank')).getAll('permissions'),
      }))
      on('removeRank', () => {
        if (confirm('Remove this role from all members?'))
          run('removeRank', { id: r.id })
      })
    }
    on('createRank', () => edit())
    d.ranks.forEach((r, i) => on('editRank' + i, () => edit(r)))
  }
}

if (
  matchMedia('(hover:hover)').matches
) {
  let frame, event
  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.buttons || document.documentElement.matches('.motionOff,.lite')) return
      event = e
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const el = event.target.closest('.login,article,.memberCard,.item')
        if (!el) return
        const box = el.getBoundingClientRect()
        el.style.setProperty('--x', event.clientX - box.left + 'px')
        el.style.setProperty('--y', event.clientY - box.top + 'px')
      })
    },
    { passive: true },
  )
}

const networks = ['instagram', 'youtube', 'tiktok', 'x', 'github']
const socialFields = (u) =>
  networks
    .map((k) =>
      field(
        k,
        k + ' username · without @',
        60,
        (JSON.parse(u.links || '{}')[k] || '')
          .split('/')
          .pop()
          .replace(/^@/, ''),
        'text',
        false,
      ),
    )
    .join('')
function socials(u) {
  return (
    '<div class="networks">' +
    Object.entries(JSON.parse(u.links || '{}'))
      .map(([k, v]) => ext(v, k))
      .join('') +
    '</div>'
  )
}
async function copyText(t) {
  try {
    await navigator.clipboard.writeText(t)
    notify('Copied')
  } catch {
    prompt('Copy this value', t)
  }
}
const riskNames = [
  'Unrated',
  '1 · Low',
  '2 · Caution',
  '3 · Elevated',
  '4 · High',
  '5 · Extreme',
]
const riskColors = [
  '#989898',
  '#bfe884',
  '#e0df78',
  '#ffbb65',
  '#ff8752',
  '#ff545d',
]
function reduced() {
  return !document.documentElement.classList.contains('motionOn')
}
function go(path) {
  if (location.pathname !== path)
    history[
      location.pathname === '/' || location.pathname === '/login'
        ? 'replaceState'
        : 'pushState'
    ](lastList()?{priorList:history.state.listKey}:{}, '', path+(installed&&!appHost?'?standalone=1':''))
}
async function badgeGuide(){
  const current=++sequence
  const {person:u,ranks,posters=[]}=await api('profile',{name:user.who})
  if(current!==sequence)return
  const active=JSON.parse(u.badges||'[]')
  const days=Math.max(0,Math.floor((Date.now()-u.created)/86400000))
  const progress=[u.publicPins,u.publicPins,u.acclaimed,u.visits,u.recruits,Number(!!u.avatar)+Number(!!u.cover),days]
  const goals=[1,10,1,7,1,2,90]
  const instructions=['Publish a spot on the community map.','Keep ten spots on the community map.',
    'Earn a highly rated spot reward. Two other members must rate your spot with an average of four stars or more.',
    'Visit on seven different UTC days. They do not need to be consecutive.',
    'Bring in a new member with your affiliate code and earn a referral reward.',
    'Add both a profile photo and a cover image.','Keep your account for 90 days.']
  const earned=achievementList(u)
  const count=earned.filter(([yes])=>yes).length
  const pos=posters.findIndex(x=>x.author===u.id)+1
  const row=(r,text,status,done)=>'<article class="medal'+(done?' unlocked':'')+'">'+(nameRole(r)?roleMark(r):badge(r))+
    '<div><b>'+esc(r.title)+'</b><p>'+esc(text)+'</p></div><small>'+esc(status)+'</small></article>'
  const posterRows=posterRanks.map((r,i)=>{
    const has=pos>0 && posterTier(pos)===i
    return row(r,['Rank first.','Rank second through fifth.','Rank sixth through tenth.'][i],has?'#'+pos:'Ranked',has)
  }).join('')
  const roles=ranks.map(r=>row(r,r.title.trim().toLowerCase()==='donator'?'Donate, then request verification under Account settings → Support DecayIndex. The owner awards this badge after review.':r.title.trim().toLowerCase()==='og'?'Automatically awarded to the first 100 members.':r.title.toLowerCase()==='media'?'Apply with your social username from your profile. The owner reviews applications.':'Assigned by the owner. This role has no automatic unlock.',
    active.includes(r.id)?'Assigned':r.title.trim().toLowerCase()==='og'?'First 100':'By owner',active.includes(r.id))).join('')
  panel('badges','<section class="badgeBook"><div class="bookHead"><small>YOUR COLLECTION</small><h1>Badges</h1><b>'+count+' of 7 achievements</b><progress value="'+count+'" max="7"></progress></div>'+
    '<h2>Achievements</h2>'+earned.map(([yes,title,symbol,color],i)=>row({title:title.split(' · ')[0],symbol,color},instructions[i],yes?'Earned':(progress[i]||0)+' / '+goals[i],yes)).join('')+
    '<h2>Forum rankings</h2><p>Ranked by current forum topics, excluding replies. Only your highest tier appears. Ties go to the earlier last topic, then username.</p>'+posterRows+
    '<h2>Community roles</h2>'+(roles||'<p>No custom roles yet.</p>')+btn('myBadges','Back to my profile')+'</section>')
  on('myBadges',()=>profile())
}
let mapReturnId=0
const mapReturns=new Map()
async function route(initialHome,fromHistory=false) {
  $('directoryMenu').close()
  $('modal').close()
  $('viewer').close()
  const [, k, id] = location.pathname.split('/')
  const list=fromHistory?lastList():null
  if (k === 'library') return myPlaces(id,list)
  if (k === 'updates') return showUpdates()
  if (k === 'messages') return messages(id?.toLowerCase())
  if (k === 'badges') return badgeGuide()
  if (k === 'profile') return profile(id || user.who)
  if (k === 'places' && id) return placePage(id)
  if (k === 'kit') return id ? thread(id,true) : openBoard(true,list)
  if (k === 'forum') return id ? thread(id) : openBoard(false,list)
  if (k === 'members') return people()
  if (k === 'admin' && user.admin)
    return admin(
      (user.owner ? ['members', 'media', 'ranks','requests','reports','insights','moderation'] : user.who==='decayindex'?['members','reports']:['members']).includes(id)
        ? id
        : 'members',
    )
  if (['finder', 'climb', 'high-points'].includes(k))
    return research(k !== 'finder')
  const restore=fromHistory&&k==='maps'&&mapReturns.get(history.state?.returnKey)
  await maps(k === 'maps' && id ? id : active, !restore, initialHome)
  if(restore&&page==='maps'&&active===restore.map&&$('pinList')){
    map.setView(restore.centre,restore.zoom,{animate:false})
    if(restore.expanded)$('grip')?.dispatchEvent(new Event('expand'))
    const pins=$('pinList')
    while(pins.children.length<restore.shown&&!$('morePins').hidden)$('morePins').click()
    requestAnimationFrame(()=>{if(pins.isConnected)panelScroll().scrollTop=restore.scroll})
  }
  if (k === 'invites' || k === 'wallet') openWallet()
}
window.addEventListener('popstate', () => {
  if (user) route(undefined,true).catch(() => maps('public'))
})
async function boot() {
  if(!appHost && location.pathname==='/login/') history.replaceState({},'', '/login'+location.search+location.hash)
  if (!appHost && location.pathname === '/')
    history.replaceState({}, '', '/login' + location.search + location.hash)
  const reset = new URLSearchParams(location.hash.slice(1)).get('reset')
  if (reset) {
    history.replaceState({}, '', '/login')
    return recoveryForm(reset)
  }
  if (appHost && !incoming) return start()
  const devices = await api('devices')
  if (!devices.length || incoming) document.documentElement.classList.remove('launching')
  if (!devices.length) {
    if(appHost) return signInPage()
    if(location.pathname!=='/login') history.replaceState({}, '', '/login')
    return auth()
  }
  if (incoming && devices.length < 3) return auth('join')
  if (location.pathname !== '/login') {
    try {
      return await start()
    } catch (e) {
      if (!user) throw e
      notify(e.message)
      return maps('public')
    }
  }
  if(appHost) return signInPage()
  $('auth').innerHTML =
    '<small class="deviceCount">ON THIS DEVICE · ' +
    devices.length +
    ' / 3</small><h2>Quick Log In</h2>' +
    devices
      .map(
        (u, i) =>
          '<div class="deviceRow"><button id="quick' +
          (i || '') +
          '" aria-label="Log in as @' + esc(u.id) + '">' +
          avatar(u, 44) +
          '<span class="quickDetails"><b>' +
          esc(u.display || u.id) +
          '</b><small>@' +
          u.id +
          '</small></span>'+icon('arrow')+'</button><button class="plain" id="forget' +
          i +
          '" aria-label="Sign out ' +
          u.id +
          '" title="Sign out of this account">'+icon('close')+'</button></div>',
      )
      .join('') +
    (devices.length < 3
      ? btn('switchUser', '＋ Add account', 'wide')
      : '<p>Sign out of one account to add another.</p>') +
    '<p class="deviceNotice">'+icon('lock')+'<span>Anyone on this device can log in here. Use × to sign out of an account.</span></p>'
  devices.forEach((u, i) => {
    on('quick' + (i || ''), async e => {
      const choices=[...$('auth').querySelectorAll('button')]
      const selected=e.currentTarget
      for(const choice of choices)choice.disabled=true
      selected.setAttribute('aria-busy','true')
      try{
        await api('switch',{name:u.id})
        sessionStorage.clear()
        await start()
      }catch(error){
        notify(error.message)
        for(const choice of choices)choice.disabled=false
        selected.removeAttribute('aria-busy')
      }
    })
    on('forget' + i, async () => {
      if (confirm('Sign out @' + u.id + ' on this device?')) {
        await api('forget', { name: u.id })
        sessionStorage.clear()
        location.reload()
      }
    })
  })
  on('switchUser', () => {
    auth('login')
    $('auth').insertAdjacentHTML(
      'beforeend',
      btn('backAccounts', '← Saved accounts', 'plain wide'),
    )
    on('backAccounts', boot)
  })
}
function previewAccount() {
  const u = user.me
  popup(
    '@' + u.id,
    '<div class="miniCover" ' +
      (u.id==='decayindex' && !u.cover ? 'style="background-image:url(/official.jpeg)"' : u.cover ? 'style="background-image:url(' + mediaBase + u.cover + ');background-position:'+coverFocus(appearance(u).position)+'"' : '') +
      '></div><div class="row">' +
      avatar(u, 58) +
      '<h3>' +
      handleName(u) +
      '</h3></div>' +
      badges(u) +
      '<p>' +
      esc(u.bio || u.region) +
      '</p>' +
      socials(u) +
      btn('openProfile', 'View full profile', 'primary') +
      btn('accountSettings', 'Account settings') +
      btn('fastSwitch', 'Switch or add account'),
  )
  on('openProfile', () => {
    $('modal').close()
    profile()
  })
  on('fastSwitch', () => location.assign(loginBase+'/login'))
  on('accountSettings', account)
}
function previewPin(p) {
  const mobile = innerWidth <= 820
  const sheet = $('panel')
  if(mobile&&sheet.classList.contains('expanded'))$('grip')?.dispatchEvent(new Event('lower'))
  const bottom = innerHeight - $('nav').getBoundingClientRect().top + 12
  const x = { lat: p.lat, lon: L.Util.wrapNum(p.lng, [-180,180], true) },
    div = document.createElement('div')
  div.innerHTML =
    '<b>New pin</b><p>' +
    x.lat.toFixed(5) +
    ', ' +
    x.lon.toFixed(5) +
    '</p>' +
    btn('confirmPin', 'Add details', 'primary')
  if (reliefMap) {
    popup('New pin', '<p>' + x.lat.toFixed(5) + ', ' + x.lon.toFixed(5) + '</p>' +
      btn('confirmPin', 'Add details', 'primary'))
    on('confirmPin', () => editSpot(x))
    return
  }
  L.popup({
    autoPanPaddingTopLeft: [mobile || sheet.hidden ? 15 : 420, mobile ? 116 : 145],
    autoPanPaddingBottomRight: [16, bottom + (mobile && !sheet.hidden ? innerHeight * .30 : 0)],
  })
    .setLatLng(p)
    .setContent(div)
    .openOn(map)
  div.querySelector('button').onclick = () => {
    map.closePopup()
    editSpot(x)
  }
}
function riskMeter(x) {
  return x.map !== 'public'
    ? ''
    : '<div class="card"><strong>Reported risk · ' +
        riskNames[x.risk] +
        '</strong><div class="meter">' +
        riskColors
          .slice(1)
          .map(
            (c, i) =>
              '<i style="background:' +
              (x.risk > i ? c : '#ffffff18') +
              '"></i>',
          )
          .join('') +
        '</div><small>Member assessment. Conditions and access can change.</small></div>'
}
function visitorList(names) {
  if (!names.length) return '<small>No shared visits yet</small>'
  return '<details><summary>Been here · '+names.length+'</summary><div>'+
    names.map(name=>'<button type="button" class="byline" data-profile="'+esc(name)+'">@'+esc(name)+'</button>').join('')+'</div></details>'
}
const visitNotice='Your username will appear here for all members.'
async function placePage(id) {
  if(page==='maps'&&$('pinList')&&location.pathname.startsWith('/maps/')){
    const key=++mapReturnId
    history.replaceState({...history.state,returnKey:key},'')
    if(mapReturns.size>=8)mapReturns.delete(mapReturns.keys().next().value)
    mapReturns.set(key,{map:active,centre:map.getCenter(),zoom:map.getZoom(),scroll:panelScroll().scrollTop,
      expanded:$('panel').classList.contains('expanded'),shown:$('pinList').children.length})
  }
  const n = ++sequence,
    d = await api('placePage', { id })
  if (n !== sequence) return
  const x = d.spot
  active = x.map
  x.saved=d.saved
  const editable=x.map!=='public'||x.author===user.who||allowed('spots')
  const collection=user.maps.find(m=>m.id===x.map)
  const open=x.map==='public'
  const preview=open&&!x.photos.length&&Math.abs(x.lat)<85&&!(navigator.connection?.saveData)
  const visibility=collection?.kind==='private'?'Private':'Shared'
  panel(
    'places',
    '<div class="placeActions">'+
      actionButton('backMap','back','Show on map','plain')+
      '<div>'+bookmarkButton(x)+
      (x.map==='public'?actionButton('shareSpot','share','Share place','iconOnly',true):'')+
      actionButton('morePlace','more','More options','iconOnly',true)+'</div></div>'+
    '<div class="placeTitle"><small class="eyebrow">'+placeTypeIcon(x.placeType)+esc(spotTypeLabel(x.placeType))+'</small>'+
    '<h2>'+esc(x.title)+'</h2>'+
    '<div class="placeBy"><button class="plain" data-profile="'+esc(x.author)+'">@'+esc(x.author)+'</button>'+
    timeStamp(x.updated)+(editable?actionButton('edit','edit','Edit spot','plain'):'')+'</div></div>'+
    '<div class="placeContent'+(open?'':' restrictedPlace')+'"><div class="placeRecord">'+
    (preview?'<button type="button" id="placeMap" aria-label="Show this spot on the community map"><span class="tileView" aria-hidden="true"></span>'+
      '<i style="--level:'+riskColors[x.risk||0]+'"></i><b>'+icon('maps')+'Open map</b><small>Imagery © Esri, Maxar, Earthstar Geographics</small></button>':
      photoGrid(x.photos,x.title||'Member contribution'))+
    (x.note?'<p class="notes">'+esc(x.note)+'</p>':'')+
    '<button type="button" id="pinCoords" title="Copy coordinates">'+icon('compass')+
      x.lat.toFixed(5)+', '+x.lon.toFixed(5)+icon('copy')+'</button>'+
    riskMeter(x)+'</div><div class="placeSocial">'+
      (x.map === 'public' ? '<button type="button" id="beenHere" class="wide" aria-pressed="'+d.visited+'">'+
        (d.visited?'✓ Been here · Undo':'I’ve been here')+'</button><small id="visitHint" aria-live="polite">'+
        (d.visited?(d.visitors.includes(user.who)?'Visible to all members.':'This earlier visit is private.'):visitNotice)+'</small>'+
        (d.visited&&!d.visitors.includes(user.who)?'<button type="button" id="shareVisit" class="wide">Share visit with all members</button>':'')+
        '<div id="visitorList">'+visitorList(d.visitors)+'</div>'+
        ratingWidget(d.rating,x.author===user.who) :
        '<div class="mapPrivacy"><small>'+icon(visibility==='Private'?'lock':'people')+visibility+' map</small><h3>'+esc(collection?.title||'Map')+'</h3><p>'+
        (visibility==='Private'?'This spot and its notes are visible only to you.':'This spot and its notes are visible to members of this map.')+'</p>'+
        actionButton('seeCollection','maps','Open map','wide')+'</div>') +
      '</div></div><h3 class="noteTitle">Field notes · ' +
      d.comments.length +
      '</h3>' +
      form(
        'comment',
        field('body', 'Add a comment', 2000, '', 'note') +
          '<div id="commentPhotos"></div>',
        'Post comment',
      ) +
      d.comments
        .map(
          (c, i) =>
            '<article class="noteEntry" data-contribution="'+esc(c.id)+'"><button class="plain" data-profile="' +
            c.author +
            '">@' +
            c.author +
            '</button> ' +
            date(c.created) +
            '<p>' +
            esc(c.body) +
            '</p>' +
            photoGrid(c.photos) +
            (c.author === user.who || d.manage
              ? btn('drop' + i, 'Delete', 'plain danger')
              : '') +
            '</article>',
        )
        .join(''),
    true,
    '/places/' + x.id,
  )
  if(preview)bindPlaceMap(x)
  on('seeCollection',()=>$('backMap').click())
  bindRating(id)
  bindBookmark(document.querySelector('.placeActions .bookmark'),x)
  on('pinCoords',()=>copyText(x.lat.toFixed(6)+', '+x.lon.toFixed(6)))
  on('shareSpot',()=>sharePage(x.title))
  on('morePlace',()=>{
    popup('Place options',actionButton('copySpot','copy','Copy pin to a map','wide')+
      actionButton('reportSpot','flag','Report this spot','wide'))
    on('reportSpot',()=>reportForm('Spot '+location.pathname))
    on('copySpot',()=>editSpot({...x,id:null,photos:[]}))
  })
  on('beenHere',()=>saveVisit(!d.visited))
  on('shareVisit',()=>saveVisit(true,true))
  async function saveVisit(next,sharing=false){
    const button=$('beenHere')
    const share=$('shareVisit')
    if(share)share.disabled=true
    button.disabled=true
    try{
      const {visited}=await api('setVisited',{id,visited:next,share:next})
      if(!button.isConnected)return
      d.visited=visited
      button.setAttribute('aria-pressed',String(visited))
      button.textContent=visited?'✓ Been here · Undo':'I’ve been here'
      const box=$('rating')
      share?.remove()
      d.visitors=d.visitors.filter(name=>name!==user.who)
      if(visited)d.visitors.push(user.who)
      $('visitorList').innerHTML=visitorList(d.visitors.sort())
      $('visitHint').textContent=visited?'Visible to all members.':'Visit removed. Your rating is unchanged. '+visitNotice
      if(sharing)return
      if(box){
        const ask=visited&&!box.querySelector('.lit')
        box.querySelector('.visitAsk')?.remove()
        if(ask){
          box.insertAdjacentHTML('afterbegin','<h3 class="visitAsk">How would you rate this spot?</h3>')
          box.querySelector('[data-stars]').focus({preventScroll:true})
          box.scrollIntoView({block:'center',behavior:reduced()?'instant':'smooth'})
        }
      }
    }finally{button.disabled=false;if(share)share.disabled=false}
  }
  const photos = picker('commentPhotos')
  submit('comment', async (p) => {
    const composer=$('comment')
    await api('comment', { ...p, id, photos: photos() })
    if(!composer.isConnected)return
    await placePage(id)
    $('comment')?.nextElementSibling?.scrollIntoView({
      block: 'center',
      behavior: reduced() ? 'instant' : 'smooth',
    })
  })
  d.comments.forEach((c, i) =>
    on('drop' + i, async () => {
      if (confirm('Remove this comment and photos?')) {
        await api('uncomment', { id, comment: c.id })
        placePage(id)
      }
    }),
  )
  on('backMap', async () => {
    await maps(x.map, false)
    if(page==='maps'&&active===x.map){
      const list=$('pinList')
      map.once('moveend',()=>{
        if(list?.isConnected&&list.visibleIds&&!list.visibleIds.has(x.id)){
          $('clearFilters').click()
          notify('Filters cleared to show this place.')
        }
      })
      focus(x)
    }
  })
  on('edit', () => editSpot(x))
}

function coverFocus(position) {
  if (/^(100|[0-9]{1,2})% (100|[0-9]{1,2})%$/.test(position)) return position
  return '50% '+(position==='top'?0:position==='bottom'?100:50)+'%'
}
function appearance(u) {
  return {
    theme: 'graphite',
    shape: 'round',
    tab: 'portfolio',
    position: 'center',
    interests: '',
    tagline: '',
    ...JSON.parse(u.style || '{}'),
  }
}
function styleFields(u) {
  const opts = appearance(u)
  const choice = (k, label, items) =>
    '<label>' +
    label +
    '</label><select name="' +
    k +
    '">' +
    Object.entries(items)
      .map(
        ([value, t]) =>
          '<option value="' +
          value +
          '" ' +
          (value === opts[k] ? 'selected' : '') +
          '>' +
          t +
          '</option>',
      )
      .join('') +
    '</select>'
  return (
    field('tagline', 'Headline', 90, opts.tagline, 'text', false) +
    field(
      'interests',
      'Interests · separate with commas',
      130,
      opts.interests,
      'text',
      false,
    ) +
    '<details><summary>Profile appearance</summary>' +
    choice('theme', 'Colour palette', {
      graphite: 'Graphite',
      pine: 'Pine',
      ink: 'Midnight',
      plum: 'Plum',
    }) +
    choice('shape', 'Avatar shape', {
      round: 'Circle',
      square: 'Rounded square',
    }) +
    choice('tab', 'Show first', {
      portfolio: 'Photos',
      activity: 'Posts',
      places: 'Spots',
    }) +
    '</details>'
  )
}
function ratingWidget(r,own=false) {
  if(own)return '<section class="card">'+(r.votes?'★ '+r.average+' / 5 · '+r.votes+' ratings':'No ratings yet')+' · You cannot rate your own spot.</section>'
  return (
    '<section id="rating" class="card"><strong>' +
    (r.votes
      ? '★ ' +
        r.average +
        ' / 5 · ' +
        r.votes +
        ' rating' +
        (r.votes === 1 ? '' : 's')
      : 'Be the first to rate this spot') +
    '</strong><p>Rate honestly from first-hand knowledge. Ratings do not establish safety or permission.</p><div>' +
    [1, 2, 3, 4, 5]
      .map(
        (i) =>
          '<button type="button" aria-label="' +
          i +
          ' stars" data-stars="' +
          i +
          '" class="' +
          (r.mine >= i ? 'lit' : '') +
          '">★</button>',
      )
      .join('') +
    (r.mine ? '<button class="plain" data-stars="0">Clear</button>' : '') +
    '</div></section>'
  )
}
function bindRating(id) {
  if (!$('rating')) return
  $('rating').onclick = async (e) => {
    const b = e.target.closest('[data-stars]')
    if (!b) return
    const box = $('rating')
    if (box.inert) return
    box.inert = true
    try {
      await api('rateSpot', { id, stars: +b.dataset.stars })
      const d = await api('placePage', { id })
      if (box.isConnected) {
        box.outerHTML = ratingWidget(d.rating)
        bindRating(id)
      }
    } finally {
      box.inert = false
    }
  }
}
function editEmail() {
  popup(
    'Recovery email',
    form(
      'recovery',
      '<p>Optional. Only you and the owner can see this address. Support verifies ownership manually before issuing a reset link. Clear the address to unlink.</p>' +
        field('email', 'Email', 254, user.recovery || '', 'email', false) +
        field('current', 'Current password', 128, '', 'password'),
      'Save email',
    ),
  )
  submit('recovery', async (p) => {
    await api('email', {
      email: p.email,
      current: await proof(user.who, p.current),
    })
    user.recovery = p.email.trim()
    $('modal').close()
    notify('Recovery settings saved')
  })
}
function issueReset(u) {
  popup(
    'Verify ownership',
    form(
      'verifyOwner',
      '<p>Verify control of ' +
        esc(u.recovery) +
        ' by sending a fresh challenge to that address and checking the reply. Never rely on the sender name alone.</p><label><input type="checkbox" required name="verified"> I verified this address for @' +
        u.id +
        '</label>' +
        field('current', 'Your owner password', 128, '', 'password'),
      'Issue one-use link',
    ),
  )
  submit('verifyOwner', async (p) => {
    const d = await api('resetLink', {
      verified: !!p.verified,
      email: u.recovery,
      name: u.id,
      current: await proof(user.who, p.current),
    })
    const url = loginBase + '/login#reset=' + d.token
    popup(
      'Private reset link',
      '<p>Send only to ' +
        esc(u.recovery) +
        '. Expires in 15 minutes. No email has been sent automatically.</p><input readonly value="' +
        url +
        '">' +
        btn('copyRecovery', 'Copy reset link', 'primary'),
    )
    on('copyRecovery', () => copyText(url))
  })
}
function recoveryForm(token) {
  $('auth').innerHTML =
    '<h2>Reset password</h2>' +
    form(
      'reset',
      field('name', 'Username', 24) +
        (token?'':field('backup','One-time recovery key',48,'','password')) +
        field(
          'password',
          'New password · 12+ characters',
          128,
          '',
          'password',
        ).replace('current-password', 'new-password'),
      'Save new password',
    ) +
    '<p>No key? Contact support@decayindex.co.uk from your linked email.</p>' +
    btn('cancelReset', 'Back to login', 'plain wide')
  on('cancelReset', () => location.reload())
  submit('reset', async (p) => {
    if (p.password.length < 12) throw Error('Choose a longer password')
    await api('recover', {
      token:token || p.backup.trim(),
      name: p.name,
      proof: await proof(p.name, p.password),
    })
    sessionStorage.clear()
    auth('login', 'Password reset. Sign in with your new password.')
  })
}
boot().catch(error => {
  if (!$('app').hidden) {
    notify(error.message)
    if (!$('panel').querySelector('.content')) {
      panel('maps', '<h2>Unable to open this page</h2><p>'+esc(error.message)+'</p>'+btn('reloadPage','Try again','primary'))
      on('reloadPage', () => location.reload())
    }
    return
  }
  document.documentElement.classList.add('launching')
  $('launchStatus').textContent = error.message
  $('retryLaunch').hidden = false
  on('retryLaunch', () => location.reload())
})

const topScroll = () => ($('gate').hidden ? panelScroll() : window)
function backTop() {
  topScroll().scrollTo({ top: 0, behavior: reduced() ? 'instant' : 'smooth' })
}
on('returnLogin', backTop)
on('toTop', backTop)
on('exploreBelow', () =>
  $('learn').scrollIntoView({ behavior: reduced() ? 'instant' : 'smooth' }),
)
function topVisibility() {
  $('toTop').hidden = ($('gate').hidden ? panelScroll().scrollTop : scrollY) < 480
}
window.addEventListener('scroll', topVisibility, { passive: true })
$('panel').addEventListener('scroll', topVisibility, { passive:true, capture:true })
const reveal = new IntersectionObserver(
  (entries) =>
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('shown')
        reveal.unobserve(entry.target)
      }
    }),
  { threshold: 0.08 },
)
document.querySelectorAll('.reveal').forEach((el) => reveal.observe(el))
if (
  matchMedia(
    '(hover:hover) and (pointer:fine)',
  ).matches
) {
  let last,
    frame = 0,
    ev,
    surface
  function clear() {
    if (last) {
      last.style.translate = ''
      last.style.transform = ''
      last = null
    }
  }
  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.buttons || document.documentElement.matches('.motionOff,.lite')) return clear()
      ev = e
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const glass = ev.target.closest('#nav,header.glass,#mapTools,#directoryMenu,.login.glass')
        if (glass !== surface) {
          surface?.style.removeProperty('--glint')
          surface = glass
        }
        if (glass) {
          const bounds = glass.getBoundingClientRect()
          glass.style.setProperty('--glint', (ev.clientX - bounds.left) + 'px')
        }
        const el = ev.target.closest(
          '#gate button,#gate .download,#returnLogin,#app header button,.tilt',
        )
        if (last !== el) clear()
        if (!el) return
        last = el
        const r = el.getBoundingClientRect(),
          x = (ev.clientX - r.left) / r.width - 0.5,
          y = (ev.clientY - r.top) / r.height - 0.5
        if (el.classList.contains('tilt')) {
          el.style.transform =
            'perspective(1000px) rotateX(' +
            -y * 8 +
            'deg) rotateY(' +
            x * 10 +
            'deg)'
          el.style.setProperty('--tx', 50 + x * 100 + '%')
          el.style.setProperty('--ty', 50 + y * 100 + '%')
        } else el.style.translate = x * 7 + 'px ' + y * 5 + 'px'
      })
    },
    { passive: true },
  )
  document.documentElement.addEventListener('pointerleave', clear)
  window.addEventListener('blur', clear)
}
