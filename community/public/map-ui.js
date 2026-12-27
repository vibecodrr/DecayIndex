// UK settlement and area centres derived from GeoNames (CC BY 4.0).
let ukNames
async function placeLabels(view,gl=false){
  try {
    const {towns,counties}=await(ukNames ||= fetch('/uk-labels.json').then(r=>r.json()))
    const credit='<a href="https://www.geonames.org/">GeoNames</a>'
    if(!gl)view.attributionControl.addAttribution(credit)
    const markers = new Map(), major = towns.filter(t => t[3]===5)
    let frame
    function paint(){
      frame = 0
      const active = new Set()
      if(gl ? view!==reliefMap : reliefMap || $('map').classList.contains('streets')){
        markers.forEach(m=>m.remove())
        markers.clear()
        return
      }
      const z=view.getZoom(),bounds=view.getBounds(),used=[]
      function add(record,area){
        const [name,lat,lng,min] = record
        if(active.size>=65 || z<min || !bounds.contains(gl?[lng,lat]:[lat,lng]))return
        const {x,y}=gl?view.project([lng,lat]):view.latLngToContainerPoint([lat,lng])
        const half=name.length*(area?4.7:3.9)+10
        if(used.some(p=>Math.abs(p.x-x)<p.half+half && Math.abs(p.y-y)<27))return
        used.push({x,y,half})
        active.add(record)
        if(markers.has(record))return
        const el=document.createElement('span')
        el.className='ukName'+(area?' county':'')
        el.textContent=name
        const mark=gl?new maplibregl.Marker({element:el}).setLngLat([lng,lat]):
          L.marker([lat,lng],{interactive:false,keyboard:false,pane:'overlayPane',
            icon:L.divIcon({className:'nameAnchor',html:el,iconSize:[0,0]})})
        markers.set(record,mark.addTo(view))
      }
      if(z<16)major.forEach(t=>add(t,false))
      if(z>=6&&z<11)counties.forEach(c=>add(c,true))
      if(z<16)towns.forEach(t=>{if(t[3]!==5)add(t,false)})
      for(const [record,m] of markers) if(!active.has(record)){
        m.remove()
        markers.delete(record)
      }
    }
    const schedule = () => { if(!frame) frame = requestAnimationFrame(paint) }
    if(gl)view.on('moveend',schedule)
    else view.on('moveend resize terrainopen terrainclose basemapchange',schedule)
    paint()
  }catch{ /* The map remains usable when the optional label file is unavailable. */ }
}

