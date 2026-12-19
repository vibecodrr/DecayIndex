// UK settlement and area centres derived from GeoNames (CC BY 4.0).
let ukNames
async function placeLabels(view,gl=false){
  try {
    const {towns,counties}=await(ukNames ||= fetch('/uk-labels.json').then(r=>r.json()))
    const credit='<a href="https://www.geonames.org/">GeoNames</a>'
    if(!gl)view.attributionControl.addAttribution(credit)
    let markers=[]
    function paint(){
      markers.forEach(m=>m.remove())
      markers=[]
      if(gl ? view!==reliefMap : reliefMap || $('map').classList.contains('streets'))return
      const z=view.getZoom(),bounds=view.getBounds(),used=[]
      function add([name,lat,lng,min],area){
        if(markers.length>=65 || z<min || !bounds.contains(gl?[lng,lat]:[lat,lng]))return
        const {x,y}=gl?view.project([lng,lat]):view.latLngToContainerPoint([lat,lng])
        const half=name.length*(area?4.7:3.9)+10
        if(used.some(p=>Math.abs(p.x-x)<p.half+half && Math.abs(p.y-y)<27))return
        used.push({x,y,half})
        const el=document.createElement('span')
        el.className='ukName'+(area?' county':'')
        el.textContent=name
        const mark=gl?new maplibregl.Marker({element:el}).setLngLat([lng,lat]):
          L.marker([lat,lng],{interactive:false,keyboard:false,pane:'overlayPane',
            icon:L.divIcon({className:'nameAnchor',html:el,iconSize:[0,0]})})
        markers.push(mark.addTo(view))
      }
      if(z<16)towns.filter(t=>t[3]===5).forEach(t=>add(t,false))
      if(z>=6&&z<11)counties.forEach(c=>add(c,true))
      if(z<16)towns.forEach(t=>{if(t[3]!==5)add(t,false)})
    }
    if(gl)view.on('moveend',paint)
    else view.on('moveend resize terrainopen terrainclose basemapchange',paint)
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
  snap(initial)
  let frame,offset,full,settling
  function draw(){
    frame=0
    if(!grip.isConnected)return
    sheet.style.transform='translate3d(0,'+offset+'px,0)'
    sheet.style.clipPath='inset(0 0 '+offset+'px round 22px)'
  }
  function finish(next){
    cancelAnimationFrame(frame)
    frame=0
    sheet.style.removeProperty('transform')
    sheet.style.removeProperty('clip-path')
    sheet.classList.remove('dragging')
    snap(next)
    start=null
    if(!dragged || reduced())return
    const target=full-sheet.offsetHeight
    if(Math.abs(target-offset)<2)return
    sheet.classList.add('dragging')
    const pose=y=>({transform:'translate3d(0,'+y+'px,0)',clipPath:'inset(0 0 '+y+'px round 22px)'})
    settling=sheet.animate([pose(offset),pose(target)],{id:'sheet-snap',duration:185,easing:'cubic-bezier(.2,.8,.25,1)'})
    settling.onfinish=()=>{sheet.classList.remove('dragging');settling=null}
  }
  grip.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0)return
    if(settling){settling.cancel();settling=null;sheet.classList.remove('dragging')}
    start={y:e.clientY,h:sheet.offsetHeight,id:e.pointerId}
    dragged=false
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
  grip.onclick=e=>{if(!dragged||!e.detail)snap(step===2?1:step+1);dragged=false}
  grip.onkeydown=e=>{
    if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();snap(step+(e.key==='ArrowUp'?1:-1))}
  }
}
