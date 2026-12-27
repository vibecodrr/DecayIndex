// Shared view helpers. The only persisted copy of a bookmark is on the member's account.
function actionButton(id,symbol,label,style='',short=false){
  return '<button type="button" id="'+id+'" class="action '+style+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+
    icon(symbol)+(short?'':'<span>'+esc(label)+'</span>')+'</button>'
}
function pageHeading(kicker,title,action=''){
  return '<div class="pageHeading"><div><small class="eyebrow">'+esc(kicker)+'</small><h2>'+esc(title)+'</h2></div>'+action+'</div>'
}
function blankState(symbol,title,detail,action=''){
  return '<div class="blankState"><div>'+icon(symbol)+'</div><h3>'+esc(title)+'</h3><p>'+esc(detail)+'</p>'+action+'</div>'
}
function shortTime(value){
  const minutes=Math.floor((Date.now()-value)/60000)
  if(minutes<1)return 'Just now'
  if(minutes<60)return minutes+' min ago'
  if(minutes<1440)return Math.floor(minutes/60)+' h ago'
  if(minutes<10080)return Math.floor(minutes/1440)+' d ago'
  return date(value)
}
function timeStamp(value){
  const time=new Date(value)
  return '<time datetime="'+time.toISOString()+'" title="'+esc(time.toLocaleString('en-GB'))+'">'+shortTime(value)+'</time>'
}
function bookmarkButton(spot,compact=false){
  const label=spot.saved?'Remove from Saved':'Save privately'
  return '<button type="button" class="bookmark action'+(compact?' compact':'')+'" aria-pressed="'+!!spot.saved+'" aria-label="'+label+' · '+esc(spot.title)+'" title="'+label+'">'+
    icon('library')+(compact?'':'<span>'+(spot.saved?'Saved':'Save')+'</span>')+'</button>'
}
function bindBookmark(button,spot,onChange){
  button.onclick=async()=>{
    if(button.disabled)return
    button.disabled=true
    try{
      const {saved}=await api('bookmark',{id:spot.id,saved:!spot.saved})
      spot.saved=saved
      if(!button.isConnected)return
      button.setAttribute('aria-pressed',String(saved))
      button.title=saved?'Remove from Saved':'Save privately'
      button.setAttribute('aria-label',button.title+' · '+spot.title)
      const label=button.querySelector('span')
      if(label)label.textContent=saved?'Saved':'Save'
      notify(saved?'Saved privately to My places':'Removed from Saved')
      onChange?.()
    }catch(e){notify(e.message)}
    finally{button.disabled=false}
  }
}
function spotCard(x,id,detail='',distance){
  const photo=x.photo||x.photos?.[0]
  const risk=riskNames[x.risk||0], type=spotTypeLabel(x.placeType)
  const distanceLabel=Number.isFinite(distance)?(distance>=1000?(distance/1000).toFixed(1)+' km':Math.round(distance)+' m')+' · ':''
  return '<div class="spotCard" style="--risk:'+riskColors[x.risk||0]+'">'+
    '<button type="button" class="item spotLink" id="'+id+'">'+
    '<span class="spotArt">'+(photo?'<img alt="" loading="lazy" decoding="async" src="'+mediaBase+photo+'">':placeTypeIcon(x.placeType))+
    (x.visited?'<i title="Been here" aria-label="Been here">✓</i>':'')+'</span>'+
    '<span class="spotText"><b>'+esc(x.title)+'</b><span>'+esc(distanceLabel+type)+(x.average?' <strong>★ '+x.average+'</strong>':'')+'</span>'+
    '<small>'+(detail?esc(detail):'<i class="riskPoint"></i>'+esc(risk)+' · @'+esc(x.author))+'</small></span></button>'+
    bookmarkButton(x,true)+'</div>'
}
function wireSpot(x,id,afterChange){
  const link=$(id)
  link.onclick=()=>placePage(x.id)
  bindBookmark(link.nextElementSibling,x,afterChange)
  return link
}
// Store scroll anchors, never copies of private rows, outside the history entry.
// On Back, refresh through the normal permission-checked endpoints.
const returns=new Map()
let returnId=0
function layoutTop(node){
  let sum=0
  for(let el=node;el;el=el.offsetParent)sum+=el.offsetTop
  return sum
}
function rememberPosition(list,count,link,filters){
  if(!list.contains(link))return
  const id=++returnId
  if(returns.size===12)returns.delete(returns.keys().next().value)
  const top=panelScroll().scrollTop
  const offset=layoutTop(link)-layoutTop(panelScroll())-top
  returns.set(id,{path:location.pathname,count,top,offset,anchor:link.dataset.anchor,filters,who:user.who})
  history.replaceState({...history.state,listKey:id},'')
}
function lastList(){
  const entry=returns.get(history.state?.listKey)
  return entry?.who===user?.who&&entry?.path===location.pathname?entry:null
}
async function restoreList(entry,list,more,load,stable){
  if(!entry||!list.isConnected||!stable())return
  const find=()=>Array.from(list.querySelectorAll('[data-anchor]')).find(el=>el.dataset.anchor===entry.anchor)
  let anchor=find()
  let length=-1
  while(!anchor&&list.childElementCount<entry.count&&list.childElementCount>length&&!more.hidden&&!more.disabled){
    length=list.childElementCount
    await load(true)
    if(!list.isConnected||!stable())return
    anchor=find()
  }
  if(!stable())return
  const scroller=panelScroll()
  const top=anchor?layoutTop(anchor)-layoutTop(scroller)-entry.offset:entry.top
  scroller.scrollTop=top
  if(anchor && document.activeElement===document.body)anchor.focus({preventScroll:true})
}
const shelves={saved:'Saved',visited:'Been here',added:'My pins'}
const librarySearch={}
async function myPlaces(tab='saved',restore){
  if(!Object.hasOwn(shelves,tab))tab='saved'
  const heading=pageHeading('Personal library','My places',actionButton('libraryMap','maps','Map','fit'))
  panel('library',heading+
    '<div class="tabs segments">'+Object.entries(shelves).map(([key,label])=>btn('shelf'+key,label,tab===key?'active':'')).join('')+'</div>'+
    '<p class="shelfHint">'+icon(tab==='saved'?'lock':tab==='added'?'pin':'check')+
    ({saved:'Only you can see what you save.',visited:'Your visits to public spots, including earlier private visits.',added:'Your pins across maps you can access.'})[tab]+'</p>'+
    '<input type="search" id="shelfSearch" placeholder="Search places, maps or @member" aria-label="Search this list" maxlength="100" autocomplete="off">'+
    '<div id="shelfRows" class="spotCards" aria-live="polite"></div>'+btn('shelfMore','Show more'),true,'/library/'+tab)
  const rows=$('shelfRows'),more=$('shelfMore'),input=$('shelfSearch')
  input.value=restore?.filters??librarySearch[tab]??''
  for(const key of Object.keys(shelves))on('shelf'+key,()=>myPlaces(key))
  on('libraryMap',()=>maps())
  let request=0,timer,offset=0,serial=0
  function emptyShelf(){
    if(rows.childElementCount)return
    const filtered=!!input.value.trim()
    const info={
      saved:['library','Keep a place for later','Use the bookmark on a pin or its spot page. Saving doesn’t mark a visit.'],
      visited:['check','No visits yet','Mark a public spot as “Been here” to see it here.'],
      added:['pin','Your first pin','Choose a place on the map to add a note or photo.']
    }
    const [symbol,title,text]=filtered?['finder','No matches','Try a shorter name or clear your search.']:info[tab]
    rows.innerHTML=blankState(symbol,title,text,btn('libraryAction',filtered?'Clear search':'Explore map','primary fit'))
    on('libraryAction',()=>{if(filtered){input.value='';load()}else maps()})
  }
  async function load(append=false){
    const marker=++request
    if(!rows.isConnected)return
    const query=librarySearch[tab]=input.value
    more.textContent='Show more'
    if(!append){offset=0;rows.innerHTML='<div class="loadingRows" aria-label="Loading places"></div>'}
    more.disabled=true
    more.hidden=!append
    try{
      const data=await api('library',{tab,query,offset},true)
      if(!rows.isConnected||request!==marker)return
      if(!append){rows.replaceChildren();serial=0}
      for(const x of data.rows){
        const id='shelfSpot'+(++serial)
        rows.insertAdjacentHTML('beforeend',spotCard(x,id,x.mapTitle))
        const link=wireSpot(x,id,()=>{
          if(tab==='saved'&&!x.saved){
            offset--
            link.parentNode.remove()
            if(!rows.children.length&&data.more)load()
            else emptyShelf()
          }
        })
        link.dataset.anchor=x.id
        link.onclick=()=>{
          rememberPosition(rows,rows.childElementCount,link,input.value)
          placePage(x.id)
        }
      }
      offset+=data.rows.length
      more.hidden=!data.more
      emptyShelf()
    }catch(e){
      if(!rows.isConnected||request!==marker)return
      if(!append)rows.innerHTML=blankState('cloud','Couldn’t load places',e.message)
      else notify(e.message)
      more.hidden=false
      more.textContent='Try again'
    }finally{
      if(request===marker)more.disabled=false
    }
  }
  more.onclick=()=>{more.textContent='Show more';load(offset>0)}
  input.oninput=()=>{request++;clearTimeout(timer);timer=setTimeout(()=>load(),220)}
  await load()
  await restoreList(restore,rows,more,load,()=>input.value===restore.filters)
}

