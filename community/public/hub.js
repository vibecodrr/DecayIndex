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
let user,
  map,
  layer,
  page,
  active = 'public',
  ticket = localStorage.ticket || '',
  timer,
  sequence = 0
function notify(s) {
  clearTimeout(timer)
  $('toast').textContent = s
  $('toast').hidden = false
  timer = setTimeout(() => ($('toast').hidden = true), 5000)
}
async function api(action, p = {}) {
  const res = await fetch('/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...p, action }),
  })
  if (res.status === 401 && user) {
    location.reload()
    throw Error('Please sign in')
  }
  const data = await res
    .json()
    .catch(() => ({ error: 'Service unavailable. Try again shortly.' }))
  if (!res.ok) throw Error(data.error)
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
const field = (
  key,
  label,
  max = 90,
  value = '',
  type = 'text',
  required = true,
) =>
  '<label>' +
  esc(label) +
  '</label>' +
  (type === 'note'
    ? '<textarea name="' +
      key +
      '" maxlength="' +
      max +
      '" ' +
      (required ? 'required' : '') +
      '>' +
      esc(value) +
      '</textarea>'
    : '<input name="' +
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
      b = f.querySelector('button')
    if (b.disabled) return
    b.disabled = true
    try {
      await fn(Object.fromEntries(new FormData(f)))
    } catch (err) {
      notify(err.message)
    } finally {
      b.disabled = false
    }
  }
}
window.addEventListener('unhandledrejection', (e) => {
  notify(e.reason.message || 'Please try again')
})
function showCode(id, key, next) {
  $(id).innerHTML =
    '<h2>Save your account key</h2><p>Keep this key private. You’ll need it to sign in on another device. It’s only shown once.</p><div class="keys">' +
    esc(key) +
    '</div>' +
    btn('copy', 'Copy key') +
    btn('continue', 'I saved it · Enter', 'primary')
  on('copy', () => copy(key))
  on('continue', next)
}
async function copy(s) {
  await navigator.clipboard.writeText(s)
  notify('Copied')
}
function auth(tab = 'login') {
  const signup = tab === 'register',
    request = tab === 'request'
  $('auth').innerHTML =
    '<small class="accent">Invite only · United Kingdom</small><h2>' +
    (signup
      ? 'Join the community'
      : request
        ? 'Request access'
        : 'Welcome back') +
    '</h2>' +
    form(
      'access',
      field('name', request ? 'Your handle' : 'Username', request ? 50 : 24) +
        (request
          ? field('note', 'Why would you like to join?', 450, '', 'note')
          : field(
              'code',
              signup ? 'One-time invite code' : 'Account key',
              100,
              signup ? ticket : '',
              'password',
            )),
      signup ? 'Create account' : request ? 'Send to owner' : 'Sign in',
    ) +
    btn('switch', tab === 'login' ? 'Use an invite code' : 'Back to sign in') +
    (request ? '' : btn('request', 'Request access', 'plain wide')) +
    (ticket ? btn('track', 'Check request status') : '')
  on('switch', () => auth(tab === 'login' ? 'register' : 'login'))
  on('request', () => auth('request'))
  on('track', async () => {
    const r = await api('status', { code: ticket })
    if (r.state === 'approved') {
      auth('register')
      notify('Approved. Choose your username.')
    } else notify('Request · ' + r.state)
  })
  submit('access', async (p) => {
    const d = await api(tab, p)
    if (request) {
      ticket = localStorage.ticket = d.ticket
      $('auth').innerHTML =
        '<h2>Request sent</h2><p>Check back here for the owner’s decision. Save your private request code. Once approved it works as your invite.</p><div class="keys">' +
        esc(ticket) +
        '</div>' +
        btn('back', 'Back to sign in', 'primary')
      on('back', () => auth())
      return
    }
    if (signup) {
      ticket = ''
      localStorage.removeItem('ticket')
      return showCode('auth', d.key, start)
    }
    await start()
  })
}
async function start() {
  user = await api('home')
  $('gate').hidden = true
  $('app').hidden = false
  if (!map) {
    map = L.map('map', {
      zoomControl: false,
      attributionControl: true,
    }).setView([53.479, -2.24], 13)
    map.attributionControl.setPrefix(false)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        'OpenFreeMap · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map)
    layer = L.layerGroup().addTo(map)
    map.on('click', (e) => {
      if (page === 'maps') editSpot({ lat: e.latlng.lat, lon: e.latlng.lng })
    })
  }
  $('profile').textContent = '@' + user.who
  $('nav').innerHTML = [
    ['maps', 'Maps'],
    ['finder', 'Finder'],
    ['high', 'High Points'],
    ['forum', 'Forum'],
    ...(user.admin ? [['admin', 'Admin']] : []),
  ]
    .map(([k, v]) => btn(k, v, ''))
    .join('')
  for (const [k, v] of Object.entries({
    maps: () => maps(),
    finder: () => research(false),
    high: () => research(true),
    forum,
    admin,
    brand: () => maps(),
    profile,
  }))
    on(k, v)
  on('collapse', () => {
    $('panel').hidden = !$('panel').hidden
    $('collapse').textContent = $('panel').hidden ? 'Show panel' : 'Full map'
  })
  submit('search', async (p) => {
    const hits = await api('place', { query: p.q })
    $('hits').innerHTML = hits.map((x, i) => btn('place' + i, x.name)).join('')
    if (!hits.length) notify('No UK results')
    hits.forEach((x, i) =>
      on('place' + i, () => {
        map.setView([x.lat, x.lon], 15)
        $('hits').innerHTML = ''
        if (page === 'high' || page === 'finder') research(page === 'high')
      }),
    )
  })
  await maps()
}
function profile() {
  panel(
    'profile',
    '<small>Account</small><h2>@' +
      esc(user.who) +
      '</h2><p>Member access · UK. Keep private locations private. Check permissions and visitor access before travelling.</p>' +
      btn('logout', 'Sign out') +
      '<footer>' +
      ext('https://dcd.gg/decayindex', 'Discord') +
      ext('https://github.com/vibecodrr/DecayIndex', 'GitHub') +
      '<a href="/android.apk">Android ↓</a></footer><p>© 2026 vibecodrr. All rights reserved.</p>',
  )
  on('logout', async () => {
    await api('logout')
    location.reload()
  })
}
function panel(k, html, clear = true) {
  page = k
  sequence++
  if (clear) layer.clearLayers()
  $('cross').hidden = !(k === 'finder' || k === 'high')
  $('panel').hidden = false
  $('collapse').textContent = 'Full map'
  $('panel').classList.toggle('tall', ['forum', 'admin', 'profile'].includes(k))
  $('panel').innerHTML = html
  $('panel').scrollTop = 0
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    $('panel').animate(
      [
        { opacity: 0.4, transform: 'translateY(7px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 225 },
    )
  document
    .querySelectorAll('nav button')
    .forEach((x) => x.classList.toggle('active', x.id === k))
}
function popup(title, body) {
  const m = $('modal')
  m.innerHTML =
    '<div class="row"><h3>' +
    esc(title) +
    '</h3>' +
    btn('close', '×', 'plain') +
    '</div>' +
    body
  if (!m.open) m.showModal()
  on('close', () => m.close())
}
function marker(x, fn, color = '#c3ef87') {
  const title = document.createElement('span')
  title.textContent = x.title || x.name
  return L.circleMarker([x.lat, x.lon], {
    radius: 8,
    weight: 2,
    color: '#142016',
    fillColor: color,
    fillOpacity: 1,
  })
    .addTo(layer)
    .bindTooltip(title)
    .on('click', fn)
}
function focus(x) {
  map.setView([x.lat, x.lon], 16)
  map.panBy([innerWidth > 800 ? -186 : 0, innerWidth > 800 ? 0 : 70], {
    animate: false,
  })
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
async function maps(id = active, fit = true) {
  const n = ++sequence
  const me = await api('home')
  if (n !== sequence) return
  user = me
  const m = user.maps.find((m) => m.id === id) || user.maps[0]
  const d = await api('map', { map: m.id })
  if (n !== sequence) return
  active = m.id
  panel(
    'maps',
    '<div class="row"><small class="accent">' +
      esc(
        m.kind === 'public'
          ? 'All approved members'
          : m.kind + ' · @' + m.owner,
      ) +
      '</small>' +
      btn('new', '+ Map', 'plain') +
      '</div><select id="choose" aria-label="Select map">' +
      mapChoices(active) +
      '</select>' +
      (user.inbox.length
        ? btn('inbox', 'Map invitations · ' + user.inbox.length)
        : '') +
      '<div class="row"><h2>Spots · ' +
      d.spots.length +
      '</h2>' +
      (m.kind !== 'public'
        ? btn('manage', m.owner === user.who ? 'Manage' : 'Leave map', 'plain')
        : '') +
      '</div>' +
      btn('add', '＋ Pin map centre', 'primary') +
      btn('import', 'Import markers from a file') +
      '<p>Tap the map to pin a precise location. ' +
      (m.kind === 'public'
        ? 'Only publish places suitable for the whole community.'
        : 'Only map members can see these pins.') +
      '</p>' +
      (d.spots.length
        ? '<input id="filter" placeholder="Filter spots…">' +
          d.spots
            .map((x, i) =>
              item(
                'spot' + i,
                x.title,
                '@' + x.author + ' · ' + date(x.updated),
              ),
            )
            .join('')
        : '<div class="card"><small>Start your atlas</small><p>Search a town above or use Finder to research a site and save it here.</p>' +
          btn('discover', 'Explore nearby →') +
          '</div>'),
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
    if (m.owner !== user.who) {
      if (confirm('Leave this map?')) {
        await api('decline', { map: active })
        maps('public')
      }
      return
    }
    popup(
      'Manage map',
      (m.kind === 'shared'
        ? form('share', field('name', 'Member username', 24), 'Invite editor') +
          d.members
            .map((x, i) =>
              btn(
                'remove' + i,
                'Remove @' + x.who + (x.accepted ? '' : ' · pending'),
              ),
            )
            .join('')
        : '<p>This map is private to you.</p>') +
        btn('deleteMap', 'Delete map and pins', 'danger wide'),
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
    on('deleteMap', async () => {
      if (confirm('Permanently delete this map and all its spots?')) {
        await api('deleteMap', { map: active })
        $('modal').close()
        maps('public')
      }
    })
  })
  on('import', importMap)
  on('add', () => {
    const c = map.getCenter()
    editSpot({ lat: c.lat, lon: c.lng })
  })
  const pins = d.spots.map((x, i) => {
    const open = () => {
      focus(x)
      popup(
        x.title,
        '<small>@' +
          esc(x.author) +
          ' · ' +
          date(x.updated) +
          '</small><div class="card">' +
          esc(x.note || 'No field notes') +
          '</div><p>' +
          x.lat.toFixed(5) +
          ', ' +
          x.lon.toFixed(5) +
          '</p>' +
          (m.kind !== 'public' || x.author === user.who || user.admin
            ? btn('edit', 'Edit spot')
            : '') +
          btn('copySpot', 'Copy to another map'),
      )
      on('edit', () => editSpot(x))
      on('copySpot', () => editSpot({ ...x, id: null }))
    }
    on('spot' + i, open)
    return marker(x, open)
  })
  if ($('filter'))
    $('filter').oninput = (e) =>
      d.spots.forEach((x, i) => {
        const hidden = !(x.title + ' ' + x.note)
          .toLowerCase()
          .includes(e.target.value.toLowerCase())
        $('spot' + i).hidden = hidden
        if (hidden) layer.removeLayer(pins[i])
        else layer.addLayer(pins[i])
      })
  if (fit && pins.length)
    map.fitBounds(
      pins.map((x) => x.getLatLng()),
      {
        maxZoom: 15,
        paddingTopLeft: [innerWidth > 800 ? 420 : 25, 165],
        paddingBottomRight: [36, innerWidth > 800 ? 48 : innerHeight * 0.43],
      },
    )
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
        field('note', 'Field notes', 1200, x.note || '', 'note', false) +
        '<div class="row"><div>' +
        field('lat', 'Latitude', 15, x.lat.toFixed(6)) +
        '</div><div>' +
        field('lon', 'Longitude', 15, x.lon.toFixed(6)) +
        '</div></div>',
      'Save spot',
    ) + (x.id ? btn('deleteSpot', 'Delete spot', 'danger wide') : ''),
  )
  submit('save', async (p) => {
    const target = p.map || active
    if (
      target === 'public' &&
      !confirm('Share these coordinates and notes with every approved member?')
    )
      return
    await api('spot', {
      ...p,
      id: x.id,
      map: target,
      lat: Number(p.lat),
      lon: Number(p.lon),
    })
    $('modal').close()
    await maps(target, false)
    focus({ lat: +p.lat, lon: +p.lon })
  })
  on('deleteSpot', async () => {
    if (confirm('Delete this pin?')) {
      await api('deleteSpot', { map: active, id: x.id })
      $('modal').close()
      maps(active, false)
    }
  })
}

const directory = [
  {
    name: 'York Minster · Central Tower',
    lat: 53.9623,
    lon: -1.0819,
    url: 'https://yorkminster.org/visit/plan-your-visit/tower-trips/',
    info: 'Visitor tower climb · York',
  },
  {
    name: 'Up at The O2',
    lat: 51.503,
    lon: 0.0032,
    url: 'https://www.theo2.co.uk/climb',
    info: 'Guided roof climb · London',
  },
  {
    name: 'The Monument',
    lat: 51.5101,
    lon: -0.0859,
    url: 'https://www.themonument.org.uk/plan-your-visit',
    info: 'Visitor viewing gallery · London',
  },
]
function research(high) {
  const k = high ? 'high' : 'finder'
  panel(
    k,
    '<small class="accent">Around the crosshair</small><h2>' +
      (high ? 'High Points' : 'Spot finder') +
      '</h2><p>' +
      (high
        ? 'Look for public viewpoints, observation towers and visitor climbs. Confirm access with the operator. Map data cannot certify a structure is safe to climb.'
        : 'Compare local headlines, map tags, photographs and heritage records. Treat results as research leads and check current use.') +
      '</p><select aria-label="Search width" id="width"><option value="2">2 km across</option><option value="5" selected>5 km across</option><option value="10">10 km across</option></select>' +
      btn('run', high ? 'Find viewpoints' : 'Research this area', 'primary') +
      '<div id="results"></div>' +
      (high
        ? '<hr><small>Visitor directory · UK</small>' +
          directory.map((x, i) => item('visit' + i, x.name, x.info)).join('')
        : '<p>' +
          ext(
            'https://github.com/vibecodrr/DecayIndex/releases/latest/download/DecayIndex-UK-Windows-x64.zip',
            'Windows Deep scan',
          ) +
          ' · separate desktop key</p>'),
  )
  directory.forEach((x, i) =>
    on('visit' + i, () => {
      map.setView([x.lat, x.lon], 16)
      marker(x, () => view(x))
      view(x)
    }),
  )
  function view(x) {
    focus(x)
    popup(
      x.name,
      '<p>' +
        esc(x.info || x.reasons?.join(' · ')) +
        '</p>' +
        (x.evidence || [])
          .map(
            (e) =>
              '<div class="card">' +
              esc(e.text) +
              ' ' +
              ext(e.url, e.title || 'Source') +
              '</div>',
          )
          .join('') +
        (x.url ? ext(x.url, 'Visitor information or map record') : '') +
        '<p>' +
        ext(
          'https://www.google.co.uk/search?q=' +
            encodeURIComponent(
              (x.name || '') +
                ' ' +
                (x.locality || '') +
                ' UK ' +
                (high ? 'visitor access' : 'history redevelopment reopened'),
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
  on('run', async () => {
    const n = ++sequence
    const c = map.getCenter(),
      r = $('results')
    $('run').disabled = true
    r.innerHTML = '<div class="busy"></div><p>Checking public sources…</p>'
    try {
      const params = { lat: c.lat, lon: c.lng, km: +$('width').value }
      let d,
        coverage = ''
      try {
        d = await api(high ? 'heights' : 'find', params)
      } catch (e) {
        if (!high || !e.message.includes('Viewpoint data')) throw e
        r.innerHTML =
          '<div class="busy"></div><p>Checking OpenFreeMap viewpoints…</p>'
        const fallback = await window.viewpoints(params)
        d = fallback.rows
        coverage = fallback.partial
          ? ' · partial OpenFreeMap coverage'
          : ' · OpenFreeMap'
      }
      if (n !== sequence) return
      layer.clearLayers()
      const rows = high ? d : d.rows
      r.innerHTML =
        '<p>' +
        rows.length +
        ' mapped results' +
        coverage +
        (d.status
          ? ' · ' +
            d.status.filter((x) => !x.error).length +
            ' sources responded'
          : '') +
        '</p>' +
        (d.articles?.length
          ? '<details><summary>Local headlines · ' +
            d.articles.length +
            '</summary>' +
            d.articles
              .map((x) => '<p>' + ext(x.url, x.title) + '</p>')
              .join('') +
            '</details>'
          : '') +
        rows
          .map((x, i) => item('lead' + i, x.name, x.info || x.reasons?.[0]))
          .join('')
      rows.forEach((x, i) => {
        on('lead' + i, () => view(x))
        marker(x, () => view(x), high ? '#f3c577' : '#c3ef87')
      })
      if (rows.length)
        map.fitBounds(
          rows.map((x) => [x.lat, x.lon]),
          {
            paddingTopLeft: [innerWidth > 800 ? 418 : 22, 170],
            paddingBottomRight: [
              30,
              innerWidth > 800 ? 36 : innerHeight * 0.44,
            ],
            maxZoom: 16,
          },
        )
    } catch (e) {
      r.textContent = e.message
    } finally {
      if (n === sequence) $('run').disabled = false
    }
  })
}
async function forum() {
  const n = ++sequence,
    rows = await api('forum')
  if (n !== sequence) return
  panel(
    'forum',
    '<small class="accent">Members only</small><h2>Community forum</h2>' +
      btn('newPost', 'Start a discussion', 'primary') +
      '<p>Share trip reports, research and photography tips. Keep sensitive locations off the forum.</p>' +
      (rows
        .map((x, i) =>
          item(
            'post' + i,
            x.title,
            '@' +
              x.author +
              ' · ' +
              date(x.created) +
              ' · ' +
              x.replies +
              ' replies',
          ),
        )
        .join('') || '<div class="card">No discussions yet.</div>'),
  )
  rows.forEach((x, i) => on('post' + i, () => thread(x.id)))
  on('newPost', () => {
    popup(
      'Start a discussion',
      form(
        'compose',
        field('title', 'Title', 120) +
          field('body', 'Message', 5000, '', 'note'),
        'Publish',
      ),
    )
    submit('compose', async (p) => {
      const r = await api('post', p)
      $('modal').close()
      thread(r.id)
    })
  })
}
async function thread(id) {
  const n = ++sequence,
    rows = await api('thread', { id })
  if (n !== sequence) return
  if (!rows.length) return forum()
  panel(
    'forum',
    btn('topics', '← Discussions', 'plain') +
      '<h2>' +
      esc(rows[0].title) +
      '</h2>' +
      rows
        .map(
          (x, i) =>
            '<div class="card"><small>@' +
            esc(x.author) +
            ' · ' +
            date(x.created) +
            '</small><p>' +
            esc(x.body) +
            '</p>' +
            (x.author === user.who || user.admin
              ? btn('del' + i, 'Delete', 'danger plain')
              : '') +
            '</div>',
        )
        .join('') +
      form('answer', field('body', 'Reply', 5000, '', 'note'), 'Post reply'),
  )
  on('topics', forum)
  rows.forEach((x, i) =>
    on('del' + i, async () => {
      if (confirm(i ? 'Delete reply?' : 'Delete discussion and all replies?')) {
        await api('deletePost', { id: x.id })
        i ? thread(id) : forum()
      }
    }),
  )
  submit('answer', async (p) => {
    await api('post', { ...p, parent: id })
    thread(id)
  })
}
async function admin() {
  const n = ++sequence,
    d = await api('admin')
  if (n !== sequence) return
  panel(
    'admin',
    '<small class="accent">Owner only</small><h2>Admin panel</h2>' +
      form('issue', field('label', 'Invite label', 50), 'Create one-use code') +
      '<p>Expires after seven days. Share the code privately.</p>' +
      d.invites
        .map((x, i) =>
          item('rev' + i, 'Revoke · ' + x.label, 'Expires ' + date(x.expires)),
        )
        .join('') +
      '<hr><h3>Access requests</h3>' +
      (d.requests
        .map(
          (x, i) =>
            '<div class="card"><b>' +
            esc(x.name) +
            '</b><p>' +
            esc(x.note) +
            '</p><small>' +
            esc(x.state) +
            '</small><div class="row">' +
            btn('approve' + i, 'Approve') +
            btn('reject' + i, 'Decline') +
            '</div></div>',
        )
        .join('') || '<p>No pending requests</p>') +
      '<hr><h3>Members · ' +
      d.users.length +
      '</h3>' +
      d.users
        .map((x, i) =>
          x.id !== user.who
            ? item(
                'member' + i,
                '@' + x.id,
                x.blocked ? 'Restore access' : 'Suspend access',
              )
            : '',
        )
        .join(''),
  )
  submit('issue', async (p) => {
    const d = await api('issue', p)
    popup(
      'One-time invite',
      '<p>Copy this before closing.</p><div class="keys">' +
        esc(d.code) +
        '</div>' +
        btn('copy', 'Copy code', 'primary'),
    )
    on('copy', () => copy(d.code))
    admin()
  })
  d.invites.forEach((x, i) =>
    on('rev' + i, async () => {
      if (confirm('Revoke this code?')) {
        await api('revoke', { id: x.hash })
        admin()
      }
    }),
  )
  d.requests.forEach((x, i) => {
    for (const op of ['approve', 'reject'])
      on(op + i, async () => {
        await api('decision', {
          id: x.ticket,
          state: op === 'approve' ? 'approved' : 'declined',
        })
        admin()
      })
  })
  d.users.forEach((x, i) =>
    on('member' + i, async () => {
      if (confirm((x.blocked ? 'Restore' : 'Suspend') + ' @' + x.id + '?')) {
        await api('block', { name: x.id, blocked: !x.blocked })
        admin()
      }
    }),
  )
}
start().catch(() => auth())