function bindSheet(k){
  const sheet=$('panel'),grip=$('grip'),content=sheet.querySelector('.content')
  const modes=['peek','normal','expanded']
  const initial=k==='maps'&&sessionStorage.getItem('mapSheet')==='peek'?0:1
  let step=initial,start,dragged=false,frame,offset=0,full=0,settling
  grip.innerHTML='<span id="sheetCaption">'+({maps:'Spots',high:'Climb',finder:'Spot Finder'})[k]+'</span><span class="sheetChevron" aria-hidden="true"></span>'
  function snap(next){
    step=Math.min(2,Math.max(0,next))
    sheet.classList.toggle('peek',step===0)
    sheet.classList.toggle('expanded',step===2)
    content.scrollTop=0
    sheet.scrollTop=0
    grip.setAttribute('aria-expanded',String(step===2))
    grip.setAttribute('aria-label',step===2?'Lower panel':step===0?'Show map panel':'Expand panel or drag down to minimise')
    if(k==='maps')sessionStorage.setItem('mapSheet',modes[step])
  }
  function draw(){
    frame=0
    if(!grip.isConnected)return
    sheet.style.translate='0 '+offset+'px'
    sheet.style.clipPath='inset(0 0 '+offset+'px round 22px)'
  }
  function stopAnimation(){
    cancelAnimationFrame(frame)
    frame=0
    settling?.cancel()
    settling=null
  }
  function finish(next){
    stopAnimation()
    sheet.style.removeProperty('translate')
    sheet.style.removeProperty('clip-path')
    sheet.classList.remove('dragging')
    snap(next)
    start=null
    if(reduced()||!full||!grip.isConnected)return
    const target=full-sheet.offsetHeight
    if(Math.abs(target-offset)<2)return
    sheet.classList.add('dragging')
    const pose=y=>({translate:'0 '+y+'px',clipPath:'inset(0 0 '+y+'px round 22px)'})
    settling=sheet.animate([pose(offset),pose(target)],{id:'sheet-snap',
      duration:liteMode()?182:Math.min(360,210+Math.abs(target-offset)*.25),
      easing:'cubic-bezier(.18,.82,.25,1)'})
    settling.onfinish=()=>{
      if(grip.isConnected)sheet.classList.remove('dragging')
      settling=null
    }
  }
  function height(){
    if(!settling)return sheet.offsetHeight
    const translate=getComputedStyle(sheet).translate.split(' ')
    return full-(parseFloat(translate[1])||0)
  }
  function move(next){
    if(!grip.isConnected||getComputedStyle(grip).display==='none')return
    const previous=height()
    stopAnimation()
    if(next===step||reduced()){
      full=0
      finish(next)
      return
    }
    sheet.classList.add('dragging')
    full=sheet.offsetHeight
    offset=full-previous
    finish(next)
  }
  grip.addEventListener('expand',()=>move(2))
  grip.addEventListener('lower',()=>move(1))
  grip.addEventListener('peek',()=>move(0))
  snap(initial)
  grip.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return
    const h=height()
    if(settling){stopAnimation();offset=full-h;draw()}
    start={y:e.clientY,h,id:e.pointerId,time:e.timeStamp}
    dragged=sheet.classList.contains('dragging')
    grip.setPointerCapture(e.pointerId)
  }
  grip.onpointermove=e=>{
    if(!start||start.id!==e.pointerId)return
    const dy=start.y-e.clientY
    if(!dragged){
      if(Math.abs(dy)<5)return
      dragged=true
      sheet.classList.add('dragging')
      full=sheet.offsetHeight
    }
    offset=Math.min(full-42,Math.max(0,full-start.h-dy))
    if(!frame)frame=requestAnimationFrame(draw)
  }
  grip.onpointerup=e=>{
    if(!start||start.id!==e.pointerId)return
    const delta=start.y-e.clientY
    if(dragged){
      const speed=Math.abs(delta)/Math.max(1,e.timeStamp-start.time)
      const skip=Math.abs(delta)>innerHeight*.35||(speed>1.2&&Math.abs(delta)>96)
      finish(Math.abs(delta)<16?step:step+Math.sign(delta)*(skip?2:1))
    }else start=null
  }
  grip.onpointercancel=()=>{if(start)finish(step)}
  grip.onlostpointercapture=grip.onpointercancel
  grip.onclick=e=>{if(!dragged||!e.detail)move(step===2?1:step+1);dragged=false}
  grip.onkeydown=e=>{
    const to={ArrowUp:step+1,ArrowDown:step-1,Home:0,End:2}
    if(Object.hasOwn(to,e.key)){e.preventDefault();move(Math.max(0,Math.min(2,to[e.key])))}
  }
}