function updateDot(unread){
  if(user)user.newUpdates=!!unread
  $('updates').classList.toggle('hasUpdates',!!unread)
  $('updates').setAttribute('aria-label',unread?'Updates · New replies':'Updates')
}
async function showUpdates(){
  const ticket=++sequence
  const data=await api('updates')
  if(ticket!==sequence)return
  const fresh=data.rows.some(r=>r.created>data.readUntil)
  updateDot(fresh)
  panel('updates',pageHeading('Community','Updates',fresh?btn('readUpdates','Mark all read','fit'):'')+
    '<p>Recent comments on your spots and replies to your posts from the last 30 days.</p>'+
    '<div id="updateList">'+(data.rows.map((row,i)=>'<button type="button" id="update'+i+'" class="updateRow'+(row.created>data.readUntil?' fresh':'')+'">'+
      '<i>'+icon(row.kind==='spot'?'pin':row.kind)+'</i><span><small>@'+esc(row.author)+(row.kind==='spot'?' commented':' replied')+' · '+timeStamp(row.created)+'</small><b>'+esc(row.title)+'</b>'+
      '<span>'+esc(row.snippet)+'</span></span></button>').join('')||
      blankState('updates','You’re caught up','New replies appear here. Private conversations stay in Messages.',btn('goForum','Browse forum','fit')))+'</div>')
  on('goForum',forum)
  data.rows.forEach((row,i)=>on('update'+i,async()=>{
    if(row.kind==='spot')await placePage(row.target)
    else await thread(row.target,row.kind==='kit')
    highlightContribution(row.id)
  }))
  on('readUpdates',async e=>{
    const button=e.currentTarget
    button.disabled=true
    try{
      await api('readUpdates',{until:data.rows[0].created})
      if(!button.isConnected)return
      button.remove()
      document.querySelectorAll('#updateList .fresh').forEach(el=>el.classList.remove('fresh'))
      updateDot(false)
    }finally{button.disabled=false}
  })
}

