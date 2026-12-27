async function pylonOverview(bounds,centre){
  const data=await atlasFile('grid/overview141.bin'),rows=[]
  const west=bounds.getWest(),east=bounds.getEast(),south=bounds.getSouth(),north=bounds.getNorth()
  for(let i=0;i<data.byteLength;i+=12){
    const lat=data.getInt32(i+4,true)/1e5
    if(lat<south||lat>north)continue
    let lon=data.getInt32(i,true)/1e5
    lon+=360*Math.round((centre.lng-lon)/360)
    if(lon>=west&&lon<=east)rows.push({lat,lon,category:'power',weight:data.getUint32(i+8,true),pylon:true})
  }
  return rows
}
async function pylonView(bounds,centre,minZoom=9){
  const west=bounds.getWest(),east=bounds.getEast()
  const intersects=(w,e)=>w<=east && e>=west
  const grid=await atlasFile('grid/index.json?v=quality138')

  const selected=grid.tiles.filter(([w,s])=>s+4>=bounds.getSouth()&&s<=bounds.getNorth()&&
    [0,360,-360].some(d=>intersects(w+d,w+4+d)))
  const zoom=map.getZoom()<minZoom||selected.length>9
  const rows=[]
  if(!zoom){
    const tiles=await Promise.all(selected.map(t=>Promise.all([atlasFile('grid/'+t[3]),atlasFile('grid/'+t[4])])))

    for(const [i,[view,metadata]] of tiles.entries()){
      const [w,s,n]=selected[i]
      if(view.byteLength!==n*11)throw Error('Incomplete tile')
      for(let p=0;p<view.byteLength;p+=11){
        const lat=s+(view.getUint32(p+3,true)&0xffffff)/1e5
        if(lat<bounds.getSouth()||lat>bounds.getNorth())continue
        let lon=w+(view.getUint32(p,true)&0xffffff)/1e5
        lon+=360*Math.round((centre.lng-lon)/360)
        if(lon>=west&&lon<=east)rows.push({lat,lon,category:'power',pylon:true,flags:metadata.getUint8(selected[i][5]+p/11)})
      }
    }
  }

  return {grid,zoom,rows}
}
function pylonWarning(){
  popup('Electrical pylon','<p><strong>Warning: This may not be suitable for climbing.</strong></p><p>High voltage can be fatal even without direct contact. Stay clear and do not climb.</p>')
}
// Public, content-addressed records. Only the overview is needed at world scale.
const atlasFiles = new Map()
function atlasFile(file) {
  if (atlasFiles.has(file)) return atlasFiles.get(file)
  if (atlasFiles.size >= 20) atlasFiles.delete(atlasFiles.keys().next().value)
  const task = fetch(file.startsWith('grid/')?'/'+file:'/atlas/'+file,{signal:AbortSignal.timeout?.(22000)}).then(async r => {
    if (!r.ok) throw Error('Catalogue unavailable')
    return file.endsWith('.bin') ? new DataView(await r.arrayBuffer()) : r.json()
  }).catch(error => { atlasFiles.delete(file); throw error })
  atlasFiles.set(file,task)
  return task
}
function openAtlas(open) {
  panel('high', '<div class="atlasHead"><h2>Climb</h2>'+btn('clearHigh','Reset','plain')+actionButton('wholeWorld','globe','World','plain')+'</div>'+
    '<div class="atlasStatus"><div id="totalHigh" aria-live="polite">Loading structures…</div><button type="button" class="plain" id="atlasInfo">Sources</button></div>'+
    '<div class="atlasSelect"><button type="button" id="highType" aria-haspopup="dialog"></button>'+
    '<select id="heightBand" aria-label="Minimum height above ground"><option value="-1">Height</option><option value="0">Known</option>'+
    [30,100,200,300,400,500,600].map(m=>'<option value="'+m+'">'+m+' m+</option>').join('')+'</select>'+
    '<select id="gridQuality" hidden aria-label="Pylon documentation"><option value="0">All pylons</option><option value="3">Design and material listed</option><option value="1">Design listed</option><option value="2">Material listed</option><option value="4">Name or reference listed</option><option value="7">All three details listed</option></select>'+
    '</div><small id="coverage"></small>'+
    '<div class="atlasSelect atlasQuery"><input type="search" placeholder="Filter results" id="highFilter" aria-label="Filter structures">'+
    '<select id="highOrder" aria-label="Sort"><option value="distance">Nearest</option><option value="height">Tallest</option></select></div>'+
    '<div class="atlasShortcuts">'+btn('tallMasts','Masts · 200 m+','')+btn('superTall','Towers · 600 m+','')+'</div>'+
    '<p class="atlasCaution">'+icon('admin')+'<span>View from public places. Stay clear of electrical equipment. Do not climb structures.</span></p>'+
    '<div id="highList"></div>'+btn('moreHigh','Show more')+btn('atlasRetry','Retry catalogue'))
  const sourceLinks='<div class="sourceLinks">'+
    ext('https://www.openstreetmap.org/copyright','© OpenStreetMap contributors · ODbL')+' · '+
    ext('https://gmwid.geomermaids.com/','GMWID')+' · '+ext('https://www.wikidata.org/','Wikidata')+' · '+
    ext('https://wireless2.fcc.gov/UlsApp/AsrSearch/asrRegistrationSearch.jsp','FCC ASR')+' · '+
    ext('https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dailydof/','FAA')+' · '+ext('https://www.data.gouv.fr/datasets/donnees-sur-les-installations-radioelectriques-de-plus-de-5-watts-1','ANFR · Nov 2026')+'</div>'
  const groups = {
    all:['All structures','#fff'],cranes:['Cranes','#ffc36a'],radio:['Masts & communications','#c2fa80'],
    stacks:['Chimneys & stacks','#ff897a'],water:['Water & cooling towers','#73dbff'],
    wind:['Wind turbines','#8cd5ff'],silos:['Silos & grain elevators','#dbc0ff'],power:['Transmission towers','#fedb91'],other:['Other towers','#91cfff'],
  }
  const category = k => k==='wind_turbine'?'wind':k==='lighting_mast'?'other':/crane/.test(k)?'cranes':/radio|mast|communication|antenna/.test(k)?'radio':
    /stack|chimney/.test(k)?'stacks':/water|cooling/.test(k)?'water':/silo|elevator/.test(k)?'silos':
    k==='transmission_tower'?'power':'other'
  const kindName = k => k==='tower_structure'?'Tower':k[0].toUpperCase()+k.slice(1).replaceAll('_',' ')
  const type=$('highType'), filter=$('highFilter'), order=$('highOrder'), list=$('highList')
  const options={tall:['Masts & towers','#c2fa80'],guyed:['Guyed masts','#c2fa80'],...groups,grid:['Electrical pylons · reference only','#fedb91']}
  delete options.all
  let types=new Set()
  const gridOnly=()=>types.size===1&&types.has('grid')
  const includesGrid=()=>!types.size||types.has('grid')
  function typeLabel(){
    const labels=[...types].map(key=>options[key][0])
    type.textContent=labels.length>1?labels.length+' types':labels.length?labels[0].split(' · ')[0]:'All structures'
    type.title=labels.join(', ')||'All structures'
    type.setAttribute('aria-label','Structure types: '+type.title)
    type.dataset.count=labels.length||'All'
    type.setAttribute('aria-pressed',String(labels.length>0))
  }
  typeLabel()
  type.onclick=()=>{
    popup('Structure types','<small>Show any selected type. Leave all unchecked to show everything.</small>'+
      '<div id="typeChoices">'+Object.entries(options).map(([key,[label,color]])=>
        '<label><input type="checkbox" value="'+key+'" '+(types.has(key)?'checked':'')+'><i style="background:'+color+'"></i>'+esc(label)+'</label>').join('')+'</div>'+
      '<div class="row">'+btn('resetTypes','Clear','plain')+btn('applyTypes','Apply','primary')+'</div>')
    const checks=[...$('typeChoices').querySelectorAll('input')]
    const chosen=()=>checks.filter(c=>c.checked).map(c=>c.value)
    function preview(){
      const keys=chosen()
      $('applyTypes').textContent=keys.length?'Apply · '+keys.length:'Show all'
      $('resetTypes').disabled=!keys.length
    }
    $('typeChoices').onchange=preview
    on('resetTypes',()=>{for(const c of checks)c.checked=false;preview()})
    on('applyTypes',()=>{
      const next=new Set(chosen())
      $('modal').close()
      if(!type.isConnected)return
      const wasGrid=gridOnly(), hadGrid=includesGrid()
      types=next
      const reload=!drawing||drawing.projection||wasGrid!==gridOnly()||hadGrid!==includesGrid()
      typeLabel()
      if(reload){$('gridQuality').value='0';changeHeight()}
      else {limit=30;display()}
    })
    preview()
  }
  const matches=(group,k)=>!types.size||types.has(group)||
    (types.has('guyed')&&k==='guyed_mast')||
    (types.has('tall')&&['mast','guyed_mast','radio_tower','communication_tower','tower_structure'].includes(k))
  $('moreHigh').hidden=$('atlasRetry').hidden=true
  const previousMin=map.getMinZoom(), previousSnap=map.options.zoomSnap
  map.setMinZoom(0)
  const pins=new Map(), live=new Map()
  let generation=0, timer, liveTimer, inputTimer, index, limit=30, current=[], drawing, terrain
  // Reuse the same worker while Climb is active. The old rendering path
  // remains available on engines without workers and for 3D projections.
  let engine,job,jobId=0,disabledEngine=false
  function stopEngine(){
    job?.finish(null)
    engine?.terminate()
    engine=null
  }
  function workerOverview(chunks,threshold,grid){
    if(!engine){
      engine=new Worker('/cluster-engine.js?v=110a')
      engine.onmessage=({data})=>{
        if(data.id===job?.id)job.finish(data.failed?null:data)
      }
      engine.onerror=()=>stopEngine()
    }
    job?.finish(null)
    const {x:width,y:height}=map.getSize(),origin=map.getPixelBounds().min
    const zoom=map.getZoom(),id=++jobId
    return new Promise(resolve=>{
      const finish=result=>{
        if(job?.id!==id)return
        clearTimeout(job.timeout)
        job=null
        resolve(result)
      }
      job={id,finish,timeout:setTimeout(()=>finish(null),24000)}
      engine.postMessage({id,overview:index.overview,bands:threshold>=0?index.bands:null,
        threshold,grid,chunks,width,height,originX:origin.x,originY:origin.y,
        scale:map.options.crs.scale(zoom),spacing:zoom<7?92:78,
        groups:index.kinds.map(k=>matches(category(k),k)?category(k):null)})
    })
  }
  const canvas=document.createElement('canvas')
  canvas.className='atlasCanvas leaflet-zoom-hide'
  const context=canvas.getContext('2d')
  const pane=map.getPane('climbCounts')||map.createPane('climbCounts')
  pane.style.zIndex='645'
  pane.style.pointerEvents='none'
  let hits=new Map()
  function detail([y,x,k,id,height,title,extra]) {
    const kind=index.kinds[k], label=kindName(kind)
    const source=extra?.endsWith?.('|UK-AGL')?'OSM · checked against UK VFR AGL':id[0]==='R'?'FCC ASR · '+id.slice(1):id[0]==='A'?'ANFR · '+id.slice(1):id[0]==='Q'?'Wikidata':id[0]==='F'?'FAA · '+id.slice(1):'OpenStreetMap'
    const url=id[0]==='R'?'https://wireless2.fcc.gov/UlsApp/AsrSearch/asrRegistrationSearch.jsp#'+id.slice(1):id[0]==='A'?'https://www.data.gouv.fr/datasets/donnees-sur-les-installations-radioelectriques-de-plus-de-5-watts-1':id[0]==='Q'?'https://www.wikidata.org/wiki/'+id:id[0]==='F'?
      'https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dailydof/':
      'https://www.openstreetmap.org/'+({n:'node',w:'way',r:'relation'})[id[0]]+'/'+id.slice(1)
    return {kindKey:kind,lat:y/1e5,lon:x/1e5,name:title||label,category:category(kind),height,url,
      kind:label, source, recordId:id, extra,
      info:[title?label:'',height?height+' m AGL':'',source].filter(Boolean).join(' · ')}
  }
  function renderList() {
    const first=current.slice(0,limit)
    list.innerHTML=first.map((x,i)=>'<button class="atlasRow" type="button" id="atlasRow'+i+'">'+
      '<i style="--tone:'+(groups[x.category]?.[1]||'#bdf67c')+'">'+icon('high')+'</i><span><b>'+esc(x.name)+'</b>'+
      '<small>'+x.distance.toFixed(1)+' km · '+esc(x.source||x.info||'Survey record')+'</small></span>'+
      (x.height>0?'<strong>'+x.height.toLocaleString('en-GB')+' m</strong>':icon('arrow'))+'</button>').join('')
    first.forEach((x,i)=>on('atlasRow'+i,()=>open(x)))
    $('moreHigh').hidden=current.length<=limit
  }
  function pick(e) {
    if(e.originalEvent?.target?.closest?.('.reliefPin,.leaflet-marker-icon'))return
    const p=e.containerPoint||e.point
    if(!p || !hits.size)return
    let nearest, distance=625
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
      const bucket=hits.get((Math.floor(p.x/16)+i)*10000+Math.floor(p.y/16)+j)
      if(bucket)for(const dot of bucket){
        const d=(dot.x-p.x)**2+(dot.y-p.y)**2
        if(d<distance&&d<=(dot.hit||15)**2){distance=d;nearest=dot}
      }
    }
    if(!nearest)return
    const zoom=map.getZoom()
    if(nearest.n>1){
      const target=Math.min(14,Math.floor(zoom)+3)
      if(reliefMap)reliefMap.easeTo({center:[nearest.lon,nearest.lat],zoom:target,duration:reduced()?0:380})
      else map.setView([nearest.lat,nearest.lon],target,{animate:!reduced()})
      return
    }
    if(drawing?.grid||nearest.record?.pylon)return pylonWarning()
    if(drawing?.tallView && nearest.record)return open(nearest.record)
    if(zoom<13 || !nearest.record)map.setView([nearest.lat,nearest.lon],Math.min(zoom+4,18))
    else if(nearest.record)open(nearest.record)
  }
  // Broad views draw directly to a single surface. Keep one hit target per touch cell.
  function paint(points, overview, bands, pylons=[],projection) {
    const gl=reliefMap
    const {x:w,y:h}=map.getSize()
    const host=gl?$('relief'):pane
    if(canvas.parentNode!==host)host.append(canvas)
    L.DomUtil.setPosition(canvas,gl?L.point(0,0):map.containerPointToLayerPoint([0,0]))
    const dpi=Math.min(liteMode()?1.5:2,window.devicePixelRatio||1,Math.sqrt(5000000/(w*h)))
    canvas.style.width=w+'px';canvas.style.height=h+'px'
    canvas.width=Math.round(w*dpi);canvas.height=Math.round(h*dpi)
    context.setTransform(dpi,0,0,dpi,0,0)
    const scale=map.options.crs.scale(map.getZoom())
    const origin=map.getPixelBounds().min
    const zoom=map.getZoom()
    const radius=zoom<5?1.7:zoom<9?2.2:zoom<12?2.8:4
    const spacing=zoom<7?92:zoom<10?78:zoom<13?62:zoom<14?48:0
    const columns=spacing?Math.ceil(w/spacing)+1:0
    const selected=projection?projection.clusters.map(x=>({...x})):spacing?new Array(columns*(Math.ceil(h/spacing)+1)):[]
    const cells=new Map()
    let count=projection?.count||0
    function dot(lat,lon,group,record,rank=0) {
      let x,y
      if(gl) {
        const p=gl.project([lon,lat]); x=p.x;y=p.y
      } else {
        x=(lon/360+.5)*scale-origin.x
        y=(.5-Math.asinh(Math.tan(lat*Math.PI/180))/(2*Math.PI))*scale-origin.y
        x+=Math.round((w/2-x)/scale)*scale
      }
      if(x<0||x>w||y<0||y>h)return
      const weight=record?.weight||1
      count+=weight
      if(!spacing){selected.push({x,y,lat,lon,record,group});return}
      const col=Math.floor(x/spacing),row=Math.floor(y/spacing)
      const slot=row*columns+col
      const prev=selected[slot]
      if(!prev)selected[slot]={x,y,lat,lon,record,group,n:weight}
      else{
        prev.n+=weight
        prev.x+=(x-prev.x)*weight/prev.n
        prev.y+=(y-prev.y)*weight/prev.n
      }
    }
    if(projection){
      // Clusters already have projected positions and weights.
    }else if(overview){
      const cats=index.kinds.map(category),threshold=Number($('heightBand').value)
      const enabled=index.kinds.map((k,i)=>matches(cats[i],k))
      for(const c of points)for(let i=c.start*5;i<(c.start+c.length)*5;i+=5){
        const kind=overview.getUint8(i+4),group=cats[kind]
        if(!enabled[kind]||threshold>=0&&bands&&bands.getUint8(i/5)<Math.max(1,threshold))continue
        dot(c.south+overview.getUint16(i,true)*(c.north-c.south)/65535,
          c.west+overview.getUint16(i+2,true)*(c.east-c.west)/65535,group,null,bands?.getUint8(i/5)||0)
      }
    }else for(const x of points)dot(x.lat,x.lon,x.category,x,x.height||0)
    for(const p of pylons)dot(p.lat,p.lon,'power',p)
    context.lineWidth=zoom<9?1:1.4
    context.strokeStyle='rgba(6,20,22,.82)'
    const visible=[]
    const accent=getComputedStyle(document.documentElement).getPropertyValue('--lime').trim()||'#bdfa79'
    const bins=new Map()
    for(const point of selected){
      if(!point)continue
      if(point.n>1){
        point.x=Math.max(24,Math.min(w-24,point.x))
        point.y=Math.max(24,Math.min(h-24,point.y))
      }
      if(spacing){
        const key=Math.floor(point.x/spacing)*10000+Math.floor(point.y/spacing)
        let merge
        for(let i=-1;i<=1&&!merge;i++)for(let j=-1;j<=1&&!merge;j++){
          const other=bins.get(key+10000*i+j)
          if(other&&(other.x-point.x)**2+(other.y-point.y)**2<Math.min(54,spacing)**2)merge=other
        }
        if(merge){merge.n+=point.n;continue}
        bins.set(key,point)
      }
      visible.push(point)
    }
    for(const point of visible){
      const {x,y,group,n}=point
      if(n>1){
        const r=n<10?15:n<100?17:n<1000?19:22
        point.hit=r+3
        const pos=gl?gl.unproject([x,y]):map.containerPointToLatLng([x,y])
        point.lat=pos.lat;point.lon=pos.lng
        context.save()
        context.beginPath()
        context.arc(x,y,r,0,Math.PI*2)
        const tint=context.createLinearGradient(x,y-r,x,y+r)
        tint.addColorStop(0,'#275547')
        tint.addColorStop(1,'#0c211c')
        context.fillStyle=tint
        context.shadowColor='rgba(0,0,0,.6)'
        context.shadowBlur=liteMode()?0:6
        context.fill()
        context.shadowBlur=0
        context.strokeStyle=drawing?.grid?'#ffd166':!types.size?accent:groups[group]?.[1]||'#bdfa79'
        context.lineWidth=2
        context.stroke()
        context.fillStyle='#f6fff0'
        context.textAlign='center'
        context.textBaseline='middle'
        context.font='bold 13px system-ui'
        context.fillText(n.toLocaleString('en-GB'),x,y+.5,r*2-7)
        context.restore()
      }else{
      context.fillStyle=point.record?.pylon?'#ffd166':groups[group][1]
      context.beginPath()
      context.arc(x,y,radius,0,Math.PI*2)
      context.fill()
      context.stroke()
      }
      const key=Math.floor(x/16)*10000+Math.floor(y/16)
      if(!cells.has(key))cells.set(key,[])
      cells.get(key).push(point)
    }
    hits=cells
    return count
  }
  function clearDots() {
    canvas.remove()
    hits.clear()
    for(const pin of pins.values())layer.removeLayer(pin)
    pins.clear()
  }
  function display() {
    if(!drawing || !list.isConnected)return
    const {chunks,overview,rows,centre,projection}=drawing
    const gridMode=gridOnly()
    $('clearHigh').hidden=!(types.size||filter.value||$('heightBand').value!=='-1'||order.value!=='distance'||$('gridQuality').value!=='0')
    filter.parentElement.hidden=gridMode||!!overview
    $('heightBand').hidden=gridMode
    if(drawing.grid){
      clearDots()
      current=[]
      renderList()
      const mask=Number($('gridQuality').value)
      const count=paint(mask?rows.filter(row=>(row.flags&mask)===mask):rows)
      $('totalHigh').textContent=(drawing.zoom&&mask?'Zoom in':count.toLocaleString()+' in view')+' · Pylons'
      $('coverage').textContent=(drawing.zoom?'Zoom to street level to load this layer. ':'')+'Electrical infrastructure · Heights unknown. Stay clear.'
      return
    }
    const pylons=includesGrid()&&!filter.value.trim()&&$('heightBand').value==='-1'?drawing.pylons:[]
    const summary=!!overview
    filter.disabled=order.disabled=summary
    filter.placeholder=summary?'Zoom in to search names':'Filter this view'
    clearDots()
    let count
    if(summary){
      current=[]
      count=paint(chunks,overview,drawing.bands,pylons,projection)
    }else{
      const q=filter.value.trim().toLowerCase()
      const merged=new Map(rows.map(x=>[x.recordId?.startsWith('A')||x.recordId?.startsWith('F')?x.recordId:x.url,x]))
      if(!drawing.tallView)for(const data of live.values())for(const x of data.rows){
        if(x.height)continue
        if(!drawing.bounds.contains([x.lat,x.lon]))continue
        const old=merged.get(x.url)
        if (!old) merged.set(x.url,x)
      }
      const threshold=Number($('heightBand').value)
      current=[...merged.values()].filter(x=>(threshold<0 || (x.height>0 && x.height>=threshold)) && matches(x.category,x.kindKey) &&
        (!q||(x.name+' '+x.info).toLowerCase().includes(q)))
      for(const x of current)x.distance=centre.distanceTo([x.lat,x.lon])/1000
      current.sort((a,b)=>(order.value==='height'?b.height-a.height:0)||a.distance-b.distance)
      count=current.length
      if(pylons.length||count>1200||drawing.tallView||map.getZoom()<14)count=paint(current,null,null,pylons)
      else plotDots(pins,current,x=>x,x=>groups[x.category][1],open)
    }
    const power=projection?projection.pylons:pylons.length
    $('totalHigh').textContent=count.toLocaleString('en-GB')+' in view'+(power?' · incl. pylons':'')
    $('coverage').textContent=summary?(projection?.gridFailed?'Pylon layer unavailable. ':'')+'Tap a number to zoom in. Dots appear at zoom 14.':drawing.status
    renderList()
    if(!current.length&&!summary&&!pylons.length)list.innerHTML='<p>No matches here. Try zooming out or clearing the filters.</p>'
  }
  async function update(version) {
    try {
      $('atlasRetry').hidden=true
      const gridMode=gridOnly()
      $('gridQuality').hidden=!gridMode
      $('heightBand').hidden=filter.parentElement.hidden=gridMode
      $('heightBand').disabled=filter.disabled=order.disabled=gridMode
      index ||= await atlasFile('index.json?v=space138')
      if(!index.groundOnly)throw Error('Outdated height index')
      if(version!==generation)return
      $('totalHigh').textContent='Loading this view…'
      const bounds=reliefMap?L.latLngBounds(reliefMap.getBounds().toArray().map(([x,y])=>[y,x])):map.getBounds()
      const centre=map.getCenter()
      const west=bounds.getWest(),east=bounds.getEast()
      const intersects=(w,e)=>w<=east && e>=west
      if(gridMode){
        const {grid,zoom,rows}=await pylonView(bounds,centre)
        if(version!==generation)return
        const points=zoom?await pylonOverview(bounds,centre):rows
        if(version!==generation)return
        drawing={grid,zoom,rows:points}
        display()
        return
      }
      const chunks=index.chunks.filter(c=>c.north>=bounds.getSouth() && c.south<=bounds.getNorth() &&
        [0,360,-360].some(offset=>intersects(c.west+offset,c.east+offset)))
      const threshold=Number($('heightBand').value)
      const includePylons=includesGrid()&&threshold<0
      if(chunks.length>8&&threshold<100)filter.value=''
      if(chunks.length>8&&threshold<100&&map.getZoom()<9&&!reliefMap&&!disabledEngine&&window.Worker){
        let projection
        try{projection=await workerOverview(chunks,threshold,includePylons)}catch{}
        if(version!==generation)return
        if(projection){
          drawing={chunks:[],overview:true,projection,pylons:[],centre}
          display()
          return
        }
        disabledEngine=true
        stopEngine()
      }
      const gridTask=includePylons?pylonView(bounds,centre).then(data=>data.zoom?pylonOverview(bounds,centre):data.rows).catch(()=>null):[]
      const tallView=chunks.length>8&&threshold>=100
      const overview=chunks.length>8&&!tallView?await atlasFile(index.overview):null
      const bands=overview&&threshold>=0?await atlasFile(index.bands):null
      const rows=[]
      if(!overview){
        const parts=tallView?[await atlasFile(index.high)]:await Promise.all(chunks.map(c=>atlasFile(c.file)))
        if(version!==generation)return
        for(const part of parts)for(const row of part){
          if(tallView&&row[4]<threshold)continue
          const lon=row[1]/1e5
          const lng=lon+360*Math.round((centre.lng-lon)/360)
          if(bounds.contains([row[0]/1e5,lng]))rows.push(detail(row))
        }
      }
      if(version!==generation)return
      const lat=Math.round(centre.lat*10)/10, lon=Math.round(centre.wrap().lng*10)/10
      const key=lat+','+lon
      const check=!overview && map.getZoom()>=12 && Math.abs(lat)<=85 && !exampleMode
      const references=await gridTask
      if(version!==generation)return
      drawing={chunks,overview,rows,bounds,centre,bands,tallView,pylons:references||[],status:!references?'Pylons unavailable. ':tallView?'Height above ground · Select a result for details.':check?'Checking for additional records…':'Zoom closer for live map updates.'}
      limit=30
      display()
      if(!check)return
      liveTimer=setTimeout(async()=>{
        let data=live.get(key)
        if(!data){
          try {data=await api('atlas',{lat,lon},true)} catch {data={unavailable:true,rows:[]}}
          if(version!==generation)return
          if(!data.unavailable){
            for(const row of data.rows){
              if(/water tower|cooling tower/i.test(row.info+' '+row.name)) row.category='water'
              if(/silo|grain elevator/i.test(row.info+' '+row.name)) row.category='silos'
              row.info=row.info.replace(/[\d.]+ km away · /,'')
            }
            if(live.size>=12)live.delete(live.keys().next().value)
            live.set(key,data)
          }
        }
        drawing.status=data.unavailable?'Saved records · Live source unavailable':data.partial?'Saved records + partial live coverage':'Saved records + live OpenStreetMap'
        display()
      },850)
    }catch{
      if(version!==generation)return
      clearDots()
      current=[]
      renderList()
      $('coverage').textContent='Couldn’t load this region. Check your connection.'
      $('totalHigh').textContent='Map data unavailable'
      $('atlasRetry').hidden=false
    }
  }
  function schedule(){
    clearTimeout(timer);clearTimeout(liveTimer)
    if(terrain!==reliefMap){
      terrain?.off('click',pick)
      terrain?.off('movestart',moving)
      terrain?.off('moveend',schedule)
      terrain=reliefMap
      terrain?.on('click',pick)
      terrain?.on('movestart',moving)
      terrain?.on('moveend',schedule)
    }
    const version=++generation
    if (!list.isConnected) return
    timer=setTimeout(()=>update(version),100)
  }
  function moving(e){
    clearTimeout(timer);clearTimeout(liveTimer);generation++
    if(terrain || e.type==='zoomstart')canvas.remove()
    hits.clear()
    drawing=null
  }
  on('atlasInfo',async()=>{
    const ready=pendingDialog()
    const grid=await atlasFile('grid/index.json?v=quality138').catch(()=>null)
    if(!ready())return
    popup('Climb coverage','<div class="catalogueCount"><b>'+(index?index.total.toLocaleString('en-GB'):'—')+'</b> structure records<b>'+
      (grid?grid.total.toLocaleString('en-GB'):'—')+'</b> electrical reference records</div>'+
      '<p>Data coverage varies. Individual records may overlap or be out of date. Heights are above ground where known. Counts at a distance use an overview grid.</p>'+
      '<p>For viewing from public places only. Do not climb or enter infrastructure.</p>'+sourceLinks)
  })
  on('clearHigh',()=>{
    types.clear()
    filter.value=''
    $('gridQuality').value='0'
    $('heightBand').value='-1'
    order.value='distance'
    typeLabel()
    changeHeight()
  })
  on('wholeWorld',()=>{
    filter.value=''
    $('grip')?.dispatchEvent(new Event('lower'))
    if(reliefMap) closeTerrain()
    const z=Math.max(0,Math.log2(Math.min(innerWidth,Math.max(256,innerHeight*.85)*1.35)/256))
    map.options.zoomSnap=0
    try {map.setView([15,0],z,{animate:false})}
    finally {map.options.zoomSnap=previousSnap}
    schedule()
  })
  on('moreHigh',()=>{limit+=40;renderList()})
  on('atlasRetry',schedule)
  function changeHeight(){
    drawing=null
    clearDots()
    current=[]
    renderList()
    $('totalHigh').textContent='Updating filters…'
    schedule()
  }
  $('gridQuality').onchange=display
  $('heightBand').onchange=changeHeight
  function preset(height,group){
    types=new Set([group])
    typeLabel()
    order.value='height'
    $('heightBand').value=String(height)
    changeHeight()
    $('wholeWorld').click()
  }
  on('tallMasts',()=>preset(200,'radio'))
  on('superTall',()=>preset(600,'tall'))
  order.onchange=()=>{limit=30;display()}
  filter.oninput=()=>{clearTimeout(inputTimer);inputTimer=setTimeout(()=>{limit=30;display()},130)}
  map.on('click',pick).on('movestart zoomstart',moving).on('moveend terrainopen terrainclose resize',schedule)
  stopPlot=()=>{
    generation++
    stopEngine()
    clearTimeout(timer);clearTimeout(liveTimer);clearTimeout(inputTimer)
    map.off('click',pick).off('movestart zoomstart',moving).off('moveend terrainopen terrainclose resize',schedule)
    terrain?.off('click',pick)
    terrain?.off('movestart',moving)
    terrain?.off('moveend',schedule)
    clearDots()
    map.setMinZoom(previousMin)
  }
  schedule()
}

