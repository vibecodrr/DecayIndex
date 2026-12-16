const $ = (id) => document.getElementById(id)
const esc = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const link = (url, title) =>
  /^https?:\/\//.test(url)
    ? '<a target="_blank" rel="noopener noreferrer" href="' +
      esc(url) +
      '">' +
      esc(title) +
      ' ↗</a>'
    : ''
const panel = $('panel')
const mobile = () => innerWidth <= 820
let keys = {},
  env = [],
  saved = JSON.parse(localStorage.sites || '[]'),
  data,
  mode = 'area',
  selection,
  first,
  run = 0,
  limit = 3,
  notice
const reports = new Map()
function toast(msg) {
  clearTimeout(notice)
  $('toast').hidden = false
  $('toast').textContent = msg
  notice = setTimeout(() => ($('toast').hidden = true), 5000)
}
async function api(path, params = {}) {
  const r = await fetch('/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...params,
      access: sessionKey,
      keys: path === 'research' ? keys : undefined,
    }),
  })
  const out = await r.json()
  if (r.status === 401) {
    location.reload()
    throw Error(out.error)
  }
  if (out.error) throw Error(out.error)
  return out
}
const enabled = (k) => !!keys[k] || env.includes(k)
for (const [id, text, url] of [
  ['gemini', 'Gemini · visual analysis', 'https://aistudio.google.com/apikey'],
  ['tavily', 'Tavily · web research', 'https://app.tavily.com/'],
  [
    'mapillary',
    'Mapillary · street imagery',
    'https://www.mapillary.com/developer',
  ],
]) {
  $('inputs').innerHTML +=
    '<div class="row"><b>' +
    text +
    '</b>' +
    link(url, 'Get key') +
    '</div><input type="password" autocomplete="off" id="' +
    id +
    '" placeholder="Optional">'
}
$('setup').onclick = () => {
  $('settings').showModal()
}
$('close').onclick = () => $('settings').close()
$('keys').onsubmit = (e) => {
  e.preventDefault()
  for (const k of ['gemini', 'mapillary', 'tavily']) keys[k] = $(k).value.trim()
  $('settings').close()
  if (mode === 'area') area()
  toast('Settings applied for this session')
}
const map = L.map('map', {
  zoomControl: false,
  minZoom: 6,
  maxZoom: 19,
  maxBounds: [
    [48, -10],
    [62, 4],
  ],
  maxBoundsViscosity: 1,
  preferCanvas: true,
}).setView([53.478, -2.222], 16)
map.attributionControl.setPrefix(false)
L.control.zoom({ position: mobile() ? 'topleft' : 'bottomright' }).addTo(map)
L.control.scale({ position: 'bottomright', imperial: false }).addTo(map)
const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution:
    '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
})
const aerial = L.tileLayer(
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  {
    maxNativeZoom: 18,
    attribution:
      'Imagery © Esri, Maxar, Earthstar Geographics, GIS User Community',
  },
).addTo(map)
map.attributionControl.addAttribution(
  'Buildings © OpenStreetMap contributors · OpenFreeMap',
)
let errors = 0
aerial.on('tileerror', () => {
  if (++errors === 5 && map.hasLayer(aerial)) {
    $('layer').click()
    toast('Imagery unavailable. Switched to street map.')
  }
})
$('layer').onclick = () => {
  const sat = map.hasLayer(aerial)
  map.removeLayer(sat ? aerial : osm)
  ;(sat ? osm : aerial).addTo(map)
  $('layer').textContent = sat ? '▱  Satellite' : '▱  Street map'
}
const markers = L.layerGroup().addTo(map)
const centre = () =>
  map.containerPointToLatLng([
    map.getSize().x / 2 + (mobile() ? 0 : 185),
    map.getSize().y / 2 + (mobile() ? 32 : 0),
  ])