function highlightContribution(id){
  const el=document.querySelector('[data-contribution="'+CSS.escape(id)+'"]')
  if(el){el.scrollIntoView({block:'center'});el.classList.add('targetNote')}
}
// Android's Back key dismisses transient surfaces before moving in web history.
window.diBack=()=>{
  const dialog=['viewer','modal','directoryMenu'].map($).find(d=>d?.open)
  if(dialog?.id==='viewer'&&dialog.classList.contains('magnified')){$('zoomPhoto').click();return true}
  if(dialog){dialog.close();return true}
  if($('app').hidden)return false
  if($('hits').childElementCount){
    $('hits').dispatchEvent(new Event('dismiss'))
    $('search').elements.q.blur()
    return true
  }
  if(map?._popup){map.closePopup();return true}
  if(!$('app').classList.contains('full')){
    if($('panel').hidden){$('collapse').click();return true}
    if($('panel').classList.contains('expanded') && $('grip')){
      $('grip').dispatchEvent(new Event('lower'));return true
    }
  }
  return false
}
async function sharePage(title){
  if(androidBuild>=10 && /^\/(places|kit|forum|profile)\/[\w.-]+$/.test(location.pathname)){
    location.assign('decayindex://share')
    return
  }
  const url=new URL(location.pathname,appHost?'https://app.decayindex.co.uk':location.origin).href
  if(navigator.share)try{
    await navigator.share({title:'DecayIndex · '+title,url})
    return
  }catch(e){if(e.name==='AbortError')return}
  await copyText(url)
}

function showRelease(){
  popup('What’s new in 1.1',
    '<div class="releaseArt"><img src="/mark.svg" width="52" height="52" alt=""><span>DecayIndex <b>1.1</b></span></div>'+
    [['library','My places','Bookmark a place privately or find the spots you added and visited.'],
     ['frame','A closer look','Filter to the area on screen. Pick a quick filter or combine several.'],
     ['updates','Updates','Catch up on replies to your posts and notes on your spots.'],
     ['grid','Faster navigation','Search features from the menu. On a keyboard, use Ctrl or ⌘ + K.']
    ].map(([symbol,label,description])=>'<div class="releaseRow">'+icon(symbol)+'<div><b>'+label+'</b><p>'+description+'</p></div></div>').join('')+
    actionButton('openLibrary','library','Open My places','primary wide'))
  on('openLibrary',()=>{$('modal').close();myPlaces()})
}
document.addEventListener('keydown',e=>{
  if(e.key.toLowerCase()!=='k'||!(e.metaKey||e.ctrlKey)||e.altKey||e.isComposing||$('app').hidden)return
  if($('modal').open||$('viewer').open)return
  e.preventDefault()
  if($('directoryMenu').open)$('directoryMenu').close()
  else $('openMenu').click()
})

