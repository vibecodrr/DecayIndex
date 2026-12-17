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
  mapEntries = [],
  timer,
  sequence = 0
function notify(s) {
  clearTimeout(timer)
  const root = $('modal').open ? $('modal') : document.body
  if (!$('toast')) {
    const t = document.createElement('div')
    t.id = 'toast'
    root.append(t)
  }
  root.append($('toast'))
  $('toast').textContent = s
  $('toast').hidden = false
  timer = setTimeout(() => {
    if ($('toast')) $('toast').hidden = true
  }, 4500)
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
      b =
        e.submitter ||
        f.querySelector('button.primary,button[type=submit],button:not([type])')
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
const icons = {
  maps: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15',
  finder: 'M10 4a7 7 0 1 0 .1 0M15 15l6 6',
  high: 'M2 20 10 5l4 8 3-5 6 12zM7 11l3 2 3-2',
  forum:
    'M21 14a4 4 0 0 1-4 4H9l-6 4V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4zM8 9h8m-8 4h5',
  people:
    'M9 4a4 4 0 1 0 .1 0M2 21v-2c0-6 14-6 14 0v2M16 4a4 4 0 0 1 0 8m2 3q4 1 4 6',
  admin: 'M12 2 3 6v5q1 8 9 11 8-3 9-11V6zM8 11l3 3 5-5',
  invite: 'M4 5h16v14H4zM4 6l8 6 8-6',
  edit: 'M16 4l4 4M3 21l5-1L21 7l-4-4L4 16z',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 1 0 .1 0',
  check: 'M4 12l5 5L20 6',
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
  '">' +
  (u.avatar
    ? '<img src="/media/' + u.avatar + '" alt="">'
    : esc((u.display || u.id).slice(0, 1).toUpperCase())) +
  '</span>'
const badge = (r) =>
  '<span class="badge" style="--tone:' +
  r.color +
  '">' +
  (r.id === 'verified' ? icon('check') : '') +
  esc(r.title) +
  '</span>'
function badges(u, ranks = user.ranks) {
  const ids = JSON.parse(u.badges || '[]')
  return (
    '<div class="badges">' +
    ranks
      .filter((r) => ids.includes(r.id))
      .map(badge)
      .join('') +
    '</div>'
  )
}
const handleName = (u) => esc(u.display || u.id)
function titlebar() {
  $('profile').innerHTML =
    avatar(user.me) + '<span>' + handleName(user.me) + '</span>'
  $('invites').innerHTML = icon('invite') + '<span>Invites</span>'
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
      salt: e.encode('DecayIndex/v6/' + name.trim().toLowerCase()),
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
let incoming = new URLSearchParams(location.hash.slice(1)).get('invite') || ''
if (incoming) {
  sessionStorage.incoming = incoming
  history.replaceState(null, '', location.pathname)
}
incoming = incoming || sessionStorage.incoming || ''
function auth(tab = incoming ? 'join' : 'login', message = '') {
  const login = tab === 'login',
    apply = tab === 'apply'
  $('auth').innerHTML =
    '<small class="eyebrow">' +
    icon('user') +
    ' ' +
    (login ? 'Member access' : apply ? 'Membership' : 'Invitation') +
    '</small><h2>' +
    (login ? 'Welcome back' : apply ? 'Request access' : 'Join DecayIndex') +
    '</h2><p>' +
    (message ||
      (login
        ? 'Sign in to your exploration community.'
        : apply
          ? 'Choose your login now. Once the owner approves you, sign in with these details.'
          : 'Your invitation gives you one place in the community.')) +
    '</p>' +
    form(
      'access',
      '<label for="username">Username</label><input id="username" required autocomplete="username" name="name" autocapitalize="none" pattern="[a-zA-Z0-9_\\-]{3,24}" placeholder="Your username" title="3–24 letters, numbers, hyphens or underscores"><label for="password">Password</label><div class="pass"><input id="password" type="password" required autocomplete="' +
        (login ? 'current' : 'new') +
        '-password" minlength="12" maxlength="128" name="password" placeholder="' +
        (login ? 'Your password' : 'At least 12 characters') +
        '"><button type="button" class="plain" id="show">Show</button></div>' +
        (apply
          ? field('note', 'Why would you like to join?', 600, '', 'note')
          : '') +
        (tab === 'join' && !incoming ? field('code', 'Access code', 64) : '') +
        '<p role="alert" id="error" hidden></p>',
      login ? 'Sign in   →' : apply ? 'Send request   →' : 'Accept invite   →',
    ) +
    (login
      ? '<div class="switch">New here? ' +
        btn('apply', 'Request access', 'plain') +
        '</div>' +
        btn(
          'join',
          incoming ? 'Accept invitation' : 'Use access code',
          'plain wide',
        )
      : btn('back', '← Back to sign in', 'plain wide'))
  on('show', () => {
    const p = $('password')
    p.type = p.type === 'password' ? 'text' : 'password'
    $('show').textContent = p.type === 'password' ? 'Show' : 'Hide'
  })
  on('apply', () => auth('apply'))
  on('back', () => auth('login'))
  on('join', () => auth('join'))
  submit('access', async (p) => {
    try {
      await api(tab, {
        name: p.name,
        proof: await proof(p.name, p.password),
        note: p.note,
        invite: p.code?.trim() || incoming,
      })
      if (apply) {
        auth('login', 'Request received. You can sign in here after approval.')
        $('username').value = p.name
        return
      }
      sessionStorage.removeItem('incoming')
      await start()
    } catch (e) {
      $('error').hidden = false
      $('error').textContent = e.message
    }
  })
}
async function invites() {
  const d = await api('home')
  user = d
  if (location.pathname !== '/invites') {
    const last = location.pathname
    go('/invites')
    $('modal').addEventListener(
      'close',
      () => {
        if (location.pathname === '/invites') history.replaceState({}, '', last)
      },
      { once: true },
    )
  }
  const info = d.invite,
    valid = info?.token && info.expires > Date.now()
  popup(
    'Invites & referrals',
    '<p>Joined through you · ' +
      d.referrals.length +
      '</p>' +
      d.referrals
        .map(
          (x) => '<button data-profile="' + x.id + '">@' + x.id + '</button>',
        )
        .join('') +
      '<div class="inviteArt">' +
      icon('invite') +
      '<b>' +
      (info?.used ? '0' : '1') +
      ' / 1</b></div><p>' +
      (info?.used
        ? 'Your invitation was accepted by @' +
          esc(info.used) +
          '. They now have one invitation to pass on.'
        : 'Invite one person you trust. When they join, they get one invitation of their own.') +
      '</p>' +
      (info?.used
        ? ''
        : valid
          ? '<input readonly aria-label="Invite link" id="link" value="' +
            location.origin +
            '/#invite=' +
            info.token +
            '"><p>Expires ' +
            date(info.expires) +
            '</p>' +
            btn('copy', 'Copy invite link', 'primary') +
            btn('cancelInvite', 'Cancel unused link', 'plain wide')
          : btn('generate', 'Create my invite link', 'primary')),
  )
  on('generate', async () => {
    await api('invite')
    invites()
  })
  on('cancelInvite', async () => {
    await api('cancelInvite')
    invites()
  })
  on('copy', async () => {
    const input = $('link')
    input.select()
    try {
      await navigator.clipboard.writeText(input.value)
      $('copy').textContent = 'Copied ✓'
    } catch {
      notify('Select and copy the link above')
    }
  })
}
function photoGrid(ids = []) {
  return ids.length
    ? '<div class="gallery g' +
        ids.length +
        '">' +
        ids
          .map(
            (id) =>
              '<button type="button" class="zoom" data-img="' +
              id +
              '"><img loading="lazy" alt="Member photograph" src="/media/' +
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
    viewer.innerHTML =
      '<img alt="Full photograph" src="/media/' +
      image.dataset.img +
      '">' +
      btn('dismiss', '×', 'plain')
    viewer.showModal()
    viewer.onclick = () => viewer.close()
  }
  const u = e.target.closest('[data-profile]')
  if (u) {
    $('modal').close()
    profile(u.dataset.profile)
  }
})
async function jpeg(file, limit) {
  if (
    !file ||
    file.size > 22000000 ||
    !['image/jpeg', 'image/webp', 'image/png', 'image/avif'].includes(file.type)
  )
    throw Error('Choose a JPEG, WebP, AVIF or PNG under 22 MB.')
  const im = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d')
    for (let max = limit; max >= 240; max = Math.floor(max * 0.8)) {
      const ratio = Math.min(1, max / Math.max(im.width, im.height))
      canvas.width = Math.max(1, Math.round(im.width * ratio))
      canvas.height = Math.max(1, Math.round(im.height))
      ctx.drawImage(im, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/jpeg', 0.83).split(',')[1]
      if (data.length < 355000) return data
    }
    throw Error('Choose a smaller photo.')
  } finally {
    im.close()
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
            (v.length === 48 ? '/media/' + v : 'data:image/jpeg;base64,' + v) +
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
      '<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" ' +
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

async function start() {
  user = await api('home')
  $('gate').hidden = true
  $('auth').replaceChildren()
  localStorage.removeItem('ticket')
  $('app').hidden = false
  if (!map) {
    map = L.map('map', {
      zoomControl: false,
      attributionControl: true,
    }).setView([53.479, -2.24], 13)
    map.attributionControl.setPrefix(false)
    const satellite = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        maxNativeZoom: 18,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      },
    ).addTo(map)
    let aerial = true
    const streets = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      },
    )
    on('basemap', () => {
      map.removeLayer(aerial ? satellite : streets)
      aerial = !aerial
      ;(aerial ? satellite : streets).addTo(map)
      $('basemap').textContent = aerial ? 'Streets' : 'Satellite'
      $('map').classList.toggle('streets', !aerial)
    })
    let here
    on('locate', () => {
      if (!navigator.geolocation)
        return notify('Location unavailable on this device')
      notify('Finding your location…')
      navigator.geolocation.getCurrentPosition(
        ({ coords: c }) => {
          if (here) here.remove()
          here = L.circleMarker([c.latitude, c.longitude], {
            radius: 8,
            color: '#fff',
            fillColor: '#438dff',
            fillOpacity: 1,
            interactive: false,
          }).addTo(map)
          map.flyTo(here.getLatLng(), 16, {
            duration: 0.95,
            animate: !reduced(),
          })
          notify('Location shown on this device')
        },
        () =>
          notify(
            'Location unavailable. Allow location in your device settings.',
          ),
        { timeout: 12000, maximumAge: 30000 },
      )
    })
    layer = L.layerGroup().addTo(map)
    map.on('click', (e) => {
      if (page === 'maps') previewPin(e.latlng)
    })
  }
  titlebar()
  on('invites', invites)
  $('nav').innerHTML = [
    ['maps', 'Maps'],
    ['finder', 'Finder'],
    ['high', 'High Points'],
    ['forum', 'Forum'],
    ['people', 'Members'],
    ...(user.admin ? [['admin', 'Admin']] : []),
  ]
    .map(
      ([k, v]) =>
        '<button type="button" id="' +
        k +
        '">' +
        icon(k) +
        '<span>' +
        esc(v) +
        '</span></button>',
    )
    .join('')
  for (const [k, v] of Object.entries({
    maps: () => maps(),
    finder: () => research(false),
    high: () => research(true),
    forum,
    people,
    admin: () => admin(),
    brand: () => maps(),
    profile: previewAccount,
  }))
    on(k, v)
  on('collapse', () => {
    const sheet = $('panel')
    if (!sheet.hidden && !reduced()) {
      const content = sheet.firstChild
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
        })
      $('collapse').textContent = 'Show panel'
      return
    }
    sheet.hidden = !sheet.hidden
    $('collapse').textContent = $('panel').hidden ? 'Show panel' : 'Full map'
  })
  $('search').querySelector('button').innerHTML = icon('finder')
  submit('search', async (p) => {
    $('hits').replaceChildren()
    const hits = await api('place', { query: p.q })
    $('hits').innerHTML = hits.map((x, i) => btn('place' + i, x.name)).join('')
    if (!hits.length) notify('No UK results')
    hits.forEach((x, i) =>
      on('place' + i, () => {
        $('search').elements.q.value = x.name
        map.setView([x.lat, x.lon], 15)
        $('hits').innerHTML = ''
        if (page === 'high' || page === 'finder') research(page === 'high')
      }),
    )
  })
  await route()
  const candidate = sessionStorage.getItem('candidate-' + user.who)
  if (candidate) {
    sessionStorage.removeItem('candidate-' + user.who)
    const x = JSON.parse(candidate)
    focus(x)
    editSpot(x)
  }
}
function panel(k, html, clear = true, path) {
  go(
    path ||
      '/' +
        ({ people: 'members', high: 'high-points', maps: 'maps/' + active }[
          k
        ] || k),
  )
  $('mapTools').hidden = !['maps', 'high', 'finder'].includes(k)
  $('panel').classList.remove('expanded')
  map.closePopup()
  page = k
  $('app').classList.toggle(
    'full',
    ['forum', 'profile', 'people', 'admin', 'places'].includes(k),
  )
  if (!document.querySelector('#app.full'))
    requestAnimationFrame(() => map.invalidateSize())
  sequence++
  if (clear) layer.clearLayers()
  $('cross').hidden = !(k === 'finder' || k === 'high')
  $('panel').hidden = false
  $('collapse').textContent = 'Full map'
  $('panel').classList.toggle('tall', ['forum', 'admin', 'profile'].includes(k))
  $('panel').innerHTML = '<div class="content">' + html + '</div>'
  if (!$('app').classList.contains('full')) {
    $('panel').insertAdjacentHTML(
      'afterbegin',
      '<button class="grip" type="button" id="grip" aria-label="Expand or shrink panel"></button>',
    )
    on('grip', () => $('panel').classList.toggle('expanded'))
    let y
    $('grip').ontouchstart = (e) => (y = e.touches[0].clientY)
    $('grip').ontouchend = (e) => {
      const dy = e.changedTouches[0].clientY - y
      if (Math.abs(dy) > 12) {
        e.preventDefault()
        $('panel').classList.toggle('expanded', dy < 0)
      }
    }
  }
  $('panel').scrollTop = 0
  if (!reduced())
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
              duration: 620,
              delay: Math.min(i * 42, 225),
              fill: 'backwards',
              easing: 'cubic-bezier(.2,.85,.25,1)',
            },
          )
      })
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
  on('close', () => {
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
function marker(x, fn, color = '#c3ef87') {
  const title = document.createElement('span')
  title.textContent = x.title || x.name
  return L.circleMarker([x.lat, x.lon], {
    bubblingMouseEvents: false,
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
  const target = map.unproject(
    map.project([x.lat, x.lon], 16).add(innerWidth > 820 ? [-186, 0] : [0, 54]),
    16,
  )
  map.flyTo(target, 16, { animate: !reduced(), duration: 0.78 })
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
  mapEntries = d.spots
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
      (m.description ? '<p>' + esc(m.description) + '</p>' : '') +
      (user.inbox.length
        ? btn('inbox', 'Map invitations · ' + user.inbox.length)
        : '') +
      '<div class="row"><h2>Spots · ' +
      d.spots.length +
      '</h2>' +
      (m.kind !== 'public'
        ? btn('manage', d.manage ? 'Manage' : 'Leave map', 'plain')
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
    if (x.photos?.length) {
      const image = new Image()
      image.src = '/media/' + x.photos[0]
      image.className = 'spotThumb'
      image.loading = 'lazy'
      $('spot' + i).prepend(image)
    }
    const open = () => placePage(x.id)
    on('spot' + i, open)
    return marker(x, open, x.risk ? riskColors[x.risk] : m.color)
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
        '<div id="riskPick"><label>Reported risk · public map</label><select name="risk">' +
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
      'Save spot',
    ) + (x.id ? btn('deleteSpot', 'Delete spot', 'danger wide') : ''),
  )
  const destination = $('save').elements.map
  const toggle = () =>
    ($('riskPick').hidden = (destination?.value || active) !== 'public')
  if (destination) destination.onchange = toggle
  toggle()
  const photos = picker('spotPhotos', x.photos || [])
  submit('save', async (p) => {
    const target = p.map || active
    if (
      target === 'public' &&
      !confirm(
        'Share these coordinates, notes and photos with every approved member?',
      )
    )
      return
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
    active = target
    await placePage(saved.id)
  })
  on('deleteSpot', async () => {
    if (confirm('Delete this pin?')) {
      await api('deleteSpot', { map: active, id: x.id })
      $('modal').close()
      maps(active, false)
    }
  })
}

function research(high) {
  const k = high ? 'high' : 'finder'
  panel(
    k,
    '<small class="accent">Around the crosshair</small><h2>' +
      (high ? 'High Points' : 'Spot finder') +
      '</h2><p>' +
      (high
        ? 'Explore mapped cranes, radio masts, communications towers and chimneys. Records can be outdated. Observe from public areas and never climb infrastructure.'
        : 'Compare local headlines, map tags, photographs and heritage records. Treat results as research leads and check current use.') +
      '</p><select aria-label="Search width" id="width"><option value="2">2 km across</option><option value="5" selected>5 km across</option><option value="10">10 km across</option></select>' +
      btn('run', high ? 'Find structures' : 'Research this area', 'primary') +
      '<div id="results"></div>' +
      (high
        ? ''
        : '<p>' +
          '<a class="lab" href="/lab/">Open research tools · Deep scan & Visual →</a></p>'),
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
        (x.url ? ext(x.url, 'Source record') : '') +
        '<p>' +
        ext(
          'https://www.google.co.uk/search?q=' +
            encodeURIComponent(
              (x.name || '') +
                ' ' +
                (x.locality || '') +
                ' UK ' +
                (high
                  ? 'industrial history'
                  : 'history redevelopment reopened'),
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
      const d = await api(high ? 'heights' : 'find', params),
        coverage =
          high && d.partial
            ? ' · Limited to Wikidata while OpenStreetMap is unavailable.'
            : ''
      if (n !== sequence) return
      layer.clearLayers()
      const rows = d.rows
      r.innerHTML =
        '<p>' +
        rows.length +
        (high && !rows.length
          ? ' structures found. Try a wider area.'
          : ' mapped results') +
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
const byline = (u) =>
  '<button class="byline" data-profile="' +
  esc(u.id) +
  '">' +
  avatar(u) +
  '<span><b>' +
  handleName(u) +
  '</b><small>@' +
  esc(u.id) +
  '</small></span>' +
  badges(u) +
  '</button>'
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
    titlebar()
  }
  user.ranks = d.ranks
  const images = [...d.posts, ...d.spots].flatMap((x) => x.photos)
  panel(
    'profile',
    '<div class="profilePage" style="--tint:' +
      u.accent +
      '"><div class="cover" ' +
      (u.cover ? 'style="background-image:url(/media/' + u.cover + ')"' : '') +
      '><div class="coverLabel">' +
      esc(u.region || 'United Kingdom') +
      '</div></div><div class="identity">' +
      avatar(u, 112) +
      '<div class="row tools">' +
      (own || user.owner ? btn('editProfile', 'Edit profile', '') : '') +
      (own
        ? btn('settings', 'Account', '')
        : btn(
            'follow',
            d.following ? 'Following' : 'Follow',
            d.following ? '' : 'primary fit',
          )) +
      '</div></div><div class="bio"><h2>' +
      handleName(u) +
      '</h2><div class="handle">@' +
      esc(u.id) +
      ' <span>·</span> Joined ' +
      date(u.created) +
      '</div>' +
      badges(u) +
      socials(u) +
      '<p>' +
      esc(
        u.bio ||
          (own
            ? 'Add a bio, a profile picture and a cover to make this space yours.'
            : ''),
      ) +
      '</p></div><div class="stats">' +
      metric(d.counts.spots, 'Public spots') +
      metric(d.counts.posts, 'Posts & replies') +
      metric(d.followers, 'Followers') +
      '</div><div id="subnav" class="tabs">' +
      btn('portfolio', 'Photos', 'active') +
      btn('activity', 'Posts', '') +
      btn('places', 'Spots', '') +
      '</div><div id="stream"></div></div>',
    true,
    '/profile/' + u.id,
  )
  const view = (id, html) => {
    document
      .querySelectorAll('#subnav button')
      .forEach((b) => b.classList.toggle('active', b.id === id))
    $('stream').innerHTML =
      html ||
      empty(
        'No public activity yet',
        'Photos from community spots and forum posts appear here. Private maps stay private.',
      )
  }
  on('portfolio', () => view('portfolio', photoGrid(images)))
  on('activity', () => {
    view(
      'activity',
      d.posts
        .map((x, i) =>
          item('entry' + i, x.title || 'Reply', x.body.slice(0, 170)),
        )
        .join(''),
    )
    d.posts.forEach((x, i) => on('entry' + i, () => thread(x.parent || x.id)))
  })
  on('places', () => {
    view(
      'places',
      d.spots
        .map((x, i) => item('entry' + i, x.title, date(x.updated)))
        .join(''),
    )
    d.spots.forEach((x, i) =>
      on('entry' + i, async () => {
        await maps('public', false)
        $('spot' + mapEntries.findIndex((s) => s.id === x.id))?.click()
      }),
    )
  })
  $('portfolio').click()
  on('settings', account)
  on('follow', async (e) => {
    e.currentTarget.disabled = true
    await api('follow', { name: u.id, on: !d.following })
    profile(u.id)
  })
  on('editProfile', () => editProfile(u, () => profile(u.id)))
}
function account() {
  popup(
    'My account',
    '<p>Signed in as @' +
      esc(user.who) +
      '</p>' +
      btn('inviteMe', 'My invitation', 'primary') +
      btn('change', 'Change password') +
      btn('logout', 'Sign out', 'wide danger') +
      '<footer><a href="mailto:support@decayindex.co.uk">support@decayindex.co.uk</a>' +
      ext('https://dcd.gg/decayindex', 'Discord') +
      ext('https://github.com/vibecodrr/DecayIndex', 'GitHub') +
      '<a href="/android.apk">Android ↓</a></footer>',
  )
  on('inviteMe', invites)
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
    location.replace('/login')
  })
}
function editProfile(u, back) {
  popup(
    'Edit @' + u.id,
    form(
      'update',
      '<div class="row choices"><div id="uploadAvatar"></div><div id="uploadCover"></div></div>' +
        field('display', 'Display name', 36, u.display || u.id) +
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
  submit('update', async (p) => {
    const a = face()[0] || '',
      b = cover()[0] || ''
    await api('updateProfile', {
      ...p,
      name: u.id,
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
  panel(
    'people',
    '<small class="eyebrow">Community</small><h2>Explorers</h2><input id="memberSearch" type="search" placeholder="Search members"><div class="tabs">' +
      btn('everyone', 'All members', 'active') +
      btn('following', 'Following · ' + d.following.length, '') +
      '</div><div class="memberGrid" id="directory"></div>',
  )
  let onlyFollowing = false
  const draw = () => {
    $('directory').innerHTML =
      d.users
        .filter((u) => !onlyFollowing || d.following.includes(u.id))
        .filter((u) =>
          (u.id + ' ' + u.display + ' ' + u.region)
            .toLowerCase()
            .includes($('memberSearch').value.trim().toLowerCase()),
        )
        .map(
          (u) =>
            '<button data-profile="' +
            u.id +
            '" class="memberCard" style="--tint:' +
            u.accent +
            '"><div class="miniCover" ' +
            (u.cover
              ? 'style="background-image:url(/media/' + u.cover + ')"'
              : '') +
            '></div>' +
            avatar(u, 66) +
            '<strong>' +
            handleName(u) +
            '</strong><p>@' +
            u.id +
            '</p>' +
            badges(u) +
            '</button>',
        )
        .join('') || '<p>No members found.</p>'
  }
  $('memberSearch').oninput = draw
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
function compose(parent = '') {
  popup(
    parent ? 'Reply' : 'Start a discussion',
    form(
      'compose',
      (parent ? '' : field('title', 'Title', 120)) +
        field('body', 'Message', 5000, '', 'note') +
        '<div id="uploadPost"></div>',
      'Publish',
    ),
  )
  const photos = picker('uploadPost')
  submit('compose', async (p) => {
    const r = await api('post', { ...p, parent, photos: photos() })
    $('modal').close()
    await thread(r.id)
    if (parent) $('panel').scrollTop = $('panel').scrollHeight
  })
}
const likeButton = (x) =>
  '<button type="button" class="like" data-like="' +
  x.id +
  '" aria-pressed="' +
  !!x.liked +
  '">' +
  (x.liked ? '♥' : '♡') +
  ' ' +
  x.likes +
  '</button>'
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-like]')
  if (!b) return
  b.disabled = true
  try {
    const x = await api('like', {
      id: b.dataset.like,
      on: b.getAttribute('aria-pressed') !== 'true',
    })
    b.textContent = (x.liked ? '♥ ' : '♡ ') + x.likes
    b.setAttribute('aria-pressed', !!x.liked)
  } finally {
    b.disabled = false
  }
})
async function forum() {
  const n = ++sequence,
    [rows, d] = await Promise.all([api('forum'), api('directory')])
  if (n !== sequence) return
  user.ranks = d.ranks
  panel(
    'forum',
    '<div class="row"><div><small class="eyebrow">Community</small><h2>Field notes</h2></div>' +
      btn('newPost', '＋ New post', 'primary fit') +
      '</div><input type="search" id="filterTopics" placeholder="Find a discussion"><div id="feed"></div>',
  )
  const draw = () => {
    $('feed').innerHTML =
      rows
        .map((x, i) =>
          (x.title + ' ' + x.body + ' ' + x.author)
            .toLowerCase()
            .includes($('filterTopics').value.toLowerCase())
            ? '<article>' +
              byline(author(d.users, x.author)) +
              '<small>' +
              date(x.created) +
              '</small><h3>' +
              esc(x.title) +
              '</h3><p>' +
              esc(x.body.slice(0, 340)) +
              '</p>' +
              photoGrid(x.photos) +
              likeButton(x) +
              btn(
                'post' + i,
                x.replies + ' replies · Open discussion →',
                'plain',
              ) +
              '</article>'
            : '',
        )
        .join('') ||
      empty(
        'No posts here yet',
        'Start a discussion or share your first photo.',
      )
    rows.forEach((x, i) => on('post' + i, () => thread(x.id)))
  }
  $('filterTopics').oninput = draw
  draw()
  on('newPost', () => compose())
}
async function thread(id) {
  const n = ++sequence,
    [rows, d] = await Promise.all([api('thread', { id }), api('directory')])
  if (n !== sequence) return
  if (!rows.length) return forum()
  user.ranks = d.ranks
  panel(
    'forum',
    '<div class="row">' +
      btn('topics', '← Forum', 'plain') +
      btn('reply', 'Reply', 'primary fit') +
      '</div><h2>' +
      esc(rows[0].title) +
      '</h2>' +
      rows
        .map(
          (x, i) =>
            '<article>' +
            byline(author(d.users, x.author)) +
            '<small>' +
            date(x.created) +
            '</small><p>' +
            esc(x.body) +
            '</p>' +
            photoGrid(x.photos) +
            likeButton(x) +
            (x.author === user.who || user.admin
              ? btn('del' + i, 'Delete', 'danger plain')
              : '') +
            '</article>',
        )
        .join('') +
      btn('answer', 'Write a reply', 'primary'),
    true,
    '/forum/' + id,
  )
  on('reply', () => compose(id))
  on('answer', () => compose(id))
  on('topics', forum)
  rows.forEach((x, i) =>
    on('del' + i, async () => {
      if (confirm(i ? 'Delete reply?' : 'Delete discussion and all replies?')) {
        await api('deletePost', { id: x.id })
        i ? thread(id) : forum()
      }
    }),
  )
}
async function admin(section = 'queue') {
  const n = ++sequence,
    d = await api('admin')
  if (n !== sequence) return
  user.ranks = d.ranks
  const pending = d.requests.filter((r) => r.state === 'pending')
  panel(
    'admin',
    '<div class="row"><div><small class="eyebrow">Owner workspace</small><h2>Administration</h2></div>' +
      btn('refresh', 'Refresh', '') +
      '</div><div class="stats">' +
      metric(d.users.length, 'Accounts') +
      metric(pending.length, 'Pending') +
      metric(d.users.filter((u) => u.blocked).length, 'Suspended') +
      '</div><div class="tabs">' +
      [
        ['queue', 'Requests'],
        ['members', 'Members'],
        ...(user.owner
          ? [
              ['ranks', 'Ranks'],
              ['codes', 'Codes'],
            ]
          : []),
      ]
        .map(([id, title]) => btn(id, title, id === section ? 'active' : ''))
        .join('') +
      '</div><div id="adminBody"></div>',
    true,
    '/admin/' + section,
  )
  on('refresh', () => admin(section))
  for (const id of ['queue', 'members', 'ranks', 'codes'])
    on(id, () => admin(id))
  const run = async (action, p) => {
    await api(action, p)
    $('modal').close()
    await admin(section)
    notify('Changes saved')
  }
  const box = $('adminBody')
  if (section === 'codes') {
    box.innerHTML =
      btn('issue', 'Generate access code', 'primary') +
      '<p>Each code admits one person. No limit on total codes. Revoke unused codes below.</p>' +
      d.codes
        .map(
          (x, i) =>
            '<article><input readonly value="' +
            x.token +
            '"><div class="row">' +
            btn('copy' + i, 'Copy code') +
            btn('url' + i, 'Copy link') +
            btn('cancel' + i, 'Revoke', 'danger') +
            '</div></article>',
        )
        .join('')
    on('issue', () => run('issue', {}))
    d.codes.forEach((x, i) => {
      on('copy' + i, () => copyText(x.token))
      on('url' + i, () => copyText(location.origin + '/#invite=' + x.token))
      on('cancel' + i, () => run('cancelCode', { token: x.token }))
    })
  } else if (section === 'queue') {
    box.innerHTML =
      d.requests
        .map(
          (x, i) =>
            '<article><div class="row"><strong>@' +
            esc(x.id) +
            '</strong><small>' +
            esc(x.state) +
            ' · ' +
            date(x.created) +
            '</small></div><p>' +
            esc(x.note) +
            '</p><div class="row">' +
            btn('approve' + i, 'Approve', 'primary') +
            (x.state === 'pending'
              ? btn('reject' + i, 'Decline', 'wide danger')
              : '') +
            '</div></article>',
        )
        .join('') ||
      empty('All caught up', 'New access requests will appear here.')
    d.requests.forEach((x, i) => {
      for (const k of ['approve', 'reject'])
        on(k + i, async (e) => {
          const button = e.currentTarget
          button.disabled = true
          try {
            await run('decision', {
              name: x.id,
              created: x.created,
              state: k === 'approve' ? 'approved' : 'declined',
            })
          } finally {
            button.disabled = false
          }
        })
    })
  } else if (section === 'members') {
    box.innerHTML =
      '<input id="lookup" placeholder="Find a member"><div id="accounts"></div>'
    function draw() {
      $('accounts').innerHTML = d.users
        .map((u, i) =>
          (u.id + ' ' + u.display)
            .toLowerCase()
            .includes($('lookup').value.toLowerCase())
            ? '<article>' +
              byline(u) +
              '<div class="row"><small>' +
              (u.blocked ? 'Suspended' : 'Active') +
              ' · ' +
              u.spots +
              ' spots · ' +
              u.posts +
              ' posts</small>' +
              btn('manage' + i, 'Manage', '') +
              '</div></article>'
            : '',
        )
        .join('')
      d.users.forEach((u, i) => on('manage' + i, () => manage(u)))
    }
    $('lookup').oninput = draw
    draw()
    function manage(u) {
      const own = u.id === user.who
      popup(
        '@' + u.id,
        '<div class="stats">' +
          metric(u.maps, 'Maps') +
          metric(u.spots, 'Spots') +
          metric(u.sessions, 'Sessions') +
          '</div><p>Joined ' +
          date(u.created) +
          '<br>Last active ' +
          (u.seen ? new Date(u.seen).toLocaleString('en-GB') : 'Never') +
          '<br>Joined via ' +
          esc(u.sponsor || 'Owner') +
          '<br>Invitation ' +
          esc(
            u.invited
              ? 'accepted by @' + u.invited
              : u.expires > Date.now()
                ? 'active'
                : 'available',
          ) +
          '</p>' +
          (!user.owner
            ? '<p>Only the owner can change profiles and permissions.</p>'
            : (!own
                ? btn(
                    'staff',
                    u.staff ? 'Remove site admin' : 'Make site admin',
                  )
                : '') +
              btn('editUser', 'Edit profile') +
              form(
                'assign',
                '<small>Ranks</small><div class="rankGrid">' +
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
                'Save ranks',
              ) +
              (u.expires > Date.now()
                ? btn('revoke', 'Cancel active invitation')
                : '') +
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
      on('staff', () => {
        if (confirm('Change site admin permissions for @' + u.id + '?'))
          run('staff', { name: u.id, enabled: !u.staff })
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
      on('expire', () => run('expire', { name: u.id }))
      on('revoke', () => run('revokeInvite', { name: u.id }))
      on('suspend', () => {
        if (confirm('Change access for @' + u.id + '?'))
          run('block', { name: u.id, blocked: !u.blocked })
      })
    }
  } else {
    box.innerHTML =
      '<p>Ranks appear on profiles and posts. Ranks are separate from site admin permissions.</p>' +
      btn('createRank', '＋ Create rank', 'primary') +
      d.ranks
        .map(
          (r, i) =>
            '<div class="row card rankItem">' +
            badge(r) +
            (r.fixed
              ? '<small>Built in</small>'
              : btn('editRank' + i, 'Edit', 'plain')) +
            '</div>',
        )
        .join('')
    function edit(r = {}) {
      popup(
        'Custom rank',
        form(
          'rank',
          field('title', 'Name', 24, r.title || '') +
            '<label>Badge colour</label><input type="color" name="color" value="' +
            (r.color || '#95d6ff') +
            '">',
          'Save rank',
        ) + (r.id ? btn('removeRank', 'Delete rank', 'danger wide') : ''),
      )
      submit('rank', (p) => run('rank', { id: r.id, ...p }))
      on('removeRank', () => {
        if (confirm('Remove this rank from all members?'))
          run('removeRank', { id: r.id })
      })
    }
    on('createRank', () => edit())
    d.ranks.forEach((r, i) => on('editRank' + i, () => edit(r)))
  }
}

if (
  matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches
) {
  let frame, event
  document.addEventListener(
    'pointermove',
    (e) => {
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
  return matchMedia('(prefers-reduced-motion: reduce)').matches
}
function go(path) {
  if (location.pathname !== path)
    history[
      location.pathname === '/' || location.pathname === '/login'
        ? 'replaceState'
        : 'pushState'
    ]({}, '', path)
}
async function route() {
  $('modal').close()
  $('viewer').close()
  const [, k, id] = location.pathname.split('/')
  if (k === 'profile') return profile(id || user.who)
  if (k === 'places' && id) return placePage(id)
  if (k === 'forum') return id ? thread(id) : forum()
  if (k === 'members') return people()
  if (k === 'admin' && user.admin)
    return admin(
      (user.owner ? ['members', 'ranks', 'codes'] : ['members']).includes(id)
        ? id
        : 'queue',
    )
  if (k === 'finder' || k === 'high-points')
    return research(k === 'high-points')
  await maps(k === 'maps' && id ? id : active)
  if (k === 'invites') invites()
}
window.addEventListener('popstate', () => {
  if (user) route().catch(() => maps('public'))
})
async function boot() {
  if (location.pathname === '/') history.replaceState({}, '', '/login')
  if (incoming) return auth()
  let d
  try {
    d = await api('home')
  } catch {
    history.replaceState({}, '', '/login')
    return auth()
  }
  if (location.pathname !== '/login')
    return start().catch((e) => {
      notify(e.message)
      maps('public')
    })
  $('auth').innerHTML =
    '<small>WELCOME BACK</small><h2>Quick Log In</h2><div class="row card">' +
    avatar(d.me, 58) +
    '<div><b>' +
    handleName(d.me) +
    '</b><p>@' +
    d.who +
    '</p></div></div>' +
    btn('quick', 'Continue as @' + d.who, 'primary') +
    btn('switchUser', 'Switch account', 'wide plain')
  on('quick', () => start())
  on('switchUser', async () => {
    await api('logout')
    sessionStorage.clear()
    auth('login')
  })
}
function previewAccount() {
  const u = user.me
  popup(
    '@' + u.id,
    '<div class="miniCover" ' +
      (u.cover ? 'style="background-image:url(/media/' + u.cover + ')"' : '') +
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
      btn('accountSettings', 'Account settings'),
  )
  on('openProfile', () => {
    $('modal').close()
    profile()
  })
  on('accountSettings', account)
}
function previewPin(p) {
  const x = { lat: p.lat, lon: p.lng },
    div = document.createElement('div')
  div.innerHTML =
    '<b>New pin</b><p>' +
    x.lat.toFixed(5) +
    ', ' +
    x.lon.toFixed(5) +
    '</p>' +
    btn('confirmPin', 'Add details', 'primary')
  L.popup({
    autoPanPaddingTopLeft: [innerWidth > 820 ? 420 : 15, 145],
    autoPanPaddingBottomRight: [16, innerWidth > 820 ? 24 : innerHeight * 0.34],
  })
    .setLatLng(p)
    .setContent(div)
    .openOn(map)
  div.querySelector('button').onclick = () => {
    map.closePopup()
    editSpot(x)
  }
}
async function placePage(id) {
  const n = ++sequence,
    d = await api('placePage', { id })
  if (n !== sequence) return
  const x = d.spot
  active = x.map
  const risk =
    x.map !== 'public'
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
        '</div><small>Member assessment only. Conditions and access can change.</small></div>'
  panel(
    'places',
    '<div class="row">' +
      btn('backMap', '← Show on map', 'plain') +
      btn('copySpot', 'Copy pin', 'plain') +
      '</div><h2>' +
      esc(x.title) +
      '</h2><button data-profile="' +
      x.author +
      '">@' +
      x.author +
      '</button> · ' +
      date(x.updated) +
      '<p>' +
      x.lat.toFixed(5) +
      ', ' +
      x.lon.toFixed(5) +
      '</p>' +
      photoGrid(x.photos) +
      '<p>' +
      esc(x.note) +
      '</p>' +
      risk +
      (x.map !== 'public' || x.author === user.who || user.admin
        ? btn('edit', 'Edit spot')
        : '') +
      '<h3>Field notes · ' +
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
            '<article><button data-profile="' +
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
  const photos = picker('commentPhotos')
  submit('comment', async (p) => {
    await api('comment', { ...p, id, photos: photos() })
    await placePage(id)
    $('comment').nextElementSibling?.scrollIntoView({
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
    focus(x)
  })
  on('edit', () => editSpot(x))
  on('copySpot', () => editSpot({ ...x, id: null, photos: [] }))
}
boot()
