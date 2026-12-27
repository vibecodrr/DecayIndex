const roleGrants = {
  members: 'View member statistics and activity',
  forum: 'Remove forum posts and replies',
  spots: 'Edit public spots and remove public comments',
}
let exampleMode = false
function allowed(key) {
  return user.owner || (user.permissions ? user.permissions.includes(key) : user.admin)
}
function preferencesMarkup() {
  const choice = localStorage.getItem('di-theme') || 'Radioactive Green'
  return '<fieldset class="preferences"><legend>Appearance · this device</legend><div class="palettes">' +
    Object.entries(palettes).map(([name, color]) =>
      '<button type="button" data-theme="' + name + '" style="--swatch:' + color +
      '" aria-pressed="' + (choice === name) + '">' + name + '</button>').join('') +
    '</div><label><input type="checkbox" id="motion" ' + (!reduced() ? 'checked' : '') +
    '> Animations</label><label><input type="checkbox" id="lite" ' + (liteMode() ? 'checked' : '') +
    '> Performance mode</label><p>Reduces glass blur and map buffering. Reload to apply map engine changes.</p></fieldset>'
}
function bindPreferences() {
  const controls = document.querySelectorAll('[data-theme]')
  for (const b of controls) b.onclick = () => {
    localStorage.setItem('di-theme', b.dataset.theme)
    controls.forEach(el => el.setAttribute('aria-pressed', el === b))
    applyPreferences()
  }
  $('motion').onchange = e => {
    localStorage.setItem('decayindex-motion', e.target.checked ? 'on' : 'off')
    applyPreferences()
  }
  $('lite').onchange = e => {
    localStorage.setItem('di-performance', e.target.checked ? 'lite' : 'full')
    applyPreferences()
  }
}
function adminSummary(d){
  const now=Date.now(),week=now-604800000
  const active=d.users.filter(u=>u.seen>=week&&!u.blocked).length
  const joined=d.users.filter(u=>u.created>=week).length
  const waiting=(d.pendingReports||0)+(d.pendingRequests||0)+(d.mediaRequests?.length||0)
  return '<div class="adminPulse">'+
    [[d.users.length,'Accounts'],[active,'Active · 7d'],[joined,'New · 7d'],[waiting,'Pending']].map(([n,label])=>
      '<div><b>'+Number(n).toLocaleString('en-GB')+'</b><span>'+label+'</span></div>').join('')+'</div>'
}
function roleOptions(r) {
  const rights = JSON.parse(r.permissions || '[]').filter(key => key in roleGrants)
  return '<fieldset class="preferences"><legend>Beside the name</legend><div class="symbols">' +
    Object.entries(marks).map(([key,[title,color]])=>'<label title="'+title+'"><input type="radio" name="symbol" value="'+key+'" aria-label="'+title+'" '+(r.symbol===key?'checked':'')+'>'+markIcon(key,color)+'</label>').join('')+
    '</div></fieldset><fieldset class="preferences"><legend>Below the name</legend><div class="symbols">' +
    ['check','camera','admin','maps','forum','high','star','bolt','crown','compass','layers','people','film','heart','gem','flag','eye','moon','flame','globe','music','trophy','key','aperture']
      .map(key => '<label title="' + key + '"><input type="radio" aria-label="' + key +
        '" name="symbol" value="' + key + '" ' + ((r.symbol || 'check') === key ? 'checked' : '') +
        '>' + icon(key) + '</label>').join('') +
    '</div></fieldset><p>Roles decorate profiles. Only @decayindex has admin access.</p>'
}

