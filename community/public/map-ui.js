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
  const sheet=$('panel'),grip=$('grip')
  let start,dragged=false
  const modes=['peek','normal','expanded']
  const initial=k==='maps' && sessionStorage.getItem('mapSheet')==='peek'?0:1
  let step=initial
  function snap(next){
    step=Math.min(2,Math.max(0,next))
    sheet.classList.toggle('peek',step===0)
    sheet.classList.toggle('expanded',step===2)
    sheet.querySelector('.content').scrollTop=0
    sheet.scrollTop=0
    grip.setAttribute('aria-label',step===2?'Lower panel':'Raise panel or drag down to minimise')
    if(k==='maps')sessionStorage.setItem('mapSheet',modes[step])
  }
  grip.addEventListener('expand',()=>snap(2))
  grip.addEventListener('lower',()=>snap(1))
  snap(initial)
  let frame,offset,full,settling
  function draw(){
    frame=0
    if(!grip.isConnected)return
    sheet.style.translate='0 '+offset+'px'
    sheet.style.clipPath='inset(0 0 '+offset+'px round 22px)'
  }
  function finish(next){
    cancelAnimationFrame(frame)
    frame=0
    sheet.style.removeProperty('translate')
    sheet.style.removeProperty('clip-path')
    sheet.classList.remove('dragging')
    snap(next)
    start=null
    if(!dragged || reduced())return
    const target=full-sheet.offsetHeight
    if(Math.abs(target-offset)<2)return
    sheet.classList.add('dragging')
    const pose=y=>({translate:'0 '+y+'px',clipPath:'inset(0 0 '+y+'px round 22px)'})
    settling=sheet.animate([pose(offset),pose(target)],{id:'sheet-snap',duration:185,easing:'cubic-bezier(.2,.8,.25,1)'})
    settling.onfinish=()=>{sheet.classList.remove('dragging');settling=null}
  }
  grip.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0)return
    const h=settling ? full-parseFloat(getComputedStyle(sheet).translate.split(' ')[1] || 0) : sheet.offsetHeight
    if(settling){
      settling.cancel()
      settling=null
      offset=full-h
      draw()
    }
    start={y:e.clientY,h,id:e.pointerId}
    dragged=sheet.classList.contains("dragging")
    grip.setPointerCapture(e.pointerId)
  }
  grip.onpointermove=e=>{
    if(!start || start.id!==e.pointerId)return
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
    if(!start || start.id!==e.pointerId)return
    const delta=start.y-e.clientY
    if(dragged) finish(Math.abs(delta)<18?step:step+Math.sign(delta)*(Math.abs(delta)>innerHeight*.35?2:1))
    else start=null
  }
  grip.onpointercancel=()=>{if(start)finish(step)}
  grip.onlostpointercapture=grip.onpointercancel
  grip.onclick=e=>{if(!dragged||!e.detail)snap(step===2?1:step+1);dragged=false}
  grip.onkeydown=e=>{
    if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();snap(step+(e.key==='ArrowUp'?1:-1))}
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
