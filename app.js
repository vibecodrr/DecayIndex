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
const reports = new Map(),
  pending = new Map()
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
      keys:
        path === 'research'
          ? keys
          : path === 'discover'
            ? { tavily: keys.tavily }
            : undefined,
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
let discovery = true,
  fixedSize = 10000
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
  map.fitBounds(bounds, { ...padding, maxZoom: 18, animate: false })
  select(bounds)
  area()
}
function render(html) {
  panel.innerHTML = html
  panel.scrollTop = 0
}
function change(next) {
  if (data && ['area', 'scan', 'draw'].includes(next)) data.stopped = true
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

  render(
    '<label>United Kingdom</label><h2>Find a site</h2>' +
      '<div class="row"><button id="leads" class="' +
      (discovery ? 'active' : '') +
      '">Discover</button><button id="local" class="' +
      (!discovery ? 'active' : '') +
      '">All buildings</button></div>' +
      '<p>' +
      (discovery
        ? 'Find reports of disuse, local records and street photos across town.'
        : 'Inspect individual building footprints in a smaller area.') +
      '</p>' +
      '<div class="row"><label>Search width</label><span class="mono">' +
      Number(size()).toFixed(2) +
      ' km²</span></div>' +
      '<div class="row">' +
      (discovery ? [2000, 5000, 10000, 15000] : [250, 500, 1000])
        .map(
          (m) =>
            '<button data-m="' +
            m +
            '" class="' +
            (fixedSize === m ? 'active' : '') +
            '">' +
            (m >= 1000 ? m / 1000 + ' km' : m + ' m') +
            '</button>',
        )
        .join('') +
      '</div>' +
      '<p class="hint">Drag the map to move the square or draw a custom area.</p><hr>' +
      '<div class="row"><label>Evidence</label><button class="thin" id="configure">API keys ↗</button></div>' +
      '<p class="hint">' +
      (discovery
        ? 'Public records & photos' + (enabled('tavily') ? ' · Web search' : '')
        : 'OpenStreetMap') +
      (enabled('mapillary') ? ' · Mapillary' : '') +
      '</p>' +
      (discovery || enabled('gemini')
        ? '<p>Check <select id="limit">' +
          [0, 1, 3, 5, 10]
            .map(
              (v) =>
                '<option ' +
                (v === limit ? 'selected' : '') +
                '>' +
                v +
                '</option>',
            )
            .join('') +
          '</select> leads for photos' +
          (enabled('gemini') ? ' and AI review' : '') +
          '.</p>'
        : '') +
      (!enabled('gemini') && discovery
        ? '<p class="hint">Add Gemini to analyse signs of disuse in photos. Add Tavily to search the wider web.</p>'
        : '') +
      '<button class="primary" id="scan">' +
      (discovery ? 'Find leads' : 'Scan buildings') +
      ' &nbsp; →</button><p class="hint">Check current use. Never enter without permission.</p>',
  )
  panel
    .querySelectorAll('[data-m]')
    .forEach((b) => (b.onclick = () => preset(+b.dataset.m)))
  $('configure').onclick = () => $('setup').click()
  $('leads').onclick = () => {
    discovery = true
    preset(10000)
  }
  $('local').onclick = () => {
    discovery = false
    preset(500)
  }
  if ($('limit')) $('limit').onchange = (e) => (limit = +e.target.value)
  $('scan').onclick = scan
  $('scan').disabled = +size() > (discovery ? 226 : 4) || +size() <= 0
  if ($('scan').disabled) $('scan').textContent = 'Choose a smaller preset'
}
$('draw').onclick = () => {
  if (mode === 'draw') return area()
  change('draw')
  $('draw').classList.add('active')
  $('map').style.cursor = 'crosshair'
  render(
    '<label>Custom boundary</label><h2 id="guide">Click the first corner</h2><p>Select two opposite corners on UK land. Maximum ' +
      (discovery ? '15 km across' : '4 km²') +
      '.</p><button id="cancel">Cancel</button>',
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
        preset(discovery ? 10000 : 500)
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
function research(x, attachment) {
  if (!pending.has(x.id)) {
    const job = fetchReport(x, attachment).finally(() => pending.delete(x.id))
    pending.set(x.id, job)
  }
  return pending.get(x.id)
}
async function fetchReport(x, attachment) {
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
  if (+size() > (discovery ? 226 : 4) || +size() <= 0)
    return toast('Choose between 0.001 and 4 km²')
  change('scan')
  data = undefined
  const token = run,
    b = selection.getBounds()
  loading(
    discovery ? 'Searching local sources' : 'Scanning buildings',
    discovery
      ? 'Checking geotagged photos, articles, heritage records and disuse tags. Nearby duplicates will be grouped.'
      : 'Checking mapped buildings…',
    area,
  )
  try {
    const found = await api(discovery ? 'discover' : 'scan', {
      bounds: [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(
        (v) => +v.toFixed(7),
      ),
    })
    if (token !== run) return
    data = found
    const top = found.rows
      .filter((x) => x.score > 0 && (!found.discovery || x.score > 15))
      .slice(0, limit)
    if (
      (found.discovery || enabled('gemini')) &&
      !found.footprints &&
      top.length
    ) {
      found.checks = { total: top.length, done: 0, photos: 0, ai: 0 }
      list(false)
      for (const x of top) {
        if (data !== found || found.stopped) break
        try {
          const r = await research(x)
          if (r.photos.some((p) => !p.label.startsWith('Sentinel')))
            found.checks.photos++
          if (r.ai) found.checks.ai++
          if (enabled('gemini') && !r.ai) {
            found.issue =
              r.notes.find((n) => n.startsWith('AI')) || 'AI unavailable'
            found.stopped = true
          }
        } catch (e) {
          found.issue = e.message
        }
        found.checks.done++
        if (data === found && mode === 'results' && $('filter')) {
          $('progress').innerHTML = progress()
          $('filter').dispatchEvent(new Event('input'))
        }
      }
      return
    }
    list(false)
  } catch (e) {
    if (token === run) {
      if (data === undefined) {
        render(
          '<label>Scan paused</label><h2>Couldn’t finish this scan</h2><p>' +
            esc(e.message) +
            '</p><button id="retry" class="primary">Try again</button><div class="row"><button id="shrink">Change size</button><button id="edit">Edit area</button></div>',
        )
        $('retry').onclick = scan
        $('edit').onclick = area
        $('shrink').onclick = () => {
          focus(selection.getBounds().getCenter(), 17)
          preset(discovery ? 5000 : 250)
        }
      } else {
        list(false)
        toast(e.message)
      }
    }
  }
}
function progress() {
  const c = data.checks
  if (!c) return ''
  const active = !data.stopped && c.done < c.total
  return (
    (active ? '<div class="busy"></div>' : '') +
    '<p class="hint">' +
    c.done +
    '/' +
    c.total +
    ' checked · ' +
    c.photos +
    ' with photos · ' +
    c.ai +
    ' AI reports</p>' +
    (active ? '<button class="thin">Stop checks</button>' : '') +
    (data.issue ? '<p class="warning">' + esc(data.issue) + '</p>' : '')
  )
}
function leadHeader() {
  return (
    '<div class="row"><b>' +
    data.rows.length +
    ' leads</b><label>' +
    data.spacing +
    ' m apart</label></div><p class="hint">From ' +
    data.count +
    ' possible sites. Green marks disuse clues, amber marks risk records and blue marks AI reports. Check the dates.</p><details><summary>Sources & coverage</summary>' +
    data.status
      .map(
        (s) =>
          '<p class="hint">' +
          esc(s.source) +
          ' · ' +
          (s.error ? 'unavailable' : s.count + ' matches') +
          '</p>',
      )
      .join('') +
    '</details>' +
    (data.articles?.length
      ? '<details><summary>Unmapped web results (' +
        data.articles.length +
        ')</summary><p class="hint">No confident location match. Check the source.</p>' +
        data.articles.map((a) => link(a.url, a.title)).join('') +
        '</details>'
      : '')
  )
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
        : data.discovery
          ? leadHeader()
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
            (data.footprints
              ? ''
              : 'Ranked by map signals, not probability. ') +
            (data.reviewed != null
              ? data.reviewed + ' AI reports completed.'
              : '') +
            '</p>' +
            (data.issue
              ? '<p class="warning">' + esc(data.issue) + '</p>'
              : '')) +
      (book ? '' : '<div id="progress">' + progress() + '</div>') +
      (rows.length
        ? '<input id="filter" class="card" placeholder="Filter by name, type or signal"><div class="row" id="filters"><button class="active" data-filter="all">All</button><button data-filter="signals">Signals</button><button data-filter="ai">AI reports</button></div><div id="rows"></div>'
        : '<p>' +
          (book
            ? 'Save a building from its report to revisit it here.'
            : 'No matching records here. Try a wider area or switch to All buildings.') +
          '</p>'),
  )
  if ($('progress'))
    $('progress').onclick = (e) => {
      if (e.target.closest('button')) {
        data.stopped = true
        $('progress').innerHTML = progress()
      }
    }
  $('back').onclick = () => {
    if (data) data.stopped = true
    if (book) preset(discovery ? 10000 : 500)
    else area()
  }
  if (!rows.length) return
  if (!book && data.discovery) {
    $('filters').innerHTML =
      '<button data-filter="all" class="active">All</button><button data-filter="photos">Photos</button><button data-filter="recent">Recent</button><button data-filter="ai">AI</button>'
    $('filters').querySelector('[data-filter=recent]').title =
      'Photos from the last five calendar years'
  }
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
  let filter = book ? 'all' : data.filter || 'all'
  if (!book) $('filter').value = data.query || ''
  for (const b of $('filters').children)
    b.classList.toggle('active', b.dataset.filter === filter)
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
    if (!book) {
      data.query = q
      data.filter = filter
    }
    const filtered = rows
      .filter(
        (x) =>
          filter === 'all' ||
          (filter === 'photos'
            ? x.year ||
              x.id.startsWith('commons/') ||
              reports
                .get(x.id)
                ?.photos.some((p) => !p.label.startsWith('Sentinel'))
            : filter === 'recent'
              ? +x.year >= new Date().getFullYear() - 4
              : filter === 'signals'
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
            (reports.get(x.id)?.photos?.[0]?.label &&
            !reports.get(x.id).photos[0].label.startsWith('Sentinel')
              ? '<img alt="" class="thumb" src="data:' +
                reports.get(x.id).photos[0].mimeType +
                ';base64,' +
                reports.get(x.id).photos[0].data +
                '">'
              : '') +
            name(x) +
            '<span>' +
            summary(x) +
            ' · ' +
            esc(
              x.t.building === 'yes'
                ? 'building'
                : x.t.building || x.evidence?.[0]?.kind || 'mapped',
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
    fillColor: x.ai
      ? '#85dcff'
      : x.score === 15
        ? '#ffc688'
        : x.score > 0
          ? '#c1fa68'
          : '#f3f3ea',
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
      (x.evidence || [])
        .map(
          (l) =>
            '<div class="card"><label>' +
            esc(l.kind) +
            '</label><p>' +
            esc(l.text) +
            '</p>' +
            link(l.url, 'Open source') +
            '</div>',
        )
        .join('') +
      '<h3>Evidence</h3><p>' +
      esc(x.reasons.join(' · ') || 'No explicit signs of disuse mapped.') +
      '</p>' +
      (!/^(node|way|relation)\//.test(x.id)
        ? link(
            'https://www.openstreetmap.org/#map=19/' + x.lat + '/' + x.lon,
            'View map location',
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
        'Open Google Street View',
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
  if (pending.has(x.id)) {
    const t = run
    $('review').disabled = true
    $('pending').innerHTML =
      '<div class="busy"></div><p>Reviewing evidence…</p>'
    pending.get(x.id).then(
      () => {
        if (run === t) detail(x, book)
      },
      (err) => {
        if (run === t) {
          detail(x, book)
          toast(err.message)
        }
      },
    )
  }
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
$('explore').onclick = () => preset(discovery ? 10000 : 500)
focus([53.479, -2.225], 16)
preset(discovery ? 10000 : 500)
Promise.resolve(configured)
  .then((v) => {
    env = v
    for (const id of v) $(id).placeholder = 'Configured in .env'
    if (mode === 'area') area()
  })
  .catch((e) => toast(e.message))