// Preview uses local fixtures. No session changes or account writes.
function exampleData(action, p) {
  const me = { id:'example', display:'New explorer', badges:'[]', created:Date.now(), accent:'#ccfc84' }
  const publicMap = { id:'public', title:'Community map', kind:'public', owner:'yuyh', count:0 }
  switch (action) {
    case 'home': return { who:me.id, me, maps:[publicMap], inbox:[], referrals:[], ranks:[], permissions:[] }
    case 'map': return { spots:[], members:[] }
    case 'profile': return { person:me, ranks:[], spots:[], posts:[], followers:0, counts:{spots:0,posts:0} }
    case 'updates':return {rows:[],readUntil:0}
    case 'library':return {rows:[],more:false}
    case 'directory': return { users:[me], following:[], ranks:[] }
    case 'forum': return p.withAuthors ? {rows:[],users:[],ranks:user.ranks,posters:[]} : []
    default: throw Error('Example Account is read-only. Exit preview to use live data.')
  }
}
async function openExample() {
  exampleMode = true
  const exit = document.createElement('button')
  exit.id = 'exitExample'
  exit.textContent = 'Exit Example Account'
  exit.onclick = () => location.replace('/admin')
  $('app').append(exit)
  user = exampleData('home')
  titlebar()
  navigation()
  await maps('public')
  tour(false)
}
function tour(first) {
  const slides = [
    ['maps','Welcome to DecayIndex','Start with the community map. Search for a place worldwide or use My location. Switch between satellite, streets and 3D in Layers.'],
    ['library','Make a private shortlist','Use the bookmark on a spot to save it privately. Open My places for saved pins, places you’ve visited and spots you’ve added.'],
    ['layers','Choose who sees a pin','Tap the map to preview a pin. Use the plus next to the map name for a private collection or invite editors to a shared map. Import your own marker files at any time.'],
    ['finder','Read the evidence','Spot Finder compares local reports and records. Climb shows mapped structures. Check permissions and conditions. Risk colours are member reports, never clearance to enter.'],
    ['forum','Meet the community','Open the four-square menu for all features. Share photos in the forum, follow members and set your colours and motion in Account settings.'],
  ]
  const dialog = $('modal')
  if (first) dialog.addEventListener('close', () => {
    if (!exampleMode) api('introduced').catch(() => notify('Could not save tour progress.'))
  }, {once:true})
  function show(i) {
    const [symbol, title, body] = slides[i]
    popup('Getting started · ' + (i+1) + ' / ' + slides.length,
      '<div class="tour"><div class="tourTrack">' + slides.map(([key],index) =>
        '<span class="' + (index === i ? 'current' : '') + '">' + icon(key) + '</span>').join('') +
        '</div><h2>' + title + '</h2><p>' + body + '</p></div>' +
      '<div class="row">' + btn('tourBack', i ? 'Back' : 'Skip', 'plain') +
      btn('tourNext', i === slides.length-1 ? 'Finish' : 'Next →', 'primary fit') + '</div>')
    on('tourBack', () => i ? show(i-1) : dialog.close())
    on('tourNext', () => i === slides.length-1 ? dialog.close() : show(i+1))
  }
  show(0)
}