function focus(ll, z) {
  const point = map
    .project(ll, z)
    .subtract([mobile() ? 0 : 185, mobile() ? 32 : 0])
  map.setView(map.unproject(point, z), z, { animate: false })
}
function select(bounds) {
  if (selection) selection.remove()
  selection = L.rectangle(bounds, {
    color: '#c1fa68',
    weight: 2,
    fillOpacity: 0.09,
    interactive: false,
    dashArray: '9 5',
  }).addTo(map)
  selection
    .bindTooltip(size() + ' km²', {
      permanent: true,
      direction: 'top',
      className: 'area',
    })
    .openTooltip(selection.getBounds().getNorthWest())
}
function size() {
  const b = selection.getBounds()
  return (
    (b.getNorthWest().distanceTo(b.getSouthWest()) *
      b.getNorthWest().distanceTo(b.getNorthEast())) /
    1e6
  ).toFixed(3)
}
let fixedSize = 500
map.on('dragend', () => {
  if (mode === 'area' && fixedSize) {
    select(centre().toBounds(fixedSize))
    area()
  }
})
function preset(m) {
  fixedSize = m
  const c = centre()
  const bounds = c.toBounds(m)
  const padding = {
    paddingTopLeft: [mobile() ? 15 : 400, 125],
    paddingBottomRight: [30, 55],
  }
  if (!map.getBounds().contains(bounds) || m > 500 || map.getZoom() < 14)
    map.fitBounds(bounds, { ...padding, maxZoom: 18, animate: false })
  select(bounds)
  area()
}
function render(html) {
  panel.innerHTML = html
  panel.scrollTop = 0
}
function change(next) {
  clearPreview()
  mode = next
  run++
  markers.clearLayers()
  $('explore').classList.toggle('active', next !== 'saved')
  $('saved').classList.toggle('active', next === 'saved')
  $('total').textContent = saved.length
  $('draw').classList.remove('active')
  $('map').style.cursor = ''
  first = null
  if (selection) {
    if (next === 'saved' || next === 'draw') selection.remove()
    else selection.addTo(map)
  }
}
function area() {
  change('area')
  const c = selection.getBounds().getCenter()
  render(
    '<label>◉ &nbsp; United Kingdom</label><h2>Scan an area</h2><p>Drag the map to move a preset square, or use Draw area to mark two corners.</p><div class="card"><div class="row" style="margin:0"><span class="mono">Selected area</span><b>' +
      size() +
      ' km²</b></div><p class="mono">' +
      c.lat.toFixed(5) +
      ', ' +
      c.lng.toFixed(5) +
      '</p></div><div class="row">' +
      [250, 500, 1000]
        .map(
          (m) =>
            '<button data-m="' +
            m +
            '" class="' +
            (Math.abs(size() - (m * m) / 1e6) < 0.002 ? 'active' : '') +
            '">' +
            (m === 1000 ? '1 km' : m + ' m') +
            '</button>',
        )
        .join('') +
      '</div><hr><label>Research mode</label><div class="row"><b>' +
      (enabled('gemini') ? 'AI + map signals' : 'Map scan') +
      '</b><button class="thin" id="configure">Add API keys</button></div>' +
      (enabled('gemini')
        ? '<p>Research up to <select id="limit">' +
          [1, 3, 5, 10]
            .map(
              (v) =>
                '<option ' +
                (v === limit ? 'selected' : '') +
                '>' +
                v +
                '</option>',
            )
            .join('') +
          '</select> top buildings per scan.</p>'
        : '<p>Optional AI reports use Gemini. You can also open individual buildings after scanning.</p>') +
      '<button class="primary" id="scan">Scan selected area &nbsp; →</button><p class="hint">Results are research leads only. Respect private property and never enter without permission.</p>',
  )
  panel
    .querySelectorAll('[data-m]')
    .forEach((b) => (b.onclick = () => preset(+b.dataset.m)))
  $('configure').onclick = () => $('setup').click()
  if ($('limit')) $('limit').onchange = (e) => (limit = +e.target.value)
  $('scan').onclick = scan
  $('scan').disabled = +size() > 4 || +size() <= 0
  if ($('scan').disabled) $('scan').textContent = 'Resize to 0.001–4 km²'
}
$('draw').onclick = () => {
  if (mode === 'draw') return area()
  change('draw')
  $('draw').classList.add('active')
  $('map').style.cursor = 'crosshair'
  render(
    '<label>Custom boundary</label><h2 id="guide">Click the first corner</h2><p>Select two opposite corners on UK land. Maximum 4 km².</p><button id="cancel">Cancel</button>',
  )
  $('cancel').onclick = area
}
let preview
function clearPreview() {
  if (preview) preview.remove()
  preview = null
}
map.on('mousemove', (e) => {
  if (first) {
    clearPreview()
    preview = L.rectangle([first, e.latlng], {
      color: '#c1fa68',
      weight: 1,
      interactive: false,
    }).addTo(map)
  }
})
map.on('click', (e) => {
  if (mode !== 'draw') return
  if (!first) {
    first = e.latlng
    $('guide').textContent = 'Click the opposite corner'
    return
  }
  clearPreview()
  fixedSize = null
  select([first, e.latlng])
  area()
})
$('search').onsubmit = async (e) => {
  e.preventDefault()
  const q = $('place').value.trim()
  if (!q) return
  $('hits').textContent = 'Searching…'
  try {
    const hits = await api('search', { q })
    $('hits').textContent = ''
    if (!hits.length) toast('No UK matches found')
    for (const p of hits) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = p.display_name
      b.onclick = () => {
        $('hits').textContent = ''
        $('place').value = p.display_name
        focus([+p.lat, +p.lon], 16)
        preset(500)
      }
      $('hits').append(b)
    }
  } catch (e) {
    $('hits').textContent = ''
    toast(e.message)
  }
}
document.addEventListener('click', (e) => {
  if (!$('search').contains(e.target)) $('hits').textContent = ''
})
function name(x) {
  if (x.id.startsWith('footprint/'))
    return 'Outline · ' + x.lat.toFixed(5) + ', ' + x.lon.toFixed(5)
  return esc(
    x.t.name ||
      [x.t['addr:housenumber'], x.t['addr:street']].filter(Boolean).join(' ') ||
      x.name,
  )
}
function summary(x) {
  const ai = reports.get(x.id)?.ai || x.ai
  return ai
    ? 'AI · ' + esc(ai.verdict)
    : esc(x.reasons[0] || 'No mapped indicator')
}
async function research(x, attachment) {
  const r = await api('research', { x, attachment })
  reports.set(x.id, r)
  if (reports.size > 35) reports.delete(reports.keys().next().value)
  if (r.ai) {
    x.ai = r.ai
    x.sources = r.links.map(({ title, url }) => ({ title, url }))
    if (saved.some((y) => y.id === x.id)) {
      saved = saved.map((y) => (y.id === x.id ? x : y))
      persist()
    }
  }
  return r
}
function loading(title, desc, stop) {
  render(
    '<label>DecayIndex / UK</label><h2>' +
      title +
      '</h2><div class="busy"></div><p>' +
      desc +
      '</p><button id="cancel">Stop</button>',
  )
  $('cancel').onclick = stop
}
async function scan() {
  if (+size() > 4 || +size() <= 0)
    return toast('Choose between 0.001 and 4 km²')
  change('scan')
  data = undefined
  const token = run,
    b = selection.getBounds()
  loading(
    'Scanning buildings',
    'Checking OpenStreetMap for signs of vacancy, disuse and active use…',
    area,
  )
  try {
    const found = await api('scan', {
      bounds: [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(
        (v) => +v.toFixed(7),
      ),
    })
    if (token !== run) return
    data = found
    if (enabled('gemini') && !found.footprints) {
      const top = found.rows.slice(0, limit)
      found.reviewed = 0
      for (const x of top) {
        loading(
          'Researching ' + (found.reviewed + 1) + ' of ' + top.length,
          name(x) +
            ' · Checking images, mapping history and available web sources.',
          () => list(false),
        )
        const r = await research(x)
        if (token !== run) return
        if (!r.ai) {
          found.issue = r.notes.join(' · ')
          break
        }
        found.reviewed++
      }
    }
    list(false)
  } catch (e) {
    if (token === run) {
      if (data === undefined) {
        render(
          '<label>Scan paused</label><h2>Couldn’t finish this scan</h2><p>' +
            esc(e.message) +
            '</p><button id="retry" class="primary">Try again</button><div class="row"><button id="shrink">Use 250 m</button><button id="edit">Edit area</button></div>',
        )
        $('retry').onclick = scan
        $('edit').onclick = area
        $('shrink').onclick = () => {
          focus(selection.getBounds().getCenter(), 17)
          preset(250)
        }
      } else {
        list(false)
        toast(e.message)
      }
    }
  }
}
function list(book) {
  change(book ? 'saved' : 'results')
  const rows = book ? saved : data.rows
  render(
    '<button class="thin" id="back">← &nbsp; New scan</button><h2>' +
      (book ? 'Saved buildings' : 'Scan results') +
      '</h2>' +
      (book
        ? '<p>Saved on this device.</p>'
        : '<div class="row"><b>' +
          data.count +
          ' buildings</b><label>' +
          size() +
          ' km²</label></div><p>' +
          '<b>' +
          esc(data.source) +
          '</b> · ' +
          (data.partial ? 'Some tiles are missing. ' : '') +
          (data.footprints
            ? 'Outlines only. No condition tags or edit history. Choose a pin to research it. '
            : '') +
          (data.limited
            ? 'Fallback coverage excludes complex buildings. '
            : '') +
          (data.truncated ? 'Partial scan. ' : '') +
          (data.count > 500 ? 'Showing the top 500. ' : '') +
          (data.footprints ? '' : 'Ranked by map signals, not probability. ') +
          (data.reviewed != null
            ? data.reviewed + ' AI reports completed.'
            : '') +
          '</p>' +
          (data.issue
            ? '<p class="warning">' + esc(data.issue) + '</p>'
            : '')) +
      (rows.length
        ? '<input id="filter" class="card" placeholder="Filter by name, type or signal"><div class="row" id="filters"><button class="active" data-filter="all">All</button><button data-filter="signals">Signals</button><button data-filter="ai">AI reports</button></div><div id="rows"></div>'
        : '<p>' +
          (book
            ? 'Save a building from its report to revisit it here.'
            : 'No buildings found here. Try another area.') +
          '</p>'),
  )
  $('back').onclick = () => preset(500)
  if (!rows.length) return
  if (!book) {
    map.fitBounds(selection.getBounds(), {
      paddingTopLeft: [mobile() ? 18 : 398, 100],
      paddingBottomRight: [30, 55],
      maxZoom: 18,
      animate: false,
    })
  }
  if (book)
    map.fitBounds(
      rows.map((x) => [x.lat, x.lon]),
      {
        maxZoom: 17,
        paddingTopLeft: [mobile() ? 20 : 390, 100],
        paddingBottomRight: [25, 30],
      },
    )
  let filter = 'all'
  $('filters').onclick = (e) => {
    const target = e.target.closest('button')
    if (!target) return
    filter = target.dataset.filter
    for (const b of $('filters').children)
      b.classList.toggle('active', b === target)
    paint()
  }
  function paint() {
    markers.clearLayers()
    const q = $('filter').value.toLowerCase()
    const filtered = rows
      .filter(
        (x) =>
          filter === 'all' ||
          (filter === 'signals'
            ? x.score > 0
            : !!x.ai || reports.get(x.id)?.ai),
      )
      .filter((x) =>
        [name(x), x.t.building, summary(x), ...x.reasons]
          .join(' ')
          .toLowerCase()
          .includes(q),
      )
    $('rows').innerHTML =
      filtered
        .map(
          (x, i) =>
            '<button class="result" data-i="' +
            i +
            '"><i>›</i>' +
            name(x) +
            '<span>' +
            summary(x) +
            ' · ' +
            esc(
              x.t.building === 'yes' ? 'building' : x.t.building || 'former',
            ) +
            '</span></button>',
        )
        .join('') || '<p>No matches</p>'
    $('rows').onclick = (e) => {
      const b = e.target.closest('button')
      if (b) detail(filtered[b.dataset.i], book)
    }
    for (const x of [...filtered].reverse()) pin(x, () => detail(x, book))
  }
  $('filter').oninput = paint
  paint()
}
function pin(x, click) {
  return L.circleMarker([x.lat, x.lon], {
    radius: x.score > 0 || x.ai ? 8 : 5,
    color: '#161b1c',
    weight: 1.5,
    fillColor: x.ai ? '#85dcff' : x.score > 0 ? '#c1fa68' : '#f3f3ea',
    fillOpacity: 0.95,
  })
    .addTo(markers)
    .bindTooltip(name(x))
    .on('click', click)
}
function persist() {
  localStorage.sites = JSON.stringify(saved)
  $('total').textContent = saved.length
}
function detail(x, book) {
  change(book ? 'saved' : 'detail')
  focus([x.lat, x.lon], 18)
  pin(x, () => {})
  const r = reports.get(x.id),
    ai = r?.ai || x.ai,
    has = saved.some((y) => y.id === x.id)
  render(
    '<button class="thin" id="back">← &nbsp; Back to list</button><h2>' +
      name(x) +
      '</h2><div class="mono">' +
      x.lat.toFixed(5) +
      ', ' +
      x.lon.toFixed(5) +
      '</div><div class="row"><button id="star">' +
      (has ? '★ Saved' : '☆ Save') +
      '</button><button id="review">' +
      (r ? 'Refresh' : 'Research') +
      ' ↗</button></div><div id="pending"></div><details><summary>Add your own aerial or exterior image</summary><p class="hint">Only use images you have permission to share with Gemini. Select a file, then run research.</p><input id="upload" type="file" accept="image/jpeg,image/png,image/webp"></details>' +
      (ai
        ? '<div class="card"><label>AI · ' +
          esc(ai.verdict) +
          '</label><p>' +
          esc(ai.summary) +
          '</p></div>'
        : '') +
      '<h3>Mapping evidence</h3><p>' +
      esc(x.reasons.join(' · ') || 'No explicit signs of disuse mapped.') +
      '</p>' +
      (x.id.startsWith('footprint/')
        ? link(
            'https://www.openstreetmap.org/#map=19/' + x.lat + '/' + x.lon,
            'View footprint location',
          )
        : link(
            'https://www.openstreetmap.org/' + x.id,
            'OpenStreetMap · ' + x.id,
          )) +
      link(
        'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' +
          x.lat +
          ',' +
          x.lon,
        'Check Street View manually',
      ) +
      (r
        ? '<p class="warning">' +
          esc(r.notes.join(' · ')) +
          '</p>' +
          r.photos
            .map(
              (p) =>
                '<img class="photo" alt="Research image" src="data:' +
                p.mimeType +
                ';base64,' +
                p.data +
                '">' +
                link(p.link, p.label),
            )
            .join('') +
          (r.edits.length
            ? '<h3>Map edit history</h3>' +
              r.edits
                .slice()
                .reverse()
                .map(([d, t]) => '<p><b>' + esc(d) + '</b> ' + esc(t) + '</p>')
                .join('')
            : '') +
          r.links.map((l, i) => link(l.url, i + 1 + '. ' + l.title)).join('')
        : (x.sources || [])
            .map((l, i) => link(l.url, i + 1 + '. ' + l.title))
            .join('') +
          '<p>Research retrieves available photos and history. Add API keys for AI and web search.</p>') +
      '<details><summary>All map tags</summary>' +
      Object.entries(x.t)
        .map(([k, v]) => '<p>' + esc(k) + ' · ' + esc(v) + '</p>')
        .join('') +
      '</details><p class="hint">Evidence can be outdated or unrelated. Never assume vacancy or permission to enter.</p>',
  )
  $('back').onclick = () => list(book)
  $('star').onclick = () => {
    saved = has ? saved.filter((y) => y.id !== x.id) : [x, ...saved]
    persist()
    detail(x, book)
  }
  $('review').onclick = async () => {
    const t = run
    $('review').disabled = true
    $('pending').innerHTML = '<div class="busy"></div><p>Checking sources…</p>'
    try {
      const file = $('upload').files[0]
      let attachment
      if (file) {
        if (!enabled('gemini'))
          throw Error('Add a Gemini key to analyse your image.')
        if (file.size > 16000000) throw Error('Choose an image under 16 MB')
        const img = await createImageBitmap(file)
        const scale = Math.min(1, 1280 / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = img.width * scale
        canvas.height = img.height * scale
        canvas
          .getContext('2d')
          .drawImage(img, 0, 0, canvas.width, canvas.height)
        img.close()
        attachment = canvas.toDataURL('image/jpeg', 0.85).split(',')[1]
      }
      await research(x, attachment)
      if (t === run) detail(x, book)
    } catch (e) {
      if (t === run) {
        detail(x, book)
        toast(e.message)
      }
    }
  }
}
$('saved').onclick = () => list(true)
$('explore').onclick = () => preset(500)
focus([53.479, -2.225], 16)
preset(500)
Promise.resolve(configured)
  .then((v) => {
    env = v
    for (const id of v) $(id).placeholder = 'Configured in .env'
    if (mode === 'area') area()
  })
  .catch((e) => toast(e.message))