function bindDock(nav) {
  const buttons = Array.from(nav.querySelectorAll('button'))
  let press, timer, hover, suppress = false
  function preview(x) {
    const {left, pitch} = press
    const index = Math.max(0, Math.min(buttons.length - 1, (x-left)/pitch))
    const next = buttons[Math.round(index)]
    if (next !== hover) {
      hover?.classList.remove('preview')
      hover = next
      hover.classList.add('preview')
      nav.dataset.label = hover.title
    }
    nav.style.setProperty('--slide', (index*pitch)+'px')
    nav.style.setProperty('--label-x', Math.max(67,Math.min(press.width-67,x-press.edge))+'px')
    nav.classList.add('sliding')
  }
  function clear() {
    clearTimeout(timer)
    hover?.classList.remove('preview')
    hover = press = null
    nav.classList.remove('sliding')
    delete nav.dataset.label
  }
  nav.onpointerdown = e => {
    const button = e.target.closest('button')
    if (!button || !e.isPrimary || e.button !== 0) return
    suppress = false
    const rect = nav.getBoundingClientRect()
    const first = buttons[0].getBoundingClientRect()
    press = {id:e.pointerId,x:e.clientX,left:first.left+first.width/2,pitch:first.width,
      edge:rect.left,width:rect.width,top:rect.top,bottom:rect.bottom}
    button.setPointerCapture(e.pointerId)
    timer = setTimeout(()=>preview(e.clientX),160)
  }
  nav.onpointermove = e => {
    if (!press || e.pointerId !== press.id) return
    if (hover || Math.abs(e.clientX-press.x)>5) {
      clearTimeout(timer)
      preview(e.clientX)
    }
  }
  nav.onpointerup = e => {
    if (!press || e.pointerId !== press.id) return
    const outside = e.clientY < press.top-36 || e.clientY > press.bottom+24 ||
      e.clientX < press.edge-15 || e.clientX > press.edge+press.width+15
    if (hover) preview(e.clientX)
    const target = hover
    suppress = !!target || outside
    clear()
    if (target && !outside) target.click()
  }
  nav.onpointercancel = nav.onlostpointercapture = e => {
    if (press && e.pointerId === press.id) clear()
  }
  nav.oncontextmenu = e => e.preventDefault()
  nav.onselectstart = () => false
  nav._dockEvents?.abort()
  nav._dockEvents = new AbortController()
  nav.addEventListener('click', e => {
    if (suppress && e.detail) {
      e.stopImmediatePropagation()
      e.preventDefault()
      suppress = false
    }
  },{capture:true,signal:nav._dockEvents.signal})
}

