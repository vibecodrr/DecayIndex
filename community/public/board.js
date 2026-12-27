// Discussions and Kit share the same reader, filters and reply composer.
const kitTypes=['Full kit','Lighting','Clothing','Photography','Safety','Other']
function kitItems(x){
  return '<div class="gearList">'+JSON.parse(x.gear).map(item=>
    '<div>'+icon('kit')+'<b>'+esc(item.name)+'</b>'+
    (item.link?ext(item.link,new URL(item.link).hostname):'')+'</div>'
  ).join('')+'</div>'
}
function kitFields(){
  return '<label>Category<select name="kit">'+kitTypes.map(t=>'<option>'+t+'</option>').join('')+
    '</select></label><div id="gearRows"></div>'+btn('moreGear','＋ Add another item')+
    '<p>List up to 10 items. Mention any sponsorship or affiliate benefit in your notes.</p>'
}
function addGear(){
  const list=$('gearRows')
  const item=document.createElement('div')
  item.className='gearRow'
  item.innerHTML='<label>Product or item<input required maxlength="100" placeholder="e.g. Waterproof camera bag"></label>'+
    '<label>Product link · optional<input type="url" maxlength="1024" placeholder="https://" inputmode="url"></label>'+
    '<button type="button" class="plain danger" aria-label="Remove item">×</button>'
  list.append(item)
  $('moreGear').hidden=list.children.length>=10
  item.querySelector('button').onclick=()=>{item.remove();$('moreGear').hidden=false}
  if(list.children.length>1)item.querySelector('input').focus()
}

const likeButton = (x) =>
  '<button type="button" class="like" data-like="' +
  x.id +
  '" aria-label="Like this contribution" aria-pressed="' +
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