function pinColour(x,m) {
  return x.risk ? riskColors[x.risk] : m.kind === 'public' ? riskColors[0] : m.color || riskColors[0]
}
// Keep each map's choices for this page session, including trips to spot pages.
const mapFilters=new Map()
const placeTypes=["Industrial","Homes & estates","Hospitals & care","Schools & colleges","Military","Underground","Transport","Leisure & hotels","Shops & offices","Religion","Farms & rural","Historic ruins","Other"]
const spotTypeLabel=key=>placeTypes.includes(key)?key:'Uncategorised'
const placeSymbols=['factory','home','care','book','admin','tunnel','rail','lodging','store','church','farm','heritage','pin']
const placeTypeIcon=key=>icon(placeSymbols[placeTypes.indexOf(key)]||'pin')
function placePicker(key){
  return '<label for="placeType">Place type</label><select id="placeType" name="placeType">'+
    ['',...placeTypes].map(id=>'<option value="'+esc(id)+'" '+(id===key?'selected':'')+'>'+esc(spotTypeLabel(id))+'</option>').join('')+'</select>'
}
function spotFilterGroups(publicMap){
  const pair=(title,key,yes,no,test)=>[title,[[key,yes,test],['no'+key,no,r=>!test(r)]]]
  return [
    ['Map area',[['inView','In view',r=>r.inView]]],
    ['Reported difficulty',riskNames.map((label,i)=>['risk'+i,label,({x})=>(x.risk||0)===i])],
    ['Place type',[...placeTypes,''].map((key,i)=>['kind'+i,spotTypeLabel(key),r=>(r.x.placeType||'')===key])],
    ...(publicMap?[pair('My visits','visited','Been here','Not marked',r=>r.x.visited)]:[]),
    pair('My collection','saved','Saved','Not saved',r=>r.x.saved),
    pair('Added by','mine','My pins','Other members',r=>r.x.author===user.who),
    pair('Photos','photo','With photos','No photos',r=>r.x.photos?.length),
    pair('Notes','notes','With notes','No notes',r=>r.x.note?.trim()),
    pair('Discussion','comments','With comments','No comments',r=>r.x.discussed),
    ...(publicMap?[
      ['Community rating',[
        ['great','4+ stars',r=>r.x.average>=4],
        ['mid','3 to <4 stars',r=>r.x.average>=3&&r.x.average<4],
        ['low','Under 3 stars',r=>r.x.average>0&&r.x.average<3],
        ['none','No ratings',r=>!r.x.average]]],
      pair('My ratings','reviewed','Rated by me','Not rated by me',r=>r.x.reviewed)
    ]:[]),
    ['Last updated',['Last 24 hours','1–7 days','7–30 days','30+ days'].map((label,i)=>
      ['age'+i,label,({x},c,now)=>{const days=(now-x.updated)/86400000;return (days<1?0:days<7?1:days<30?2:3)===i}])],
    ['Distance from centre',['Under 1 km','1–5 km','5–20 km','20–50 km','50+ km'].map((label,i)=>
      ['km'+i,label,({x},centre)=>{const km=centre.distanceTo([x.lat,x.lon])/1000;return (km<1?0:km<5?1:km<20?2:km<50?3:4)===i}])]
  ]
}
function filtersMarkup() {
  const quick=[['inView','In view','frame'],['saved','Saved','library'],['photo','Photos','camera'],['mine','Mine','user']]
  if(active==='public')quick.push(['visited','Visited','check'])
  return '<div class="filterBar"><input id="filter" type="search" autocomplete="off" aria-label="Filter pins" placeholder="Filter spots">'+
    '<button type="button" id="spotFilters" class="action" aria-haspopup="dialog">'+icon('filter')+'<span>Filters</span></button></div>'+
    '<div id="pinQuick" class="chipRail">'+quick.map(([key,label,symbol])=>'<button type="button" data-quick="'+key+'" aria-pressed="false">'+icon(symbol)+label+'</button>').join('')+'</div>'+
    '<div id="activeFilters"></div>'+
    '<div class="mapSummary"><h2 id="visibleTotal" aria-live="polite"></h2>'+
    '<select id="sortPins" aria-label="Sort spots"><option value="recent">Latest</option><option value="rating">Top rated</option><option value="near">Nearest</option><option value="title">A–Z</option><option value="old">Oldest</option></select>'+
    actionButton('fitPins','frame','Fit spots on map','iconOnly',true)+'</div>'+
    '<div class="listOptions">'+(active==='public'?btn('bulkVisits','Manage visits','plain'):'')+btn('clearFilters','Clear all','plain')+'</div>'+
    '<div id="pinList" class="spotCards"></div>'+btn('morePins','Show more spots')
}
function editVisits(own,refresh) {
  popup('My spot visits',
    '<input type="search" id="visitSearch" placeholder="Search my public spots" aria-label="Search my public spots">'+
    '<div class="row">'+btn('allVisits','Select all','plain')+'<small id="visitCount" aria-live="polite"></small></div>'+
    '<div id="visitRows"></div><small>Been here shares your name with all members, including for earlier private visits. Not visited removes your visit. Ratings stay unchanged.</small>'+
    '<div class="row">'+btn('noVisits','Not visited')+btn('yesVisits','Been here','primary')+'</div>')
  const rows=$('visitRows'), all=$('allVisits'), search=$('visitSearch')
  const yes=$('yesVisits'), no=$('noVisits'), count=$('visitCount')
  const selected=new Set()
  let matches=own
  function update(){
    count.textContent=selected.size+' selected'+(selected.size>500?' · Max 500':'')
    yes.disabled=no.disabled=!selected.size||selected.size>500
    all.disabled=!matches.length
    all.textContent=matches.length&&matches.every(x=>selected.has(x))?'Deselect all':'Select all'
  }
  function render(){
    const query=search.value.trim().toLowerCase()
    matches=own.filter(x=>x.title.toLowerCase().includes(query))
    rows.innerHTML=matches.map((x,i)=>'<label><input type="checkbox" value="'+i+'" '+(selected.has(x)?'checked':'')+'><span>'+esc(x.title)+'<small>'+(x.visited?'✓ Been here':'Not marked')+' · '+date(x.updated)+'</small></span></label>').join('')||'<small>No matching spots</small>'
    update()
  }
  rows.onchange=e=>{
    const x=matches[+e.target.value]
    if(e.target.checked)selected.add(x)
    else selected.delete(x)
    update()
  }
  search.oninput=()=>{selected.clear();render()}
  all.onclick=()=>{
    if(matches.every(x=>selected.has(x)))selected.clear()
    else for(const x of matches)selected.add(x)
    render()
  }
  async function apply(visited){
    const changed=[...selected]
    yes.disabled=no.disabled=all.disabled=search.disabled=rows.inert=true
    try{
      await api('bulkVisits',{ids:changed.map(x=>x.id),visited})
      for(const x of changed)x.visited=Number(visited)
      refresh(changed)
      if(rows.isConnected)$('modal').close()
    }finally{
      search.disabled=rows.inert=false
      update()
    }
  }
  yes.onclick=()=>apply(true)
  no.onclick=()=>apply(false)
  render()
}
function bindFilters(spots, m) {
  const normalise=s=>s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  const search=$('filter'), order=$('sortPins')
  const state=mapFilters.get(m.id)||{keys:[],query:'',sort:'recent'}
  search.value=state.query
  order.value=state.sort
  const groups=spotFilterGroups(m.kind==='public')
  const labels=new Map(groups.flatMap(([title,options])=>options.map(([key,label])=>[key,label])))
  let picked=new Set(state.keys.filter(key=>labels.has(key)))
  on('spotFilters',()=>{
    popup('Filter spots','<input type="search" id="findFilter" placeholder="Find a filter" aria-label="Find a filter" maxlength="48" autocomplete="off">'+
      '<div id="spotChoices">'+groups.map(([title,options])=>
        '<fieldset><legend>'+esc(title)+'</legend>'+options.map(([key,label])=>
          '<label><input type="checkbox" value="'+key+'" '+(picked.has(key)?'checked':'')+'>'+
          (key.startsWith('risk')?'<i class="riskPoint" style="--risk:'+riskColors[+key.slice(4)]+'"></i>':'')+
          esc(label)+'</label>').join('')+'</fieldset>').join('')+
      '<p id="noFilters" hidden>No matching filters.</p>'+
      '<small>Distance is measured from the map centre.</small></div>'+
      '<div class="row">'+btn('resetSpots','Clear','plain')+btn('applySpots','Apply','primary')+'</div>')
    const choices=[...$('spotChoices').querySelectorAll('input')]
    $('findFilter').oninput=e=>{
      const value=normalise(e.target.value.trim())
      let found=0
      for(const group of document.querySelectorAll('#spotChoices fieldset')){
        const show=normalise(group.querySelector('legend').textContent).includes(value)
        for(const label of group.querySelectorAll('label'))label.hidden=!show&&!normalise(label.textContent).includes(value)
        group.hidden=!group.querySelector('label:not([hidden])')
        if(!group.hidden)found++
      }
      $('noFilters').hidden=found>0
    }
    const selection=()=>new Set(choices.filter(c=>c.checked).map(c=>c.value))
    function preview(){
      const draft=selection(), n=matching(draft).length
      $('applySpots').textContent='Show '+n+(n===1?' spot':' spots')
      $('resetSpots').disabled=!draft.size
    }
    $('spotChoices').onchange=preview
    on('resetSpots',()=>{for(const c of choices)c.checked=false;preview()})
    on('applySpots',()=>{picked=selection();$('modal').close();if(list.isConnected)draw()})
    preview()
  })
  const list = $('pinList'), pins = new Map()
  if ($('bulkVisits')) {
    const own=spots.filter(x=>x.author===user.who)
    $('bulkVisits').hidden=!own.length
    on('bulkVisits',()=>editVisits(own,changed=>{
      if (!list.isConnected) return
      for(const x of changed){
        if(pins.has(x))layer.removeLayer(pins.get(x))
        pins.delete(x)
      }
      draw()
    }))
  }
  const entries = spots.map(x => ({
    x, colour:pinColour(x,m),
    text:normalise([x.title,x.note,spotTypeLabel(x.placeType),'@'+x.author].join(' ')),
  }))
  let results, shown, pending
  function removeCanvas(){
    currentSpotCanvas?.destroy()
    currentSpotCanvas=null
  }
  function plot() {
    if(!reliefMap&&results.length>350){
      currentSpotCanvas ||= spotCanvas(x=>placePage(x.id))
      if(currentSpotCanvas){
        for(const pin of pins.values())layer.removeLayer(pin)
        pins.clear()
        currentSpotCanvas.paint(results)
        return
      }
    }
    removeCanvas()
    plotDots(pins, results, entry => entry.x, entry => entry.colour, x => placePage(x.id))
  }
  function more() {
    const batch = results.slice(shown,shown+40)
    list.insertAdjacentHTML('beforeend',batch.map(({x,distance},i)=>spotCard(x,'spot'+(shown+i),'',order.value==='near'?distance:undefined)).join(''))
    for (const {x} of batch) {
      const link=wireSpot(x,'spot'+shown++,()=>{
        if(picked.has('saved')||picked.has('nosaved'))draw()
      })
      const light=on=>currentSpotCanvas?currentSpotCanvas.highlight(x,on):pins.get(x)?.getElement?.()?.classList.toggle('pinHighlight',on)
      link.onpointerenter=link.onfocus=()=>light(true)
      link.onpointerleave=link.onblur=()=>light(false)
    }
    $('morePins').hidden = shown >= results.length
  }
  function matching(keys){
    const words=normalise(search.value.trim()).split(/\s+/), centre=map.getCenter(), now=Date.now()
    if(keys.has('inView')){
      const bounds=reliefMap?L.latLngBounds(reliefMap.getBounds().toArray().map(([x,y])=>[y,x])):map.getBounds()
      const middle=bounds.getCenter().lng
      for(const r of entries)r.inView=bounds.contains([r.x.lat,nearestLongitude(r.x.lon,middle)])
    }
    const tests=groups.map(([,options])=>options.filter(([key])=>keys.has(key))).filter(g=>g.length)
    return entries.filter(entry=>words.every(word=>entry.text.includes(word))&&tests.every(g=>g.some(([,label,test])=>test(entry,centre,now))))
  }
  function draw() {
    const q=search.value.trim()
    mapFilters.set(m.id,{keys:[...picked],query:search.value,sort:order.value})
    $('spotFilters').querySelector('span').textContent=picked.size?'Filters · '+picked.size:'Filters'
    const quick=$('pinQuick')
    quick.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(picked.has(b.dataset.quick))))
    $('activeFilters').innerHTML=[...picked].filter(key=>!quick.querySelector('[data-quick="'+key+'"]')).map(key=>'<button type="button" data-key="'+key+'" aria-label="Remove '+esc(labels.get(key))+'">'+esc(labels.get(key))+' ×</button>').join('')
    $('activeFilters').onclick=e=>{
      if(picked.delete(e.target.dataset.key))draw()
    }
    results=matching(picked)
    if (order.value === 'title')results.sort((a,b)=>a.x.title.localeCompare(b.x.title))
    if (order.value === 'old')results.reverse()
    if (order.value === 'rating') results.sort((a,b) => b.x.average - a.x.average)
    if (order.value === 'near') {
      const centre=map.getCenter()
      for (const r of results) r.distance = centre.distanceTo([r.x.lat,r.x.lon])
      results.sort((a,b) => a.distance - b.distance)
    }
    const count = results.length
    list.visibleIds=new Set(results.map(r=>r.x.id))
    if($('sheetCaption'))$('sheetCaption').textContent=count+(count===1?' spot':' spots')
    $('visibleTotal').textContent = (count === spots.length ? count : count+' of '+spots.length) +
      (spots.length === 1 ? ' spot' : ' spots')
    $('clearFilters').hidden = !(q || picked.size || order.value !== 'recent')
    $('fitPins').hidden = !count
    $('fitPins').title=count===spots.length?'Fit all spots on map':'Fit matches on map'
    list.innerHTML = count ? '' : blankState('finder','No matching spots','Move the map, try another search or clear your filters.')
    shown = 0
    more()
    plot()
  }
  search.oninput = () => {
    cancelAnimationFrame(pending)
    pending = requestAnimationFrame(() => { if (search.isConnected) draw() })
  }
  $('pinQuick').onclick=e=>{
    const key=e.target.closest('[data-quick]')?.dataset.quick
    if(!key)return
    if(!picked.delete(key)){picked.delete('no'+key);picked.add(key)}
    draw()
  }
  order.onchange = draw
  on('morePins', more)
  on('fitPins', () => {
    $('grip')?.dispatchEvent(new Event('lower'))
    fitSpots(results.map(r => r.x))
  })
  on('clearFilters', () => {
    search.value = ''
    picked.clear()
    order.value = 'recent'
    draw()
  })
  draw()
  const moved=()=>picked.has('inView')||order.value==='near'||[...picked].some(k=>k.startsWith('km'))?draw():plot()
  map.on('moveend terrainopen terrainclose',moved)
  stopPlot = () => {
    removeCanvas()
    cancelAnimationFrame(pending)
    map.off('moveend terrainopen terrainclose', moved)
  }
}