// Only keep the latest search in this tab. A different account cannot restore it.
let previousResearch
function openFinder(view){
  const last=previousResearch?.who===user.who?previousResearch:null
  panel('finder','<div class="researchHead"><h2>Spot Finder</h2><span>UK</span>'+
    actionButton('frameArea','frame','Frame area','plain')+'</div>'+
    '<p class="finderIntro">Move the map to centre the search area.</p>'+
    '<div class="researchActions"><select id="width" aria-label="Search width">'+
    [2,5,10].map(km=>'<option value="'+km+'" '+(km===5?'selected':'')+'>'+km+' km across</option>').join('')+
    '</select>'+actionButton('run','finder','Search area','primary fit')+'</div>'+
    '<div id="results"></div>'+
    (last?btn('restoreScan','Last search · '+(last.data.locality||last.params.km+' km area'),'wide'):'')+
    '<div class="finderHelp"><p>Compare local news, heritage records and map data. These are research leads. Check current use and access with the owner.</p>'+
    '<a class="lab" href="/lab/'+(installed?'?standalone=1':'')+'">'+icon('layers')+'Deep scan &amp; visual tools '+icon('arrow')+'</a></div>')
  const results=$('results'),run=$('run'),width=$('width'),frame=$('frameArea')
  let area,controller,interval,activeResult=false
  function centre(){
    const c=reliefMap?.getCenter()||map.getCenter()
    return {lat:c.lat,lon:L.Util.wrapNum(c.lng,[-180,180],true),km:Number(width.value)}
  }
  function areaBounds({lat,lon,km}){
    const dy=km/222.64,dx=dy/Math.max(.001,Math.cos(lat*Math.PI/180))
    return L.latLngBounds([[lat-dy,lon-dx],[lat+dy,lon+dx]])
  }
  function drawArea(){
    if(!results.isConnected)return
    const params=centre(),bounds=areaBounds(params)
    if(reliefMap||activeResult||Math.abs(params.lat)>85||map.getZoom()<7){
      area?.remove()
      area=null
      return
    }
    if(!area)area=L.rectangle(bounds,{interactive:false,weight:2,fillOpacity:.08,dashArray:'6 5',
      color:getComputedStyle(document.documentElement).getPropertyValue('--lime').trim()||'#c3ef87'}).addTo(map)
    else area.setBounds(bounds)
  }
  function frameBounds(params,zoom=false){
    map.fire('manualdestination')
    const bounds=areaBounds(params)
    const width=innerWidth<=820?innerWidth*.85:Math.max(innerWidth-840,innerWidth*.45)
    const height=Math.max(innerHeight*.33,Math.min(innerHeight-420,innerHeight*.64))
    const next=map.getBoundsZoom(bounds,false,[Math.max(0,innerWidth-width),Math.max(0,innerHeight-height)])
    if(reliefMap)reliefMap.easeTo({center:[params.lon,params.lat],zoom:Math.max(0,next-1),duration:reduced()?0:450})
    else map.stop().setView([params.lat,params.lon],next,{animate:zoom&&!reduced()&&Math.abs(map.getZoom()-next)<=2})
  }
  function showArea(){
    activeResult=false
    drawArea()
    $('grip')?.dispatchEvent(new Event('lower'))
    frameBounds(centre(),true)
  }
  const handoff=receiveArea('finder',user.who)
  document.querySelector('.finderHelp .lab').addEventListener('click',()=>sendAreaTo('research',user.who,centre()))
  if(handoff){
    width.value=String([2,5,10].find(k=>k>=handoff.km)||10)
    frameBounds({...handoff,km:Number(width.value)})
  }
  frame.onclick=showArea
  width.onchange=showArea
  map.on('moveend terrainopen terrainclose showbase',drawArea)
  drawArea()
  stopPlot=()=>{
    controller?.abort()
    clearInterval(interval)
    map.off('moveend terrainopen terrainclose showbase',drawArea)
    area?.remove()
  }
  function display(data,params,time){
    activeResult=true
    drawArea()
    layer.clearLayers()
    const sources=data.status||[],success=sources.filter(x=>!x.error).length
    const articles=data.articles||[]
    const rows=data.rows.map((x,i)=>({...x,i,km:map.distance([params.lat,params.lon],[x.lat,x.lon])/1000,
      references:new Set((x.evidence||[]).map(e=>e.url||e.title).filter(Boolean)).size}))
    results.innerHTML='<div class="researchReport"><div class="reportHeading"><div><small>'+esc(data.locality||'Search results')+
      ' · '+params.km+' km</small><h3>'+rows.length+(rows.length===1?' lead':' leads')+'</h3></div>'+
      actionButton('frameScan','frame','Show area','plain',true)+'</div>'+
      '<p>'+timeStamp(time)+(sources.length?' · '+success+' of '+sources.length+' sources responded':'')+'</p>'+
      (sources.length?'<details><summary>Source status</summary>'+sources.map(source=>'<div class="sourceCheck"><span>'+esc(source.source)+'</span>'+
        '<b>'+(source.error?'Unavailable':(source.count||0)+' found')+'</b></div>').join('')+'</details>':'')+
      (articles.length?'<details class="localNews"><summary>More headlines · '+articles.length+'</summary>'+
        articles.map(x=>'<p>'+ext(x.url,x.title)+'</p>').join('')+'</details>':'')+'</div>'+
      (rows.length?
        '<div class="leadOptions"><input id="leadFilter" type="search" placeholder="Filter leads" aria-label="Filter results by name or source" maxlength="90">'+
        '<select id="leadOrder" aria-label="Sort results"><option value="relevance">Relevance</option><option value="near">Nearest</option><option value="evidence">Most links</option></select></div>'+
        '<div id="finderList"></div>':
        blankState('finder','No mapped leads here','Try a wider search or check the headlines for clues.',btn('tryWider',params.km===10?'Move the map':'Widen search','fit')))
    on('frameScan',()=>{width.value=String(params.km);$('grip')?.dispatchEvent(new Event('lower'));frameBounds(params)})
    on('tryWider',()=>{width.value=String(params.km===2?5:10);showArea()})
    if(rows.length){
      const list=$('finderList'),search=$('leadFilter'),order=$('leadOrder')
      function draw(){
        const q=search.value.trim().toLowerCase()
        const matches=rows.filter(x=>!q||[x.name,x.info,...x.reasons||[],...(x.evidence||[]).map(e=>e.title)].join(' ').toLowerCase().includes(q))
        if(order.value==='near')matches.sort((a,b)=>a.km-b.km)
        if(order.value==='evidence')matches.sort((a,b)=>b.references-a.references)
        layer.clearLayers()
        list.innerHTML=matches.map((x,i)=>'<button class="leadRow" id="lead'+i+'" type="button"><span class="leadTop">'+
          '<b>'+esc(x.name)+'</b>'+icon('arrow')+'</span><span>'+esc(x.info||x.reasons?.[0]||'Public record')+'</span>'+
          '<small>'+x.km.toFixed(1)+' km from centre'+(x.references?' · '+x.references+(x.references===1?' link':' links'):'')+'</small></button>').join('')||
          '<p>No leads match this filter.</p>'+btn('resetLeads','Clear filter','fit')
        on('resetLeads',()=>{search.value='';draw()})
        matches.forEach((x,i)=>{
          on('lead'+i,()=>view(x))
          marker(x,()=>view(x))
        })
      }
      search.oninput=draw
      order.onchange=draw
      draw()
    }
    frameBounds(params)
    revealResults(results)
  }
  on('restoreScan',()=>{
    $('restoreScan').remove()
    width.value=String(last.params.km)
    display(last.data,last.params,last.time)
  })
  run.onclick=async()=>{
    if(controller)return
    const params=centre()
    const request=controller=new AbortController()
    const start=Date.now()
    run.disabled=width.disabled=true
    $('restoreScan')?.remove()
    layer.clearLayers()
    activeResult=false
    drawArea()
    results.innerHTML='<div class="scanProgress"><div class="busy"></div><span role="status">Checking public sources…</span>'+
      '<span id="elapsed">0s</span>'+btn('stopScan','Cancel','plain')+'</div>'
    interval=setInterval(()=>{if($('elapsed'))$('elapsed').textContent=Math.floor((Date.now()-start)/1000)+'s'},1000)
    on('stopScan',()=>request.abort())
    revealResults(results)
    try{
      const data=await api('find',params,true,request.signal)
      if(!results.isConnected||request.signal.aborted)return
      previousResearch={who:user.who,data,params,time:Date.now()}
      display(data,params,previousResearch.time)
    }catch(e){
      if(!results.isConnected)return
      results.innerHTML=request.signal.aborted?'<p>Search cancelled.</p>':
        blankState('cloud','Search unavailable',e.message,btn('retryScan','Try again','fit'))
      on('retryScan',()=>run.click())
      revealResults(results)
    }finally{
      clearInterval(interval)
      controller=null
      run.disabled=width.disabled=false
    }
  }
}