const boardPreferences=new Map()
function forum(){return openBoard(false)}
function kitFeed(){return openBoard(true)}
function boardCard(x,i,u,kit){
  const id=(kit?'kitPost':'post')+i
  const items=kit ? JSON.parse(x.gear) : []
  return '<article class="storyCard'+(kit?' kitCard':'')+'">'+
    '<div class="storyMeta">'+byline(u)+timeStamp(x.created)+'</div>'+
    (kit?'<div class="kitLabel">'+icon('kit')+esc(x.kit)+' · '+items.length+(items.length===1?' item':' items')+'</div>':'')+
    '<h3><button class="plain storyTitle" id="'+id+'">'+esc(x.title)+'</button></h3>'+
    '<p class="storyBody">'+esc(x.body.slice(0,300))+(x.body.length>300?'…':'')+'</p>'+
    (kit?'<div class="kitPreview">'+items.slice(0,3).map(x=>'<span>'+esc(x.name)+'</span>').join('')+
       (items.length>3?'<span>+'+(items.length-3)+'</span>':'')+'</div>':'')+
    photoGrid(x.photos,x.title||'Member photo')+
    '<div class="storyFoot">'+likeButton(x)+
    actionButton('open'+id,'forum',x.replies+(x.replies===1?' reply':' replies'),'plain')+
    actionButton('read'+id,'arrow',kit?'View kit':'Open','plain readStory')+'</div></article>'
}
async function openBoard(kit,restore){
  const key=kit?'kit':'forum',postId=kit?'newKit':'newPost',searchId=kit?'gearSearch':'filterTopics'
  const fresh=()=>({search:'',order:'new',category:'',mine:false,unanswered:false,photos:false})
  const cacheKey=user.who+'/'+key
  const state=restore?.filters?{...restore.filters}:boardPreferences.get(cacheKey)||fresh()
  boardPreferences.set(cacheKey,state)
  const filters=[['photos','Photos'],['unanswered','Unanswered'],['mine','My posts']]
  const searchTitle=kit?'Search gear or @member':'Search discussions or @member'
  panel(key,'<div class="board">'+
    '<div class="boardTools">'+pageHeading('Community',kit?'Kit':'Forum',actionButton(postId,'plus',kit?'Share kit':'New post','primary fit'))+
    '<div class="segments tabs">'+actionButton('boardForum','forum','Discussions',kit?'':'active')+
    actionButton('boardKit','kit','Kit',kit?'active':'')+'</div>'+
    '<div class="searchField">'+icon('finder')+'<input id="'+searchId+'" type="search" maxlength="100" autocomplete="off" aria-label="'+searchTitle+'" placeholder="'+(kit?'Search gear':'Search posts')+'"></div>'+
    '<div class="boardOptions">'+(kit?'<select id="kitType" aria-label="Filter kit category"><option value="">All categories</option>'+
      kitTypes.map(t=>'<option>'+t+'</option>').join('')+'</select>':'')+
    '<select id="feedSort" aria-label="Order posts"><option value="new">Latest</option><option value="likes">Top likes</option><option value="replies">Replies</option></select></div>'+
    '<div class="boardChecks">'+filters.map(([id,name])=>'<button id="board'+id+'" aria-pressed="false">'+name+'</button>').join('')+
    '</div>'+btn('clearBoard','Clear filters','plain')+
    '<p class="boardHint">'+(kit?'Share what’s in your bag. Open a post to see products and links.':'Share stories, ask a question or post a photo. Replies to your posts appear in Updates.')+'</p></div>'+
    '<div class="boardStories"><div id="feed"></div><div id="feedStatus" role="status"></div>'+btn('older','More posts')+'</div></div>')
  const feed=$('feed'),status=$('feedStatus'),more=$('older'),search=$(searchId)
  const category=$('kitType'),sort=$('feedSort')
  $('board'+(kit?'Kit':'Forum')).setAttribute('aria-current','page')
  on('boardKit',()=>{if(!kit)kitFeed()})
  on('boardForum',()=>{if(kit)forum()})
  on(postId,()=>compose('',kit))
  let generation=0,offset=0,serial=0,timer
  const seen=new Set()
  const filtered=()=>!!(state.search.trim()||state.category||filters.some(([id])=>state[id]))
  function sync(){
    search.value=state.search
    sort.value=state.order
    if(category)category.value=state.category
    for(const [id] of filters)$('board'+id).setAttribute('aria-pressed',String(state[id]))
    $('clearBoard').hidden=!filtered()&&state.order==='new'
  }
  function reset(){
    Object.assign(state,fresh())
    sync()
    load()
  }
  async function load(append=false){
    if(!feed.isConnected)return
    const g=++generation
    clearTimeout(timer)
    more.disabled=true
    more.hidden=!append
    feed.setAttribute('aria-busy','true')
    if(!append&&!feed.childElementCount)status.innerHTML='<div class="loadingRows" aria-label="Loading posts"></div>'
    try {
      const d=await api('forum',{withAuthors:true,browse:true,kit,...state,offset:append?offset:0},true)
      if(!feed.isConnected||g!==generation)return
      user.ranks=d.ranks
      user.posters=d.posters
      if(!append){
        seen.clear()
        feed.replaceChildren()
        offset=serial=0
      }
      offset+=d.rows.length
      const users=new Map(d.users.map(u=>[u.id,u]))
      const links=[]
      feed.insertAdjacentHTML('beforeend',d.rows.map(x=>{
        if(seen.has(x.id))return ''
        seen.add(x.id)
        const i=serial++
        links.push([(kit?'kitPost':'post')+i,x.id])
        return boardCard(x,i,users.get(x.author)||{id:x.author,display:x.author},kit)
      }).join(''))
      for(const [id,target] of links){
        const title=$(id)
        title.dataset.anchor=target
        for(const prefix of ['','open','read'])on(prefix+id,()=>{
          rememberPosition(feed,feed.childElementCount,title,{...state})
          thread(target,kit)
        })
      }
      status.innerHTML=''
      if(!seen.size){
        const noMatch=filtered()
        status.innerHTML=blankState(noMatch?'finder':key,
          noMatch?'No matching posts':kit?'What’s in your bag?':'Start a discussion',
          noMatch?'Try a shorter search or clear the filters.':kit?'Recommend gear and share what you use it for.':'Ask a question or share a photo with other members.',
          btn('resetFeed',noMatch?'Clear filters':kit?'Share your kit':'Write a post','fit'))
        on('resetFeed',noMatch?reset:()=>compose('',kit))
      }
      more.hidden=!d.more
    }catch(e){
      if(g!==generation||!feed.isConnected)return
      if(!append)feed.replaceChildren()
      status.innerHTML=blankState('cloud','Couldn’t load posts',e.message,btn('retryBoard','Try again','fit'))
      more.hidden=true
      on('retryBoard',()=>load(append))
    }finally{
      if(g===generation){feed.removeAttribute('aria-busy');more.disabled=false}
    }
  }
  on('clearBoard',reset)
  on('older',()=>load(true))
  search.oninput=()=>{
    state.search=search.value
    $('clearBoard').hidden=!filtered()&&state.order==='new'
    generation++
    more.disabled=true
    clearTimeout(timer)
    timer=setTimeout(()=>load(),220)
  }
  search.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();load();search.blur()}}
  sort.onchange=()=>{state.order=sort.value;sync();load()}
  if(category)category.onchange=()=>{state.category=category.value;sync();load()}
  for(const [id] of filters)on('board'+id,()=>{state[id]=!state[id];sync();load()})
  sync()
  await load()
  await restoreList(restore,feed,more,load,()=>JSON.stringify(restore.filters)===JSON.stringify(state))
}