let reliefMap, terrainLoad, terrainRequest = 0, reliefTimeout
function chooseLayers(aerial, switchTiles) {
  const choices = [['air','Satellite'],['road','Streets'],['earth','3D buildings']]
  popup('Map layers', '<div class="layers">' + choices.map(([key,title]) =>
    '<button id="view-' + key + '" aria-pressed="' + (key === (reliefMap ? 'earth' : aerial ? 'air' : 'road')) +
    '"><span class="tileSample ' + key + '"></span>' + title + '</button>'
  ).join('') + '</div><p>Zoom in for buildings. Heights are estimates where measurements are missing. Rotate with right-drag or two fingers. Terrain requires WebGL and more data.</p>')
  for (const [key] of choices) on('view-'+key, () => {
    $('modal').close()
    if (key === 'earth') {
      if ($('terrain').hidden) openTerrain()
    } else {
      closeTerrain()
      if (aerial !== (key === 'air')) switchTiles()
    }
  })
}
function terrainLibrary() {
  if (!terrainLoad) terrainLoad = new Promise((resolve,reject) => {
    const css = document.createElement('link')
    css.rel = 'stylesheet'
    css.href = '/terrain/maplibre-gl.css'
    const script = document.createElement('script')
    script.src = '/terrain/maplibre-gl-csp.js'
    script.onload = () => {
      window.maplibregl.setWorkerUrl('/terrain/maplibre-gl-csp-worker.js')
      resolve(window.maplibregl)
    }
    script.onerror = () => { terrainLoad = null; reject(Error('3D unavailable')) }
    document.head.append(css,script)
  })
  return terrainLoad
}
// Keep clickable markers above the terrain and buildings. Reuse DOM nodes on pan.
const reliefPins = new Map()
let reliefFrame, pendingPick, syncingView = false
function refreshRelief() {
  if (!reliefMap || reliefFrame) return
  reliefFrame = requestAnimationFrame(() => {
    reliefFrame = 0
    if (!reliefMap) return
    const bounds = reliefMap.getBounds()
    const visible = new Set()
    map.eachLayer(point => {
      if (point.options?.icon?.options.className === 'nameAnchor') return
      if (!(point instanceof L.CircleMarker || point instanceof L.Marker)) return
      const {lng,lat} = point.getLatLng()
      if (!bounds.contains([lng,lat])) return
      visible.add(point)
      if (reliefPins.has(point)) {
        if (point.options.icon?.options.className === 'locationDot') reliefPins.get(point).setLngLat([lng,lat])
        return
      }
      const button = document.createElement('button')
      button.type = 'button'
      button.className = point.options.icon?.options.className?.includes('visitedDot') ? 'reliefPin visitedDot' : 'reliefPin'
      button.style.backgroundColor = point.options.fillColor || '#cdfb80'
      const label = point.options.title || point.getTooltip()?.getContent()?.textContent || 'My location'
      if (point.options.icon?.options.className === 'searchDestination') {
        button.classList.add('searchDestination')
        button.innerHTML='<i></i>'
      }
      button.title = label
      button.setAttribute('aria-label', label)
      button.onclick = e => {
        e.stopPropagation()
        clearTimeout(pendingPick)
        if (map.hasLayer(point)) point.fire('click',{latlng:point.getLatLng()})
      }
      const pin = new maplibregl.Marker({element:button,opacityWhenCovered:'1'})
        .setLngLat([lng,lat]).addTo(reliefMap)
      reliefPins.set(point,pin)
    })
    for (const [point,pin] of reliefPins) {
      if (visible.has(point)) continue
      pin.remove()
      reliefPins.delete(point)
    }
  })
}
function followLeaflet() {
  if (syncingView || !reliefMap) return
  const c = map.getCenter()
  reliefMap.easeTo({center:[c.lng,c.lat],zoom:map.getZoom()-1,duration:reduced()?0:330})
}
function followTerrain() {
  if (!reliefMap || syncingView) return
  const {lng,lat} = reliefMap.getCenter()
  syncingView = true
  try { map.setView([lat,lng], Math.round(reliefMap.getZoom()+1), {animate:false}) }
  finally { syncingView = false }
}
function terrainClick(e) {
  const view = reliefMap
  clearTimeout(pendingPick)
  if (e.originalEvent.target.closest('.reliefPin')) return
  if (page !== 'maps') return
  const version = sequence
  pendingPick = setTimeout(() => {
    if (view === reliefMap && version === sequence && !document.querySelector('dialog[open]'))
      previewPin(e.lngLat)
  }, 300)
}
function closeTerrain() {
  terrainRequest++
  clearTimeout(reliefTimeout)
  $('terrain').hidden = true
  if (!reliefMap) return
  clearTimeout(pendingPick)
  map.off('moveend', followLeaflet)
  map.off('layeradd layerremove', refreshRelief)
  followTerrain()
  for (const pin of reliefPins.values()) pin.remove()
  reliefPins.clear()
  reliefMap.remove()
  reliefMap = null
  map.fire('terrainclose')
}
async function openTerrain() {
  const id = ++terrainRequest
  const status = $('terrainStatus')
  $('terrain').hidden = false
  status.hidden = false
  status.textContent = 'Loading terrain…'
  on('flatMap',closeTerrain)
  $('flatMap').focus()
  const fail = () => {
    if (id !== terrainRequest) return
    closeTerrain()
    notify('3D could not load. Check your connection and WebGL support. The 2D map is still available.')
  }
  reliefTimeout = setTimeout(fail, 24000)
  try {
    const gl = await terrainLibrary()
    if (id !== terrainRequest) return
    const c = map.getCenter()
    const view = reliefMap = new gl.Map({
      container:'relief', center:[c.lng,c.lat], zoom:Math.max(15,map.getZoom()-1), pitch:54, bearing:-20,
      maxPitch:76, maxZoom:18, pixelRatio:liteMode()?1:Math.min(devicePixelRatio,1.6),
      attributionControl:false,
      style:{version:8,sources:{
        imagery:{type:'raster', tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],tileSize:256,maxzoom:18,attribution:'Esri · Maxar · Earthstar Geographics · GeoNames'},
        elevation:{type:'raster-dem',tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],encoding:'terrarium',tileSize:256,maxzoom:13,attribution:'Elevation · Mapzen / AWS Terrain Tiles'},
        buildings:{type:'vector',url:'https://tiles.openfreemap.org/planet',
          attribution:'<a href="https://openfreemap.org">OpenFreeMap</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'},
      },terrain:{source:'elevation',exaggeration:1.3},layers:[
        {id:'aerial',source:'imagery',type:'raster'},
        {
          id:'buildings',type:'fill-extrusion',source:'buildings','source-layer':'building',
          minzoom:13,filter:['!=',['get','hide_3d'],true],
          paint:{
            'fill-extrusion-height':['coalesce',['get','render_height'],6],
            'fill-extrusion-base':['coalesce',['get','render_min_height'],0],
            'fill-extrusion-color':['interpolate',['linear'],['coalesce',['get','render_height'],6],
              0,'#c7c4b5',16,'#e7e1cf',60,'#b8cacf',145,'#9bbacc'],
            'fill-extrusion-opacity':['interpolate',['linear'],['zoom'],13,0,14.5,.90],
            'fill-extrusion-vertical-gradient':true,
          },
        },
      ]},
    })
    map.closePopup()
    map.fire('terrainopen')
    map.on('layeradd layerremove', refreshRelief)
    map.on('moveend', followLeaflet)
    view.on('moveend', followTerrain)
    view.on('click', terrainClick)
    view.on('movestart', () => clearTimeout(pendingPick))
    view.on('dblclick', () => clearTimeout(pendingPick))
    view.on('load', refreshRelief)
    placeLabels(view,true)
    view.on('moveend', refreshRelief)
    view.on('style.load', refreshRelief)
    view.addControl(new gl.AttributionControl({compact:true}), 'bottom-right')
    // Initialise the compact attribution button as soon as providers appear.
    // The initial load event can take seconds on mobile. Leave user toggles alone.
    const attribution = $('relief').querySelector('details.maplibregl-ctrl-attrib')
    function compactCredit(){
      if(!attribution?.classList.contains('maplibregl-compact'))return
      view.off('render',compactCredit)
      if(attribution.open && attribution.classList.contains('maplibregl-compact-show'))
        attribution.querySelector('summary').click()
    }
    view.on('render',compactCredit)
    compactCredit()
    view.addControl(new gl.NavigationControl({visualizePitch:true}))
    followTerrain()
    view.on('webglcontextlost',fail)
    const ready = new Set()
    view.on('sourcedata', e => {
      if (e.tile && e.tile.state === 'loaded') ready.add(e.sourceId)
      if (view === reliefMap && !status.hidden && ready.has('imagery') && ready.has('elevation')) {
        clearTimeout(reliefTimeout)
        status.hidden = true
      }
    })
    let warned = false
    view.on('error', e => {
      if (!warned && e.sourceId === 'buildings') {
        warned = true
        notify('Some building outlines could not load. Terrain remains available.')
      }
      if (!status.hidden) status.textContent = 'Waiting for map tiles…'
    })
  } catch { fail() }
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('terrain').hidden && !document.querySelector('dialog[open]')) closeTerrain()
})