// A small, non-interactive, on-demand thumbnail for public spots without photos.
// Static tiles avoid a second Leaflet instance and expose no private map lookups.
function bindPlaceMap(spot){
  const button=$('placeMap')
  if(!button)return
  button.onclick=()=>$('backMap').click()
  const tiles=button.firstElementChild
  const z=15,world=2**z
  const centre=map.project([spot.lat,spot.lon],z)
  let width=0
  const paint=()=>{
    const w=tiles.clientWidth, h=tiles.clientHeight
    if(!w||!h||width===w)return
    width=w
    const x0=Math.round(centre.x-w/2),y0=Math.round(centre.y-h/2)
    const part=document.createDocumentFragment()
    for(let col=Math.floor(x0/256);col*256<x0+w;col++)
      for(let row=Math.floor(y0/256);row*256<y0+h;row++){
        if(row<0||row>=world)continue
        const img=new Image()
        img.alt=''
        img.decoding='async'
        img.fetchPriority='low'
        img.referrerPolicy='no-referrer'
        img.style.left=col*256-x0+'px'
        img.style.top=row*256-y0+'px'
        img.onload=()=>img.classList.add('loaded')
        img.onerror=()=>img.remove()
        img.src=L.Util.template(satelliteSource,{z,x:(col+world)%world,y:row})
        part.append(img)
      }
    tiles.replaceChildren(part)
  }
  const sizing=typeof ResizeObserver!=='undefined'?new ResizeObserver(paint):null
  sizing?.observe(tiles)
  paint()
  stopPlot=()=>sizing?.disconnect()
}