function structureCard(x) {
  const faa=x.recordId?.startsWith('F') && Array.isArray(x.extra)
  const feet=faa?x.extra[3]:Math.round(x.height/.3048)
  const location=faa?x.extra.slice(0,3).filter(Boolean).join(', '):''
  const fields=[['Structure',x.kind],['Location',location]]
  if(typeof x.extra==='string'){
    const [material,design,year]=x.extra.replaceAll('_',' ').split('|')
    fields.push(['Material',material],['Design',({GTOWER:'Guyed tower',TOWER:'Tower',LTOWER:'Lattice tower',MTOWER:'Monopole',MAST:'Mast'})[design]||design],['Built',year])
  }
  fields.push(['Coordinates',x.lat.toFixed(5)+', '+x.lon.toFixed(5)],
    ['From map centre',Number.isFinite(x.distance)?x.distance.toFixed(2)+' km':''],
    ['Source',x.source],['Record',x.recordId?.startsWith('Q')?x.recordId:''])
  const caveat=x.height?'':'<p>No reliable ground-to-top measurement is available.</p>'
  return '<section class="structureCard">'+caveat+'<small>Height above ground</small>'+
    (x.height>0?'<div><strong>'+x.height.toLocaleString()+' m</strong> <span>'+feet.toLocaleString()+' ft</span></div>':
    '<div class="noHeight">Height unknown</div>')+
    '<dl>'+fields.filter(([,v])=>v).map(([key,value])=>'<dt>'+key+'</dt><dd>'+esc(value)+'</dd>').join('')+
    '</dl></section>'
}