function badgeControls(r) {
  return '<div class="rolePaint"><label>Colour<input type="color" name="color" value="' +
    (r.color || '#95d6ff') + '"></label><label id="endColour">Fade to<input type="color" name="gradient" value="' +
    (r.gradient || '#e29aff') + '"></label><label><input type="checkbox" name="blend" ' +
    (r.gradient ? 'checked' : '') + '> Gradient</label></div><div id="rankPreview"></div>'
}
const posterRanks=[
  {title:'Top Poster', symbol:'crown', color:'#fff19b', gradient:'#ffa15d'},
  {title:'Top 5 Poster', symbol:'trophy', color:'#e5f3ff', gradient:'#8dbaff'},
  {title:'Top 10 Poster', symbol:'star', color:'#f5bfff', gradient:'#b9a2ff'}
]
const posterTier=pos=>pos===1?0:pos<=5?1:2
function posterBadge(id){
  const pos=user.posters?.findIndex(p=>p.author===id)??-1
  return pos<0?'':badge(posterRanks[posterTier(pos+1)])
}
const mediaSites = {
  Instagram:'https://www.instagram.com/', TikTok:'https://www.tiktok.com/@',
  YouTube:'https://www.youtube.com/@', X:'https://x.com/', GitHub:'https://github.com/',
}
function mediaButton(id) {
  if (exampleMode || user.mediaState === 'approved') return ''
  if (user.mediaState === 'pending') return '<p class="accent">Media application pending</p>'
  return (user.mediaState === 'declined' ? '<p>Media application declined. You can reapply.</p>' : '') +
    btn(id,'Apply for Media role')
}
function mediaForm(fromProfile) {
  popup('Apply for Media',
    '<p>Share your public creator handle with the owner for review. This won’t add a social link to your profile.</p>' +
    form('mediaForm','<label>Platform<select name="platform">' +
      Object.keys(mediaSites).map(site => '<option>' + site + '</option>').join('') +
      '</select></label><label>Social media username<input required name="username" maxlength="61" placeholder="@username" autocapitalize="none"></label>',
      'Send application'))
  submit('mediaForm', async data => {
    await api('applyMedia', data)
    user.mediaState = 'pending'
    $('modal').close()
    if (fromProfile || page === 'profile') await profile()
    notify('Media application sent')
  })
}
function mediaQueue(box,d,run) {
  const role = d.ranks.find(r => r.title.toLowerCase() === 'media')
  const rights = JSON.parse(role?.permissions || '[]').map(k => roleGrants[k]).filter(Boolean)
  box.innerHTML = (role ? '<p>Approvals grant ' + badge(role) + ' ' +
    (rights.length ? rights.join(' · ') : 'Badge only') + '</p>' :
    '<p>First approval creates a Media badge without permissions.</p>') +
    (d.mediaRequests.map((x,i) => '<article><strong>@' + esc(x.who) + '</strong> · ' +
      date(x.created) + '<p>' + ext(mediaSites[x.platform] + encodeURIComponent(x.username),
      x.platform + ' · @' + x.username + ' ↗') + '</p><div class="row">' +
      btn('grantMedia'+i,'Approve','primary') + btn('denyMedia'+i,'Decline','danger wide') +
      '</div></article>').join('') || empty('All caught up','No pending Media applications.'))
  d.mediaRequests.forEach((x,i) => {
    const decide = decision => run('reviewMedia',{name:x.who,created:x.created,decision,
      role:role?.id || '', permissions:role?.permissions || '[]'})
    on('grantMedia'+i, () => {
      if (!rights.length || confirm('Grant @'+x.who+' these permissions? '+rights.join(', '))) return decide('approve')
    })
    on('denyMedia'+i, () => decide('decline'))
  })
}