// Dense maps still draw one dot per pin. A shared bitmap and a small hit grid
// avoid creating thousands of Leaflet layers, popup nodes and event handlers.
let currentSpotCanvas
function spotCanvas(open){
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  const pane=map.getPane('memberSpots')||map.createPane('memberSpots')
  pane.style.zIndex='590'
  pane.style.pointerEvents='none'
  canvas.className='atlasCanvas leaflet-zoom-hide'
  canvas.setAttribute('aria-hidden','true')
  pane.append(canvas)
  const target=document.createElement('i')
  target.className='spotTarget leaflet-zoom-hide'
  target.hidden=true
  pane.append(target)
  const cells=new Map(),positions=new Map()
  const stride=30
  let origin,cols,tip,hovered
  function out(){
    tip?.remove()
    tip=null
    hovered=null
    map.getContainer().classList.remove('overSpot')
    target.hidden=true
  }
  function highlight(spot,on){
    const p=positions.get(spot)
    if(!on||!p){target.hidden=true;return}
    L.DomUtil.setPosition(target,L.point(p.x+origin.x,p.y+origin.y))
    target.hidden=false
  }
  function paint(entries){
    out()
    cells.clear()
    positions.clear()
    const {x:w,y:h}=map.getSize()
    const pad=liteMode()?64:120
    const width=w+2*pad,height=h+2*pad,scale=liteMode()?1:Math.min(devicePixelRatio||1,2)
    cols=Math.ceil(width/stride)
    origin=map.containerPointToLayerPoint([-pad,-pad])
    L.DomUtil.setPosition(canvas,origin)
    const iw=Math.ceil(width*scale),ih=Math.ceil(height*scale)
    if(canvas.width!==iw||canvas.height!==ih){
      canvas.width=iw
      canvas.height=ih
      canvas.style.width=width+'px'
      canvas.style.height=height+'px'
    }
    ctx.setTransform(scale,0,0,scale,0,0)
    ctx.clearRect(0,0,width,height)
    const middle=map.getCenter().lng
    const bounds=map.getBounds().pad(pad/Math.max(1,Math.min(w,h)))
    const groups=new Map(),visits=[]
    for(const {x:spot,colour} of entries){
      const lon=nearestLongitude(spot.lon,middle)
      if(lon<bounds.getWest()||lon>bounds.getEast()||spot.lat<bounds.getSouth()||spot.lat>bounds.getNorth())continue
      const pt=map.latLngToLayerPoint([spot.lat,lon])
      const x=pt.x-origin.x,y=pt.y-origin.y
      if(x<0||x>=width||y<0||y>=height)continue
      const p={x,y,spot}
      positions.set(spot,p)
      const key=Math.floor(y/stride)*cols+Math.floor(x/stride)
      if(!cells.has(key))cells.set(key,[])
      cells.get(key).push(p)
      if(spot.visited){visits.push({...p,colour});continue}
      if(!groups.has(colour))groups.set(colour,[])
      groups.get(colour).push(p)
    }
    ctx.strokeStyle='#142016'
    ctx.lineWidth=1.5
    for(const [colour,points] of groups){
      ctx.fillStyle=colour
      ctx.beginPath()
      for(const {x,y} of points){
        ctx.moveTo(x+6,y)
        ctx.arc(x,y,6,0,Math.PI*2)
      }
      ctx.fill()
      ctx.stroke()
    }
    for(const {x,y,colour} of visits){
      ctx.beginPath()
      ctx.arc(x,y,8,0,Math.PI*2)
      ctx.fillStyle=colour
      ctx.fill()
      ctx.strokeStyle='#142016'
      ctx.lineWidth=1.6
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x-4,y)
      ctx.lineTo(x-1,y+3)
      ctx.lineTo(x+4,y-3)
      ctx.lineWidth=3.4
      ctx.stroke()
      ctx.strokeStyle='#fff'
      ctx.lineWidth=1.8
      ctx.stroke()
    }
    canvas.dataset.pins=String(positions.size)
  }
  function hit(event){
    if(!origin||!event.layerPoint)return
    const x=event.layerPoint.x-origin.x,y=event.layerPoint.y-origin.y
    const col=Math.floor(x/stride),row=Math.floor(y/stride)
    let best,limit=matchMedia('(pointer:coarse)').matches?18**2:10**2
    for(let r=row-1;r<=row+1;r++)for(let c=col-1;c<=col+1;c++){
      if(c<0||c>=cols||r<0)continue
      const bucket=cells.get(r*cols+c)
      if(!bucket)continue
      for(const p of bucket){
        const distance=(x-p.x)**2+(y-p.y)**2
        if(distance<limit){limit=distance;best=p}
      }
    }
    return best
  }
  function hover(e){
    if(e.originalEvent?.buttons)return
    const chosen=hit(e)
    if(chosen===hovered)return
    out()
    if(!chosen)return
    hovered=chosen
    highlight(chosen.spot,true)
    const name=document.createElement('span')
    name.textContent=chosen.spot.title
    map.getContainer().classList.add('overSpot')
    tip=L.tooltip({direction:'top',offset:[0,-10]}).setLatLng(
      map.layerPointToLatLng([origin.x+chosen.x,origin.y+chosen.y])
    ).setContent(name).addTo(map)
  }
  if(matchMedia('(hover:hover)').matches)map.on('mousemove',hover)
  map.on('mouseout movestart',out)
  return {paint,highlight,
    openAt(e){
      const chosen=hit(e)
      if(!chosen)return false
      open(chosen.spot)
      return true
    },
    destroy(){
      out()
      map.off('mousemove',hover)
      map.off('mouseout movestart',out)
      canvas.remove()
      target.remove()
      positions.clear()
      cells.clear()
    }
  }
}