// Keep a few text drafts in this tab only. Never persist photos or drafts to disk.
const drafts=new Map()
function compose(parent='',kit=false){
  const key=user.who+'/'+(parent||(kit?'kit':'forum'))
  const draft=drafts.get(key)
  popup(parent?'Reply':kit?'Share your kit':'Start a discussion',
    form('compose',(parent?'':field('title',kit?'Kit title':'Title',120,draft?.title||''))+
      (kit?kitFields():'')+
      field('body',kit?'Why do you recommend it?':'Message',5000,draft?.body||'','note')+
      '<div class="writeInfo"><span id="draftHint" role="status"></span><span id="writeCount"></span></div>'+
      '<div id="uploadPost"></div>'+(draft?btn('discard','Discard draft','plain danger'):''),
      parent?'Post reply':kit?'Publish kit':'Publish post'))
  const formEl=$('compose')
  const body=formEl.elements.body
  body.placeholder=parent?'Write a reply…':kit?'What works well? Anything to watch for?':'Share a story or ask the community…'
  if(kit){
    if(draft)formEl.elements.kit.value=draft.kit
    for(const [name,url] of draft?.items?.length?draft.items:[['','']]){
      addGear()
      const fields=$('gearRows').lastElementChild.querySelectorAll('input')
      fields[0].value=name
      fields[1].value=url
    }
    on('moreGear',addGear)
  }
  const photos=picker('uploadPost')
  function remember(){
    if(!formEl.isConnected)return
    const d=Object.fromEntries(new FormData(formEl))
    const entry={title:d.title,body:d.body,kit:d.kit}
    if(kit)entry.items=Array.from($('gearRows').children,row=>Array.from(row.querySelectorAll('input'),i=>i.value))
    drafts.delete(key)
    if(d.title||d.body||entry.items?.some(x=>x[0]||x[1]))drafts.set(key,entry)
    if(drafts.size>6)drafts.delete(drafts.keys().next().value)
    $('draftHint').textContent=drafts.has(key)?'Text kept in this tab':''
    $('writeCount').textContent=body.value.length.toLocaleString('en-GB')+' / 5,000'
  }
  formEl.oninput=remember
  if(kit)$('gearRows').addEventListener('click',e=>{if(e.target.closest('button'))remember()})
  remember()
  if(draft)$('draftHint').textContent='Text restored · reattach any photos'
  on('discard',()=>{drafts.delete(key);compose(parent,kit)})
  submit('compose',async p=>{
    if(kit){
      p.gear=Array.from($('gearRows').children,row=>{
        const [name,url]=row.querySelectorAll('input')
        return {name:name.value.trim(),link:url.value.trim()}
      })
      if(!p.gear.length)throw Error('Add at least one item')
    }
    const before=drafts.get(key)
    const r=await api('post',{...p,parent,photos:photos()})
    if(before===drafts.get(key))drafts.delete(key)
    if(!formEl.isConnected||!$('modal').open)return
    $('modal').close()
    await thread(r.id,kit)
    if(parent&&document.querySelector('.threadView'))document.querySelector('.threadView article:last-of-type')?.scrollIntoView({block:'center'})
  })
}

async function thread(id,fromKit=false){
  const n=++sequence,d=await api('thread',{id,withAuthors:true}),rows=d.rows
  if(n!==sequence)return
  if(!rows.length){notify('This discussion is no longer available.');return fromKit?kitFeed():forum()}
  const kit=rows[0].kit,back=kit?kitFeed:forum
  user.ranks=d.ranks
  user.posters=d.posters
  panel(kit?'kit':'forum','<section class="threadView">'+
    '<div class="threadActions">'+actionButton('topics','back',kit?'Kit':'Forum','plain')+
    actionButton('shareThread','share','Share','plain',true)+actionButton('reportTopic','flag','Report','plain',true)+
    actionButton('reply','forum','Reply','primary fit')+'</div>'+
    '<h2>'+esc(rows[0].title)+'</h2>'+
    rows.map((x,i)=>(i===1?'<h3 class="replyCount">'+(rows.length-1)+(rows.length===2?' reply':' replies')+'</h3>':'')+
      '<article class="storyCard" data-contribution="'+esc(x.id)+'"><div class="storyMeta">'+byline(author(d.users,x.author))+timeStamp(x.created)+'</div>'+
      '<p class="storyBody">'+esc(x.body)+'</p>'+
      photoGrid(x.photos,x.title||'Member contribution')+
      (kit&&!i?'<div class="kitLabel">'+icon('kit')+esc(kit)+'</div>'+kitItems(x):'')+
      '<div class="storyFoot">'+likeButton(x)+
      (x.author===user.who||allowed('forum')?btn('del'+i,'Delete','danger plain'):'')+'</div></article>').join('')+
    btn('answer',rows.length>1?'Write a reply':'Be the first to reply','primary')+'</section>',true,(kit?'/kit/':'/forum/')+id)
  on('reply',()=>compose(id))
  on('answer',()=>compose(id))
  on('shareThread',()=>sharePage(rows[0].title))
  on('reportTopic',()=>reportForm('Discussion '+location.pathname))
  on('topics',()=>{
    const prior=returns.get(history.state?.priorList)
    if(prior?.who===user.who&&prior.path===(kit?'/kit':'/forum'))history.back()
    else back()
  })
  rows.forEach((x,i)=>on('del'+i,async()=>{
    if(confirm(i?'Delete reply?':'Delete discussion and all replies?')){
      const token=sequence
      await api('deletePost',{id:x.id})
      if(token===sequence)i?thread(id):back()
    }
  }))
}
