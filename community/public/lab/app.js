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
const narrowScreen=matchMedia('(max-width: 639px), (max-width:820px) and (min-height:501px)')
const mobile=()=>narrowScreen.matches
const sideWidth=()=>mobile()?0:innerWidth<900?300:370
function expandPanel(expanded){
  document.body.classList.toggle('expanded',expanded)
  $('labExpand').setAttribute('aria-expanded',String(expanded))
  $('labExpand').textContent=expanded?'Show map ↓':'Expand panel ↑'
}
$('labExpand').onclick=()=>expandPanel(!document.body.classList.contains('expanded'))
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('settings').open&&!$('hits').childElementCount&&e.target.id!=='place') expandPanel(false)
})
window.diBack=()=>{
  if($('settings').open){finishSettings();return true}
  if(!$('pano').hidden){closePano();return true}
  if($('hits').childElementCount){$('hits').replaceChildren();searchVersion++;return true}
  if(document.body.classList.contains('expanded')){expandPanel(false);return true}
  return false
}
let env = configured,
  saved = JSON.parse(sessionStorage['sites-' + memberId] || '[]'),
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
  if (path === 'settings') {
    for (const [k, v] of Object.entries(params.changes)) {
      if (v) providerKeys[k] = v
      else delete providerKeys[k]
    }
    sessionStorage.setItem(
      'providers-' + memberId,
      JSON.stringify(providerKeys),
    )
    return Object.keys(providerKeys)
  }
  const r = await fetch(location.hostname==='app.decayindex.co.uk'?'https://decayindex.co.uk/api':'/api', {
    credentials:'include',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...params,
      action: 'lab',
      file: path,
      keys: providerKeys,
      memberId,
    }),
  })
  const out = await r.json()
  if (r.status === 401) {
    location.assign('/')
    throw Error(out.error)
  }
  if (out.error) throw Error(out.error)
  return out
}
const enabled = (k) => env.includes(k)
const sources = [
  ['gemini', 'Gemini', 'Visual checks', 'https://aistudio.google.com/apikey'],
  [
    'mapillary',
    'Mapillary',
    'Street photos',
    'https://www.mapillary.com/developer',
  ],
  [
    'google',
    'Google Maps Embed',
    'Optional Street View display',
    'https://developers.google.com/maps/documentation/embed/get-api-key',
  ],
  [
    'serper',
    'Serper · Google Search',
    'Deep building scans',
    'https://serper.dev/',
  ],
  ['tavily', 'Tavily', 'Web search', 'https://app.tavily.com/'],
]
let keyTimer,
  changes = {},
  saving = Promise.resolve(true)
for (const [id, title, desc, url] of sources) {
  const wrap = document.createElement('div')
  wrap.className = 'setting'
  wrap.innerHTML =
    '<div class="row"><b>' +
    title +
    '</b>' +
    link(url, 'Get key') +
    '</div><div class="field"><input type="password" autocomplete="off" aria-label="' +
    title +
    ' key" placeholder="' +
    desc +
    '" id="' +
    id +
    '"><button class="thin" type="button" id="clear-' +
    id +
    '">Remove</button></div>'
  $('inputs').append(wrap)
  $(id).oninput = () => {
    clearTimeout(keyTimer)
    if ($(id).value.trim()) changes[id] = $(id).value.trim()
    else delete changes[id]
    $('saveState').textContent = Object.keys(changes).length
      ? 'Waiting to save…'
      : ''
    keyTimer = setTimeout(saveKeys, 800)
  }
  $('clear-' + id).onclick = () => {
    $(id).value = ''
    changes[id] = ''
    saveKeys()
  }
}
function showSettings() {
  for (const [k, , desc] of sources) {
    $(k).placeholder = enabled(k) ? 'Configured · paste to replace' : desc
    $('clear-' + k).hidden = !enabled(k)
  }
}
function saveKeys() {
  clearTimeout(keyTimer)
  const patch = changes
  changes = {}
  if (!Object.keys(patch).length) return saving
  $('saveState').textContent = 'Saving for this tab…'
  saving = saving.then(async () => {
    try {
      env = await api('settings', { changes: patch })
      for (const k of Object.keys(patch))
        if ($(k).value.trim() === patch[k]) $(k).value = ''
      showSettings()
      $('saveState').textContent = 'Saved for this session.'
      return true
    } catch (e) {
      changes = { ...patch, ...changes }
      $('saveState').textContent = e.message
      return false
    }
  })
  return saving
}
$('setup').onclick = () => {
  showSettings()
  $('settings').showModal()
  $('keys').scrollTop=0
}
async function finishSettings() {
  if ((await saveKeys()) === false) return
  $('settings').close()
  if (mode === 'area') area()
  if (mode === 'deep') deepView()
}
$('close').onclick = finishSettings
$('settings').oncancel = (e) => {
  e.preventDefault()
  finishSettings()
}
$('keys').onsubmit = (e) => {
  e.preventDefault()
  finishSettings()
}
let panoSeq = 0
function closePano() {
  panoSeq++
  $('pano').hidden = true
  $('streetFrame').removeAttribute('src')
  document.body.classList.remove('showStreet')
}
$('returnMap').onclick = closePano
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('settings').open) closePano()
})
async function panorama(x) {
  if(!confirm('Load Google Street View? Google will receive the location, your IP address and browser details and may use cookies. Cancel to keep using the map without Google. Close the view to stop loading it.'))return
  const seq = ++panoSeq
  try {
    const response = await api('panorama', { lat: x.lat, lon: x.lon })
    if (seq !== panoSeq) return
    expandPanel(false)
    $('pano').hidden = false
    document.body.classList.add('showStreet')
    $('streetFrame').src = response.url
  } catch (e) {
    toast(e.message)
  }
}