// Some connections can load the map controls and pins long before the tiles.
// Keep the status beside Layers, out of the way of taps on the map.
function monitorBasemap(view,satellite,streets,switchTiles){
  const box=$('tileStatus'), text=box.querySelector('span'), retry=$('retryTiles')
  let slow,stalled,fellBack=false,announceSwitch=false,refreshOnReturn=false
  function status(message='',canRetry=false){
    box.hidden=!message
    retry.hidden=!canRetry
    text.textContent=message
  }
  function clear(){
    clearTimeout(slow)
    clearTimeout(stalled)
    status()
  }
  function refresh(){
    const layer=[satellite,streets].find(t=>view.hasLayer(t))
    if(!layer)return
    if(!navigator.onLine){
      refreshOnReturn=true
      return status('Offline. Waiting for signal.')
    }
    clear()
    refreshOnReturn=false
    layer.redraw()
  }
  retry.addEventListener('click',()=>{
    $('basemap').focus({preventScroll:true})
    refresh()
  })
  // Only reload failed imagery on reconnect. Never repeat an API write.
  function resume(){
    if(refreshOnReturn&&!$('mapTools').hidden&&!document.hidden&&navigator.onLine)refresh()
  }
  window.addEventListener('online',()=>{
    if(!retry.hidden)refreshOnReturn=true
    resume()
  })
  document.addEventListener('visibilitychange',resume)
  view.on('showbase',resume)
  for(const tiles of [satellite,streets]){
    let failed,received
    tiles.on('loading',()=>{
      failed=received=0
      clear()
      slow=setTimeout(()=>{
        if(!received&&view.hasLayer(tiles))status(tiles===satellite?'Loading satellite…':'Loading streets…')
      },850)
      stalled=setTimeout(()=>{
        if(!received&&view.hasLayer(tiles))status('Slow connection',true)
      },12000)
    })
    tiles.on('remove',clear)
    tiles.on('tileload',()=>{
      if(received++!==0||!view.hasLayer(tiles))return
      clear()
      if(announceSwitch&&tiles===streets)notify('Satellite imagery unavailable. Showing streets.')
      announceSwitch=false
    })
    tiles.on('tileerror',()=>{
      failed++
      if(!navigator.onLine)refreshOnReturn=true
    })
    tiles.on('load',()=>{
      if(!view.hasLayer(tiles))return
      clear()
      if(!failed){refreshOnReturn=false;return}
      if(received)return
      // Panning might request only one new row of tiles. Keep the visible ones.
      const area=view.getContainer().getBoundingClientRect()
      const visible=Array.from(tiles.getContainer().querySelectorAll('.leaflet-tile-loaded')).some(img=>{
        const r=img.getBoundingClientRect()
        return r.bottom>area.top&&r.top<area.bottom&&r.right>area.left&&r.left<area.right
      })
      if(visible)return
      if(!navigator.onLine){
        refreshOnReturn=true
        return status('Offline. Waiting for signal.')
      }
      if(tiles===satellite&&!fellBack&&failed>=2){
        fellBack=true
        requestAnimationFrame(()=>{
          if(view.hasLayer(satellite)&&!received){
            announceSwitch=true
            switchTiles()
          }
        })
      }else{
        announceSwitch=false
        status('Map tiles unavailable',true)
      }
    })
  }
}