const featureScripts=new Map()
function loadFeature(name){
  if(featureScripts.has(name))return featureScripts.get(name)
  const loading=new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='/'+name+'.js?v=110a'
    script.onload=()=>resolve()
    script.onerror=()=>{
      featureScripts.delete(name)
      script.remove()
      reject(Error('Couldn’t load this feature. Check your connection and try again.'))
    }
    document.head.append(script)
  })
  featureScripts.set(name,loading)
  return loading
}

function sampleMap(mode){
  const data={
    private:['Private map','Keep it to yourself.','Only you can open your private map. Bookmark spots from other maps in My places without announcing a visit.'],
    shared:['Shared map','Bring your team.','Invite members to edit a shared map. Add photos, compare notes and choose who can manage invitations.'],
    public:['Community map','Share with members.','Publish a spot to the community map. Members can rate it, add photos and reply. Follow the conversation in Updates.']
  }
  const [tag,heading,body]=data[mode]
  for(const el of document.querySelectorAll('.sampleControls button'))el.setAttribute('aria-pressed',String(el.dataset.mode===mode))
  $('mapSample').dataset.mode=mode
  $('sampleHeading').textContent=heading
  $('sampleTag').textContent=tag
  $('sampleBody').textContent=body
  if(!reduced())$('sampleHeading').parentElement.animate([{opacity:.2,translate:'0 5px'},{opacity:1,translate:'none'}],{duration:280,easing:'ease-out'})
}
for(const button of document.querySelectorAll('.sampleControls button'))button.onclick=()=>sampleMap(button.dataset.mode)

// Keep the controls still while enlarging an image. Clamp to the actual picture
// (including old uploads that the member has corrected with the aspect selector).
function photoZoom(viewer,photo){
  const button=$('zoomPhoto')
  let scale=1,dx=0,dy=0,drag,frame
  const active=()=>scale>1
  function bounds(){
    const ratio=Number($('photoFit')?.value)||(photo.naturalWidth/photo.naturalHeight)||1
    const w=viewer.clientWidth,h=viewer.clientHeight
    return {x:Math.max(0,(Math.min(w,h*ratio)*scale-w)/2),y:Math.max(0,(Math.min(h,w/ratio)*scale-h)/2)}
  }
  function draw(){
    frame=null
    const {x,y}=bounds()
    dx=Math.max(-x,Math.min(x,dx))
    dy=Math.max(-y,Math.min(y,dy))
    photo.style.transform=active()?'translate3d('+dx+'px,'+dy+'px,0) scale('+scale+')':''
  }
  function update(value,origin){
    drag=null
    scale=value
    dx=origin?(viewer.clientWidth/2-origin.clientX)*(scale-1):0
    dy=origin?(viewer.clientHeight/2-origin.clientY)*(scale-1):0
    const label=active()?'Reset zoom':'Zoom in'
    button.setAttribute('aria-label',label)
    button.title=label
    button.innerHTML=icon(active()?'zoomOut':'zoomIn')
    viewer.classList.toggle('magnified',active())
    viewer.classList.remove('movingPhoto')
    draw()
  }
  const reset=()=>update(1)
  const toggle=e=>active()?reset():update(2.5,e)
  button.onclick=()=>toggle()
  photo.draggable=false
  photo.ondblclick=toggle
  photo.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||!active())return
    drag={x:e.clientX-dx,y:e.clientY-dy,id:e.pointerId}
    viewer.classList.add('movingPhoto')
    photo.setPointerCapture(e.pointerId)
  }
  photo.onpointermove=e=>{
    if(e.pointerId!==drag?.id)return
    dx=e.clientX-drag.x
    dy=e.clientY-drag.y
    if(!frame)frame=requestAnimationFrame(draw)
  }
  photo.onlostpointercapture=photo.onpointercancel=()=>{drag=null;viewer.classList.remove('movingPhoto')}
  const key=e=>{
    if(['+','=','z'].includes(e.key))toggle()
    else if(!active())return false
    else if(['0','-','Escape'].includes(e.key))reset()
    else if(e.key==='ArrowRight')dx-=72
    else if(e.key==='ArrowLeft')dx+=72
    else if(e.key==='ArrowUp')dy+=72
    else if(e.key==='ArrowDown')dy-=72
    else return false
    e.preventDefault()
    draw()
    return true
  }
  window.addEventListener('resize',draw)
  viewer.addEventListener('close',()=>{
    cancelAnimationFrame(frame)
    window.removeEventListener('resize',draw)
    if(!viewer.open){
      viewer.classList.remove('movingPhoto','magnified')
      viewer.replaceChildren()
      viewer.onkeydown=viewer.onclick=null
    }
  },{once:true})
  return {active,reset,key}
}