const map = L.map('map', {
  zoomControl: false,
  minZoom: 1,
  maxZoom: 19,
  preferCanvas: true,
}).setView([53.478, -2.222], 16)
map.attributionControl.setPrefix(false)
const zoomControl = L.control
  .zoom({ position: mobile() ? 'topleft' : 'bottomright' })
  .addTo(map)
narrowScreen.addEventListener('change',()=>{
  expandPanel(false)
  zoomControl.setPosition(mobile()?'topleft':'bottomright')
})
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
  $('layer').textContent = sat ? 'Satellite' : 'Street map'
}
const markers = L.layerGroup().addTo(map)
const centre = () =>
  map.containerPointToLatLng([
    map.getSize().x / 2 + sideWidth()/2,
    map.getSize().y / 2 + (mobile() ? 32 : 0),
  ])
function focus(ll, z) {
  const point = map
    .project(ll, z)
    .subtract([sideWidth()/2, mobile() ? 32 : 0])
  map.setView(map.unproject(point, z), z, { animate: false })
}
function select(bounds) {
  if (selection) selection.remove()
  selection = L.rectangle(bounds, {
    color: document.documentElement.style.getPropertyValue('--lime')||'#ccfc84',
    weight: 2,
    fillOpacity: 0.09,
    interactive: false,
    dashArray: '9 5',
  }).addTo(map)
  selection
    .bindTooltip(Number(size()).toFixed(2) + ' km²', {
      permanent: true,
      direction: 'top',
      className: 'area',
    })
    .openTooltip([selection.getBounds().getNorth(),selection.getBounds().getCenter().lng])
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
function fitArea(bounds){
  const margin=mobile()?15:24
  const top=mobile()?125:innerHeight<501?84:104
  map.fitBounds(bounds,{
    paddingTopLeft:[sideWidth()+margin,Math.min(map.getSize().y*.36,top)],
    paddingBottomRight:[margin,Math.min(map.getSize().y*.18,50)],
    maxZoom:18,animate:false
  })
}
map.on('resize',({oldSize,newSize})=>{
  // A keyboard changes the height only. Keep the user's selection steady there.
  if(oldSize.x!==newSize.x && mode==='area' && selection)fitArea(selection.getBounds())
})
function preset(m) {
  const c =
    mode === 'area' && selection ? selection.getBounds().getCenter() : centre()
  fixedSize = m
  const bounds = c.toBounds(m)
  fitArea(bounds)
  select(bounds)
  area()
}
function render(html) {
  panel.innerHTML = html
  if (document.documentElement.classList.contains('motionOn')&&!liteMode())
    panel.animate(
      [
        { transform: 'translateY(8px)', opacity: 0.72 },
        { transform: 'translateY(0)', opacity: 1 },
      ],
      { duration: 320, easing: 'cubic-bezier(.18,.86,.28,1)' },
    )
  panel.scrollTop = 0
}
function change(next) {
  if (mode === 'deep' && next !== 'deep') pauseDeep = true
  closePano()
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
let sweep = false,
  amount = 6,
  pass = 0,
  sampled = new Set(),
  lastArea = ''
const defaultWidth = () => (sweep ? 2000 : discovery ? 10000 : 500)
function area() {
  change('area')
  const sizes = sweep
    ? [500, 1000, 2000, 5000]
    : discovery
      ? [2000, 5000, 10000, 15000]
      : [250, 500, 1000]
  const title = sweep
    ? 'Visual scan'
    : discovery
      ? 'Research an area'
      : 'Deep building scan'
  const description = sweep
    ? 'Check street photos across the area, including places with no known disuse record.'
    : discovery
      ? 'Look for overlooked buildings. Fresh leads with little coverage come first.'
      : 'Inventory every returned outline. Check local headlines, then search Google for disuse, history and reuse.'
  const buildings = !sweep && !discovery
  const count = sweep ? amount : limit
  const options = sweep ? [3, 6, 12, 24] : [0, 1, 3, 5, 10]
  render(
    '<div class="segment" id="modes"><button id="sweep" class="' +
      (sweep ? 'active' : '') +
      '">Visual</button><button id="leads" class="' +
      (discovery ? 'active' : '') +
      '">Research</button><button id="local" class="' +
      (!discovery && !sweep ? 'active' : '') +
      '">Deep scan</button></div>' +
      (deepJob
        ? '<button id="openDeep" class="thin">Open saved scan · ' +
          esc(deepJob.place || 'UK') +
          ' ↗</button>'
        : '') +
      '<h2>' +
      title +
      '</h2><p>' +
      description +
      '</p>' +
      '<div class="row"><label>Search width</label><span class="mono">Area · ' +
      Number(size()).toFixed(2) +
      ' km²</span></div>' +
      '<div class="segment widths">' +
      sizes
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
      '<p class="hint">Drag the map to reposition or draw a custom area.</p>' +
      '<div class="configGroup">' +
      (sweep || discovery
        ? '<div class="row"><b>' +
          (sweep ? 'Photo limit' : 'Auto checks') +
          '</b><select id="limit" aria-label="Review limit">' +
          options
            .map(
              (v) =>
                '<option ' +
                (count === v ? 'selected' : '') +
                ' value="' +
                v +
                '">' +
                v +
                '</option>',
            )
            .join('') +
          '</select></div>'
        : '') +
      '<div class="row"><span>Sources</span><span class="dim">' +
      (sweep
        ? enabled('mapillary')
          ? 'Mapillary + Commons'
          : 'Wikimedia Commons'
        : discovery
          ? 'Web & maps'
          : 'OpenStreetMap') +
      '</span></div>' +
      '<div class="row"><span>' +
      (buildings ? 'Serper · Google' : 'Gemini') +
      '</span><button id="configure" class="thin">' +
      (enabled(buildings ? 'serper' : 'gemini') ? 'Enabled' : 'Add key') +
      ' ↗</button></div></div>' +
      (discovery && enabled('tavily')
        ? '<label class="community"><input type="checkbox" id="social"> Public posts · 1 extra Tavily search</label>'
        : '') +
      '<p id="budget" class="hint"></p>' +
      '<button id="scan" class="primary">' +
      (sweep
        ? enabled('gemini')
          ? 'Scan street photos'
          : 'Preview street photos'
        : discovery
          ? 'Find leads'
          : 'Prepare inventory') +
      ' &nbsp; →</button>' +
      (buildings
        ? '<button class="thin" id="plain">Quick building map</button>'
        : discovery
          ? '<button id="goDeep">Deep scan mapped buildings →</button>'
          : '') +
      '<p class="hint">' +
      (sweep
        ? 'Google Street View is for review only. Pins mark cameras, not property boundaries.'
        : 'Check current use. Never enter without permission.') +
      '</p>',
  )
  function budget() {
    $('budget').textContent = sweep
      ? enabled('gemini')
        ? 'Up to ' + amount + ' Gemini requests. Charges may apply.'
        : 'Add your Gemini key for damage detection. Preview uses no AI.'
      : discovery
        ? enabled('tavily')
          ? 'Google News + Tavily. Checks may use credits.'
          : 'Google News included. Add Tavily for web and community search.'
        : 'Start at 500 m for detailed map data. Preview the search count before spending credits.'
  }
  budget()
  $('configure').onclick = () => $('setup').click()
  for (const k of ['sweep', 'leads', 'local'])
    $(k).onclick = () => {
      sweep = k === 'sweep'
      discovery = k === 'leads'
      preset(defaultWidth())
    }
  panel
    .querySelectorAll('[data-m]')
    .forEach((b) => (b.onclick = () => preset(+b.dataset.m)))
  if ($('limit'))
    $('limit').onchange = (e) => {
      if (sweep) amount = +e.target.value
      else limit = +e.target.value
      budget()
    }
  if ($('goDeep')) $('goDeep').onclick = () => $('local').click()
  if ($('openDeep')) $('openDeep').onclick = deepView
  if ($('plain')) $('plain').onclick = scan
  $('scan').onclick = sweep ? visualScan : buildings ? prepareDeep : scan
  $('scan').disabled =
    +size() > (sweep ? 25.1 : discovery ? 226 : 4) || +size() <= 0
  if ($('scan').disabled) $('scan').textContent = 'Resize selection'
}
async function visualScan() {
  change('scan')
  data = undefined
  const token = run,
    b = selection.getBounds()
  const bounds = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()]
  loading(
    'Finding photos',
    'Checking coverage in four parts of your selection…',
    area,
  )
  try {
    const here = bounds.map((x) => x.toFixed(5)).join(',')
    if (lastArea !== here) {
      sampled.clear()
      lastArea = here
    }
    const plan = await api('photos', {
      bounds,
      count: amount,
      round: pass++,
      exclude: [...sampled],
    })
    if (token !== run) return
    const result = (data = {
      visual: true,
      rows: [],
      count: plan.total,
      failed: plan.failures,
      remaining: plan.remaining,
      planned: plan.selected.length,
      ai: plan.ai,
      done: 0,
      skipped: 0,
      finished: false,
    })
    if (!plan.selected.length) {
      result.finished = true
      list(false)
      return
    }
    for (const pos of plan.selected)
      L.circleMarker([pos.lat, pos.lon], {
        radius: 6,
        weight: 2,
        color: '#fff',
        fillColor: '#6788aa',
        fillOpacity: 0.9,
      }).addTo(markers)
    function stop() {
      result.stopped = true
      result.finished = true
      list(false)
    }
    render(
      '<label>Visual scan</label><h2 id="stage"></h2><progress id="bar" value="0" max="' +
        result.planned +
        '"></progress><p id="stat"></p><div id="preview"></div><button id="stop">Stop &amp; view results</button>',
    )
    $('stop').onclick = stop
    for (let i = 0; i < result.planned; i++) {
      if (token !== run || result.stopped) return
      $('stage').textContent =
        (plan.ai ? 'Checking ' : 'Loading ') + (i + 1) + ' of ' + result.planned
      $('stat').textContent =
        result.rows.filter((x) => x.visual.flagged).length +
        ' flagged · ' +
        plan.total +
        ' photos available'
      let check
      try {
        check = await api('inspect', { id: plan.id, index: i })
      } catch (e) {
        result.issue = e.message
        break
      }
      if (token !== run || result.stopped) return
      result.done++
      $('bar').value = result.done
      if (check.skip) {
        result.skipped++
        continue
      }
      const { row, image } = check
      sampled.add(row.id)
      result.rows.push(row)
      reports.set(row.id, { photos: [image], notes: [], links: [], edits: [] })
      if (reports.size > 45) reports.delete(reports.keys().next().value)
      $('preview').innerHTML =
        '<img alt="Street photograph" class="photo" src="data:' +
        image.mimeType +
        ';base64,' +
        image.data +
        '"><h3>' +
        esc(row.visual.status) +
        '</h3><p>' +
        esc(row.visual.summary) +
        '</p>' +
        link(image.link, image.label)
      pin(row, () => {})
    }
    if (run !== token) return
    result.finished = true
    result.rows.sort(
      (a, b) =>
        b.score - a.score || b.visual.signs.length - a.visual.signs.length,
    )
    list(false)
  } catch (e) {
    if (token === run) {
      area()
      toast(e.message)
    }
  }
}
function visualHeader() {
  const count = data.rows.filter((x) => x.visual.flagged).length
  return (
    '<div class="row"><b>' +
    (data.ai ? count + ' flagged' : 'Photo preview') +
    '</b><span class="dim">' +
    data.rows.length +
    ' of ' +
    data.count +
    ' views</span></div>' +
    '<p class="hint">' +
    (data.ai
      ? 'Flags indicate visible damage only. Check the date and current condition.'
      : 'Add a Gemini key to check these views for damage.') +
    '</p>' +
    (Object.keys(data.failed).length
      ? '<p class="warning">' +
        esc(Object.keys(data.failed).join(', ')) +
        ' coverage incomplete.</p>'
      : '') +
    (data.issue ? '<p class="warning">' + esc(data.issue) + '</p>' : '') +
    (data.skipped ? '<p>' + data.skipped + ' images unavailable.</p>' : '') +
    '<button id="again" class="primary">' +
    (data.remaining <= data.rows.length && data.count
      ? 'Review again'
      : 'Sample new photos') +
    '</button>'
  )
}

$('draw').onclick = () => {
  expandPanel(false)
  if (mode === 'draw') return area()
  change('draw')
  $('draw').classList.add('active')
  $('map').style.cursor = 'crosshair'
  render(
    '<label>Custom boundary</label><h2 id="guide">Click the first corner</h2><p>Select two opposite corners on UK land. Maximum ' +
      (sweep ? '5 km across' : discovery ? '15 km across' : '4 km²') +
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
let searchPin, searchTimer, searchVersion = 0
$('place').oninput = () => {
  clearTimeout(searchTimer)
  searchVersion++
  $('hits').replaceChildren()
  if (!$('place').value.trim()) searchPin?.remove()
  if ($('place').value.trim().length >= 3) searchTimer=setTimeout(()=>searchPlaces(true),650)
}
if ($('place').value.trim()) $('place').oninput()
$('search').onkeydown = e => {
  if(e.key==='Escape'){clearTimeout(searchTimer);searchVersion++;$('hits').replaceChildren();$('place').focus()}
  if(!['ArrowDown','ArrowUp'].includes(e.key))return
  const options=[...$('hits').querySelectorAll('button')]
  if(!options.length)return
  e.preventDefault()
  const i=options.indexOf(document.activeElement)
  ;(options[i+(e.key==='ArrowDown'?1:-1)]||$('place')).focus()
}
$('search').onsubmit = e => {e.preventDefault(); searchPlaces(false)}
async function searchPlaces(suggest) {
  clearTimeout(searchTimer)
  const version = ++searchVersion
  const q = $('place').value.trim()
  if (!q) return
  $('hits').textContent = 'Searching…'
  try {
    const hits = await api('search', { q, suggest })
    if (version !== searchVersion) return
    $('hits').textContent = ''
    if (!hits.length && !suggest) toast('No matches found')
    for (const p of hits) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = p.display_name
      b.onclick = () => {
        $('hits').textContent = ''
        $('place').value = p.display_name
        searchPin?.remove()
        $('place').blur()
        expandPanel(false)
        focus([+p.lat, +p.lon], 16)
        searchPin=L.marker([+p.lat,+p.lon],{icon:L.divIcon({className:'resultPin',iconSize:[26,36],iconAnchor:[13,36],html:'<span style="display:block;width:24px;height:24px;border:3px solid white;border-radius:50% 50% 0 50%;transform:rotate(45deg);background:#fa5159;box-shadow:0 3px 8px #0009"></span>'}),title:p.display_name}).addTo(map)
        mode = 'search'
        preset(defaultWidth())
      }
      $('hits').append(b)
    }
    if(!suggest && hits.length===1 && /^[-+\d.]+[,\s]+[-+\d.]+$/.test(q)) $('hits').firstChild.click()
  } catch (e) {
    if (version !== searchVersion) return
    if (suggest) { $('hits').textContent='';return }
    $('hits').textContent = ''
    toast(e.message)
  }
}
document.addEventListener('click', (e) => {
  if (!$('search').contains(e.target)) {
    clearTimeout(searchTimer)
    searchVersion++
    $('hits').textContent = ''
  }
})
function name(x) {
  if (x.deepLabel) return esc(x.deepLabel)
  if (x.id.startsWith('footprint/'))
    return 'Outline · ' + x.lat.toFixed(5) + ', ' + x.lon.toFixed(5)
  return esc(
    x.t.name ||
      [x.t['addr:housenumber'], x.t['addr:street']].filter(Boolean).join(' ') ||
      x.name,
  )
}
function summary(x) {
  if (x.reviewedBefore) return 'Previously checked · ' + esc(x.reasons[0] || '')
  if (x.lowProfile && !x.ai)
    return 'Limited coverage · ' + esc(x.reasons[0] || '')
  if (x.visual) return esc(x.visual.status + (x.year ? ' · ' + x.year : ''))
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
    '<div class="scanner" aria-hidden="true"></div><label role="status">DecayIndex UK · <span id="elapsed">0s</span></label><h2>' +
      title +
      '</h2><div class="busy"></div><p>' +
      desc +
      '</p><button id="cancel">Stop</button>',
  )
  const clock = $('elapsed'),
    start = Date.now()
  const timer = setInterval(() => {
    if (!clock.isConnected) return clearInterval(timer)
    clock.textContent = Math.floor((Date.now() - start) / 1000) + 's'
  }, 1000)
  $('cancel').onclick = stop
}
const reviewed = new Set(JSON.parse(sessionStorage['seen-' + memberId] || '[]'))
function rememberSite(x) {
  reviewed.add(x.id)
  try {
    sessionStorage['seen-' + memberId] = JSON.stringify(
      [...reviewed].slice(-1000),
    )
  } catch {}
}
async function scan() {
  const social = !!$('social')?.checked
  if (+size() > (discovery ? 226 : 4) || +size() <= 0)
    return toast('Resize the selected area')
  change('scan')
  data = undefined
  const token = run,
    b = selection.getBounds()
  loading(
    discovery ? 'Searching local sources' : 'Scanning buildings',
    discovery
      ? 'Looking for local reports and checking locations against maps, photographs and heritage records.'
      : 'Checking mapped buildings…',
    area,
  )
  try {
    const found = await api(discovery ? 'discover' : 'scan', {
      previous: discovery ? [...reviewed].slice(-1000) : undefined,
      social,
      bounds: [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(
        (v) => +v.toFixed(7),
      ),
    })
    if (token !== run) return
    data = found
    const top = found.rows
      .filter(
        (x) =>
          x.score > 0 &&
          (!found.discovery || (!x.reviewedBefore && x.score > 15)),
      )
      .slice(0, limit)
    if (found.discovery && !found.footprints && top.length) {
      found.checks = { total: top.length, done: 0, photos: 0, ai: 0 }
      list(false)
      for (const x of top) {
        if (data !== found || found.stopped) break
        try {
          const r = await research(x)
          if (found.discovery) rememberSite(x)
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
function paths(place) {
  if (!place) return ''
  const q = encodeURIComponent(
    '"' + place + '" UK derelict abandoned buildings',
  )
  return (
    '<div class="paths">' +
    [
      ['Google', 'https://www.google.co.uk/search?q='],
      ['Reddit', 'https://www.reddit.com/search/?q='],
      ['YouTube', 'https://www.youtube.com/results?search_query='],
      [
        'Forums',
        'https://www.google.co.uk/search?q=site%3A28dayslater.co.uk%20',
      ],
    ]
      .map(([title, url]) => link(url + q, title))
      .join('') +
    '</div>'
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
    ' possible sites. ' +
    data.rows.filter((x) => x.lowProfile && !x.reviewedBefore).length +
    ' fresh leads with limited coverage in these sources.</p><button class="thin" id="fresh">Only show these leads</button>' +
    paths(data.locality) +
    '<details><summary>Sources & coverage</summary>' +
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
      ? '<details class="stories" open><summary>Read web leads (' +
        data.articles.length +
        ')</summary><p class="hint">Unpinned stories may be outside your selection. Check the original report.</p>' +
        data.articles
          .slice(0, 2)
          .map((a) => link(a.url, a.title))
          .join('') +
        (data.articles.length > 2
          ? '<details><summary>Show ' +
            (data.articles.length - 2) +
            ' more</summary>' +
            data.articles
              .slice(2)
              .map((a) => link(a.url, a.title))
              .join('') +
            '</details>'
          : '') +
        '</details>'
      : '')
  )
}
function list(book) {
  change(book ? 'saved' : 'results')
  const rows = book
    ? saved
    : data.fresh
      ? data.rows.filter((x) => x.lowProfile && !x.reviewedBefore)
      : data.rows
  render(
    '<button class="thin" id="back">← &nbsp; New scan</button><h2>' +
      (book ? 'Saved buildings' : 'Scan results') +
      '</h2>' +
      (book
        ? '<p>Saved on this device.</p>'
        : data.visual
          ? visualHeader()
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
            : data.fresh
              ? 'No fresh leads with limited coverage. Widen the area or try Visual.'
              : 'No matching records here. Try a wider area or switch to All buildings.') +
          '</p>'),
  )
  if ($('fresh')) {
    $('fresh').textContent = data.fresh
      ? 'Show all leads'
      : 'Only show fresh, limited-coverage leads'
    $('fresh').onclick = () => {
      data.fresh = !data.fresh
      data.filter = 'all'
      data.query = ''
      list(false)
    }
  }
  if ($('progress'))
    $('progress').onclick = (e) => {
      if (e.target.closest('button')) {
        data.stopped = true
        $('progress').innerHTML = progress()
      }
    }
  $('back').onclick = () => {
    if (data) data.stopped = true
    if (book) preset(defaultWidth())
    else area()
  }
  if ($('again'))
    $('again').onclick = () => {
      if (data.remaining <= data.rows.length) sampled.clear()
      visualScan()
    }
  if (!rows.length) {
    if (!book && data.visual)
      panel.lastElementChild.textContent = data.issue
        ? 'Check your configuration before retrying.'
        : !data.remaining && data.count
          ? 'All available views were sampled.'
          : data.stopped
            ? 'Scan stopped.'
            : 'No usable photos. Move the area, try a wider square or add Mapillary.'
    return
  }
  if (!book && data.visual && !data.ai) $('filters').hidden = true
  if (!book && data.visual && data.ai) {
    $('filters').innerHTML =
      '<button data-filter="all" class="active">All views</button><button data-filter="flagged">Flagged</button><button data-filter="clues">Any clue</button>'
    if (data.rows.some((x) => x.visual.flagged)) data.filter ??= 'flagged'
  }
  if (!book && data.discovery) {
    $('filters').innerHTML =
      '<button data-filter="all" class="active">All</button><button data-filter="photos">Photos</button><button data-filter="recent">Recent</button><button data-filter="ai">AI</button>'
    $('filters').querySelector('[data-filter=recent]').title =
      'Photos from the last five calendar years'
  }
  if (!book) {
    map.fitBounds(selection.getBounds(), {
      paddingTopLeft: [sideWidth()+18, 100],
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
        paddingTopLeft: [sideWidth()+20, 100],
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
          (filter === 'flagged' && x.visual?.flagged) ||
          (filter === 'clues' && x.visual?.signs.length > 0) ||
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
    fillColor: x.visual
      ? x.visual.flagged
        ? '#ffb662'
        : '#b5d4ff'
      : x.ai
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
  sessionStorage['sites-' + memberId] = JSON.stringify(saved)
  $('total').textContent = saved.length
}
function detail(x, book, auto = true) {
  if (!book && data?.discovery) rememberSite(x)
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
      (x.deepNote ? '<p class="hint">' + esc(x.deepNote) + '</p>' : '') +
      (x.visual
        ? '<div class="card"><label>' +
          esc(x.visual.status) +
          '</label><p>' +
          esc(x.visual.summary) +
          '</p><div class="chips">' +
          x.visual.signs.map((s) => '<span>' + esc(s) + '</span>').join('') +
          '</div></div>'
        : '') +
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
      (enabled('google')
        ? '<button id="showPano">Google Street View</button>'
        : '') +
      '<button id="toMap" class="primary">Save to community or personal map</button><h3>Evidence</h3><p>' +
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
        'https://www.google.co.uk/search?q=' +
          encodeURIComponent(
            [
              x.searchName || x.t.name || x.name,
              x.t['addr:street'],
              x.locality,
              'UK latest news redevelopment reopened demolished',
            ]
              .filter(Boolean)
              .join(' '),
          ),
        'Check current use on Google',
      ) +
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
  if ($('showPano')) {
    $('showPano').onclick = () => panorama(x)

  }
  $('back').onclick = () => (!book && x.deepLabel ? deepView() : list(book))
  if (pending.has(x.id)) {
    const t = run
    $('review').disabled = true
    $('pending').innerHTML =
      '<div class="busy"></div><p>Reviewing evidence…</p>'
    pending.get(x.id).then(
      () => {
        if (run === t) detail(x, book, false)
      },
      (err) => {
        if (run === t) {
          detail(x, book, false)
          toast(err.message)
        }
      },
    )
  }
  $('toMap').onclick = () => {
    sessionStorage.setItem(
      'candidate-' + memberId,
      JSON.stringify({
        lat: x.lat,
        lon: x.lon,
        title: String(
          x.deepLabel || x.t.name || x.name || 'Research lead',
        ).slice(0, 90),
        note: [...x.reasons, ...(x.evidence || []).map((e) => e.url)]
          .join(' · ')
          .slice(0, 1200),
      }),
    )
    location.assign('/maps'+(new URLSearchParams(location.search).get('standalone')==='1'?'?standalone=1':''))
  }
  $('star').onclick = () => {
    saved = has ? saved.filter((y) => y.id !== x.id) : [x, ...saved]
    persist()
    detail(x, book, false)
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
      if (t === run) detail(x, book, false)
    } catch (e) {
      if (t === run) {
        detail(x, book, false)
        toast(e.message)
      }
    }
  }
}
let deepJob = null,
  deepRunning = false,
  pauseDeep = false,
  deepMessage = '',
  deepFilter = 'all',
  deepQuery = '',
  deepPage = 0
$('saved').onclick = () => list(true)
$('explore').onclick = () => preset(defaultWidth())
const finderArea=receiveArea('research',memberId)
focus(finderArea?[finderArea.lat,finderArea.lon]:[53.479,-2.225],16)
preset(finderArea?finderArea.km*1000:defaultWidth())
document.querySelector('header .return').addEventListener('click',()=>{
  const pos=mode==='area'&&selection?selection.getBounds().getCenter():centre()
  sendAreaTo('finder',memberId,{lat:pos.lat,lon:pos.wrap().lng,km:(fixedSize||5000)/1000})
})

if (document.documentElement.classList.contains('motionOn')&&!liteMode() && matchMedia('(hover:hover) and (pointer:fine)').matches) {
  let frame, point
  document.addEventListener(
    'pointermove',
    (e) => {
      point = e
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        for (const el of [
          point.target.closest('#panel,#search,dialog'),
          point.target.closest('button,.result'),
        ]) {
          if (!el) continue
          const box = el.getBoundingClientRect()
          el.style.setProperty('--mx', point.clientX - box.left + 'px')
          el.style.setProperty('--my', point.clientY - box.top + 'px')
        }
      })
    },
    { passive: true },
  )
}

// Save the inventory once and checkpoint only the completed query after each call.
const scanOpt='save-scan-'+memberId
$('keepScan').checked=sessionStorage.getItem(scanOpt)==='yes'
$('keepScan').onchange=async()=>{
  if($('keepScan').checked){
    sessionStorage.setItem(scanOpt,'yes')
    if(!deepJob)await restoreDeep()
    else await checkpoint('reset','plan',deepJob)
  }else{
    sessionStorage.removeItem(scanOpt)
    await checkpoint('reset')
  }
}
$('forgetScan').onclick=async()=>{
  $('keepScan').checked=false
  sessionStorage.removeItem(scanOpt)
  await checkpoint('reset')
  toast('Saved progress cleared')
}
let deepDB
async function checkpoint(action, key, value) {
  if(!$('keepScan').checked && !(action==='reset' && key==null))return new Map()
  if (!deepDB)
    deepDB = await new Promise((resolve, reject) => {
      const req = indexedDB.open('DecayIndexResearch-' + memberId, 1)
      req.onupgradeneeded = () => req.result.createObjectStore('lastScan')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  return new Promise((resolve, reject) => {
    const tx = deepDB.transaction(
      'lastScan',
      action === 'read' ? 'readonly' : 'readwrite',
    )
    const store = tx.objectStore('lastScan')
    let result
    if (action === 'read') {
      const cursor = store.openCursor()
      result = new Map()
      cursor.onsuccess = () => {
        const c = cursor.result
        if (c) {
          result.set(c.key, c.value)
          c.continue()
        }
      }
    } else {
      if (action === 'reset') store.clear()
      if (key != null) store.put(value, key)
    }
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(tx.error)
  })
}
async function restoreDeep() {
  const entries = await checkpoint('read')
  const job = entries.get('plan')
  if (!job || deepJob) return
  for (const [k, v] of entries)
    if (k !== 'plan') {
      const [i, p] = k.split('/')
      job.tasks[i][p] = v
    }
  deepJob = job
  if (mode === 'area') area()
}
restoreDeep().catch(() => toast('Saved scan unavailable. Check local storage.'))
async function prepareDeep() {
  if (deepRunning)
    return toast('Wait for the current search to finish pausing.')
  if (
    deepJob &&
    !confirm(
      'Replace the saved deep scan and its results? Saved buildings are kept.',
    )
  )
    return
  const b = selection.getBounds()
  change('scan')
  const token = run
  loading(
    'Building inventory',
    'Collecting outlines, names, addresses and local headlines. No Serper credits used.',
    area,
  )
  try {
    const job = await api('deepPlan', {
      bounds: [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()],
    })
    if (token !== run) return
    if (!job.rows.length)
      throw Error('No mapped buildings returned. Try another area.')
    await checkpoint('reset', 'plan', job)
    deepJob = job
    deepFilter = 'all'
    deepQuery = ''
    deepPage = 0
    deepMessage = ''
    if (token === run) deepView()
  } catch (e) {
    if (token === run) {
      area()
      toast(e.message)
    }
  }
}
function deepView() {
  if (!deepJob) return area()
  change('deep')
  data = undefined
  discovery = false
  sweep = false
  const job = deepJob,
    [s, w, n, e] = job.bounds
  select([
    [s, w],
    [n, e],
  ])
  fixedSize = null
  map.fitBounds(selection.getBounds(), {
    paddingTopLeft: [sideWidth()+16, 100],
    paddingBottomRight: [30, 45],
    maxZoom: 18,
    animate: false,
  })
  const exact = job.rows.filter((x) =>
    ['address', 'name'].includes(x.scope),
  ).length
  const streets = job.rows.filter((x) => x.scope === 'street').length
  const unknown = job.rows.length - exact - streets
  render(
    '<button id="exitDeep" class="thin">← New area</button><h2>' +
      esc(job.place || 'UK') +
      ' · Deep scan</h2>' +
      '<div class="deepBox"><div class="row"><b>' +
      job.rows.length +
      ' buildings</b><label>' +
      esc(job.source) +
      '</label></div>' +
      '<div class="coverage"><span><b>' +
      exact +
      '</b>Named / addressed</span><span><b>' +
      streets +
      '</b>Street only</span><span><b>' +
      unknown +
      '</b>Unresolved</span></div>' +
      '<p class="hint">' +
      job.headlineCount +
      ' area headlines screened · ' +
      new Date(job.created).toLocaleDateString('en-GB') +
      '. ' +
      (job.footprints
        ? 'Generalised outlines may combine buildings. Try a smaller square. '
        : job.limited
          ? 'Some complex outlines may be missing. '
          : '') +
      (job.truncated || job.partial
        ? 'Incomplete map. Reduce the area. '
        : '') +
      '</p></div>' +
      '<div id="deepProgress" aria-live="polite"></div><button id="deepStart" class="primary"></button>' +
      '<p class="hint">Two Google searches per distinct target via Serper. Credits may be charged. A street match cannot identify an individual building. Check sources and dates.</p>' +
      '<div class="row"><select aria-label="Evidence" id="deepFilter"><option value="all">All buildings</option><option value="signals">Disuse clues</option><option value="history">History / reuse</option><option value="context">Street context</option><option value="unresolved">Unresolved</option></select><button class="thin" id="eraseDeep">Delete scan</button></div>' +
      '<input id="deepQuery" class="card" placeholder="Filter by name or street"><div id="deepRows"></div><div class="row"><button id="prevDeep">Previous</button><label id="deepPage"></label><button id="nextDeep">Next</button></div>',
  )
  $('exitDeep').onclick = () => {
    focus(selection.getBounds().getCenter(), 16)
    preset(500)
  }
  $('deepStart').onclick = () => {
    if (deepRunning) {
      pauseDeep = true
      updateDeep()
      return
    }
    if (!enabled('serper')) return $('setup').click()
    runDeep()
  }
  $('eraseDeep').onclick = async () => {
    if (
      deepRunning ||
      !confirm('Delete this inventory and its search results from this device?')
    )
      return
    await checkpoint('reset')
    deepJob = null
    preset(500)
  }
  $('deepFilter').value = deepFilter
  $('deepFilter').onchange = (e) => {
    deepFilter = e.target.value
    deepPage = 0
    paintDeep()
  }
  $('deepQuery').value = deepQuery
  $('deepQuery').oninput = (e) => {
    deepQuery = e.target.value
    deepPage = 0
    paintDeep()
  }
  $('prevDeep').onclick = () => {
    deepPage--
    paintDeep()
    $('deepRows').scrollIntoView()
  }
  $('nextDeep').onclick = () => {
    deepPage++
    paintDeep()
    $('deepRows').scrollIntoView()
  }
  updateDeep()
  paintDeep()
}
function updateDeep() {
  if (mode !== 'deep') return
  const total = deepJob.tasks.length * 2
  const done = deepJob.tasks.reduce(
    (a, t) => a + Number(!!t[0]) + Number(!!t[1]),
    0,
  )
  const remaining = total - done
  const searched = deepJob.tasks.reduce(
    (n, t) => n + (t[0] && t[1] && t.scope !== 'street' ? t.count : 0),
    0,
  )
  $('deepProgress').innerHTML =
    '<div class="row"><b>Google web</b><label>' +
    done +
    ' / ' +
    total +
    ' queries</label></div><progress max="' +
    (total || 1) +
    '" value="' +
    done +
    '"></progress><p class="hint">' +
    searched +
    (searched === 1
      ? ' building checked by name or address · '
      : ' buildings checked by name or address · ') +
    remaining +
    ' queries left</p>' +
    (deepMessage ? '<p class="hint">' + esc(deepMessage) + '</p>' : '')
  $('deepStart').textContent = deepRunning
    ? pauseDeep
      ? 'Pausing…'
      : 'Pause after this query'
    : !total
      ? 'No searchable targets'
      : !remaining
        ? 'Search complete'
        : !enabled('serper')
          ? 'Add Serper key'
          : (done ? 'Resume' : 'Start') + ' · ' + remaining + ' searches'
  $('deepStart').disabled = deepRunning ? pauseDeep : !remaining
  $('eraseDeep').disabled = deepRunning
}
async function runDeep() {
  if (deepRunning) return
  const job = deepJob
  deepRunning = true
  pauseDeep = false
  deepMessage = ''
  try {
    for (const [i, t] of job.tasks.entries()) {
      for (const pass of [0, 1]) {
        if (pauseDeep || job !== deepJob || mode !== 'deep') return
        if (t[pass]) continue
        deepMessage = (pass ? 'History and reuse · ' : 'Condition · ') + t.label
        updateDeep()
        const result = await api('deepLookup', {
          task: {
            scope: t.scope,
            label: t.label,
            town: t.town,
            alias: t.alias,
            road: t.road,
          },
          pass,
        })
        await checkpoint('save', i + '/' + pass, result)
        t[pass] = result
        updateDeep()
        if (mode === 'deep' && pass === 1 && !$('deepRows').matches(':hover'))
          paintDeep()
        if (!pauseDeep) await new Promise((resolve) => setTimeout(resolve, 600))
      }
    }
    deepMessage = 'Finished. Open a result to verify its sources.'
  } catch (e) {
    deepMessage = 'Paused · ' + e.message
  } finally {
    if (pauseDeep) deepMessage = 'Paused. Completed queries are saved locally.'
    deepRunning = false
    updateDeep()
    if (mode === 'deep') paintDeep()
  }
}
function deepRow(x) {
  const t = deepJob.tasks[x.task]
  const evidence = [
    ...new Map(
      [
        ...(t?.news || []),
        ...(t?.[0]?.evidence || []),
        ...(t?.[1]?.evidence || []),
      ].map((v) => [v.url, v]),
    ).values(),
  ]
  const has = (k) => evidence.some((e) => e.kind === k)
  const context = t?.scope === 'street'
  const conflict = has('Possible reuse or demolition')
  const disuse = (has('Disuse mention') && t?.count === 1) || x.score > 0
  const history = has('History or plans') || conflict
  const state = conflict
    ? 'Check reuse or demolition'
    : disuse
      ? 'Possible disuse'
      : history
        ? 'History or plans'
        : context && evidence.length
          ? 'Street context only'
          : !t
            ? 'No reliable search target'
            : evidence.length
              ? t.count > 1
                ? 'Shared search result'
                : 'Name match only'
              : t[1]
                ? 'No matching evidence'
                : 'Web search pending'
  const deepLabel =
    (context
      ? 'Near ' + t.label
      : t?.alias
        ? t.alias + ' · ' + t.label
        : t?.label || x.name) +
    (context || !t || t.count > 1
      ? ' · ' + x.lat.toFixed(5) + ', ' + x.lon.toFixed(5)
      : '')
  const deepNote =
    state +
    '. ' +
    (t && t[0] && !t[1] ? 'History search pending. ' : '') +
    (context
      ? 'Evidence for the nearby street only. '
      : t?.count > 1
        ? 'Multiple buildings share this search. '
        : '') +
    (t?.[1] ? 'Searched ' + t[1].date + '. ' : '') +
    'Verify current use and exact location.'
  return {
    ...x,
    deepLabel,
    deepNote,
    state,
    context,
    history,
    disuse,
    evidence,
    priority: conflict ? 2 : disuse ? 5 : history ? 3 : evidence.length ? 1 : 0,
  }
}
function paintDeep() {
  markers.clearLayers()
  const matches = deepJob.rows
    .map(deepRow)
    .filter(
      (x) =>
        (deepFilter === 'all' ||
          (deepFilter === 'signals' && x.disuse) ||
          (deepFilter === 'history' && x.history) ||
          (deepFilter === 'context' && x.context) ||
          (deepFilter === 'unresolved' && x.scope === 'unresolved')) &&
        (x.deepLabel + ' ' + x.name + ' ' + (x.t['addr:street'] || ''))
          .toLowerCase()
          .includes(deepQuery.toLowerCase()),
    )
    .sort((a, b) => b.priority - a.priority || b.score - a.score)
  const pages = Math.max(1, Math.ceil(matches.length / 50))
  deepPage = Math.min(pages - 1, Math.max(0, deepPage))
  const rows = matches.slice(deepPage * 50, deepPage * 50 + 50)
  $('deepPage').textContent = deepPage + 1 + ' / ' + pages
  $('prevDeep').disabled = !deepPage
  $('nextDeep').disabled = deepPage >= pages - 1
  $('deepRows').innerHTML =
    '<p class="hint">' +
    matches.length +
    (matches.length === 1
      ? ' match · map shows this page</p>'
      : ' matches · map shows this page</p>') +
    rows
      .map(
        (x, i) =>
          '<button class="result" data-i="' +
          i +
          '">' +
          name(x) +
          '<span>' +
          esc(x.state) +
          ' · ' +
          x.evidence.length +
          (x.evidence.length === 1
            ? ' source</span></button>'
            : ' sources</span></button>'),
      )
      .join('')
  $('deepRows').onclick = (e) => {
    const b = e.target.closest('button')
    if (b) detail(rows[b.dataset.i], false, false)
  }
  for (const x of rows)
    pin(x, () => detail(x, false, false)).setStyle({
      radius: 6,
      fillColor: x.disuse ? '#ffb662' : x.history ? '#85dcff' : '#f3f3ea',
    })
}
