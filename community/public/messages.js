let dmTimer
// Unsent text stays in this page's memory, scoped to the sender and recipient.
// A fresh page, logout or account switch drops it without a storage write.
const chatDrafts=new Map()
const chatKey=peer=>user.who+'/'+peer
function rememberChat(key,body){
  chatDrafts.delete(key)
  if(body)chatDrafts.set(key,body)
  if(chatDrafts.size>6)chatDrafts.delete(chatDrafts.keys().next().value)
}
function unreadIndicator(n){
  user.unread=n
  $('messages').classList.toggle('hasMail',n>0)
  $('messages').setAttribute('aria-label',n?'Messages · '+n+' unread chats':'Messages')
}
function startChat(){
  popup('New message',form('startChat',
    '<label for="personQuery">Name or username</label><input name="name" id="personQuery" placeholder="Search members" maxlength="60" autocapitalize="none" autocomplete="off" required>'+
    '<div id="personChoices" role="status"></div>','Open conversation')+btn('browsePeople','Browse all members','plain'))
  const choices=$('personChoices'),input=$('personQuery')
  let request=0,timer
  const open=async name=>{
    if(!choices.isConnected||!$('modal').open)return
    await messages(name,()=>choices.isConnected&&$('modal').open)
    if(choices.isConnected)$('modal').close()
  }
  async function suggest(){
    if(!choices.isConnected||!$('modal').open)return
    const id=++request
    try{
      const {users}=await api('dmPeople',{search:input.value},true)
      if(request!==id||!choices.isConnected)return
      choices.innerHTML=users.map((u,i)=>'<button type="button" id="chatWith'+i+'">'+avatar(u,34)+
        '<span><b>'+esc(u.display||u.id)+'</b><small>@'+esc(u.id)+'</small></span>'+icon('arrow')+'</button>').join('')||
        '<p>No members found. Try a shorter name.</p>'
      users.forEach((u,i)=>on('chatWith'+i,()=>open(u.id)))
    }catch(e){if(request===id)choices.textContent=e.message}
  }
  input.oninput=()=>{
    request++
    choices.replaceChildren()
    clearTimeout(timer)
    timer=setTimeout(suggest,240)
  }
  input.focus()
  suggest()
  on('browsePeople',()=>{$('modal').close();people()})
  submit('startChat',async p=>{
    const name=p.name.trim().replace(/^@/,'').toLowerCase()
    if(!/^[a-z0-9_-]{3,24}$/.test(name))throw Error('Choose a member or enter their exact username.')
    await open(name)
  })
}
async function messages(peer,valid=()=>true){
  if(exampleMode)return notify('Messaging is unavailable in the example account')
  const request=++sequence
  const data=await api(peer?'dmThread':'dmInbox',peer?{name:peer}:{})
  if(request!==sequence||!valid())return
  unreadIndicator(data.unread)
  const person=data.person||{id:peer}
  const header=peer?
    '<div class="chatHeader">'+actionButton('allChats','back','Inbox','plain',true)+
    '<button class="plain" id="dmProfile">'+avatar(person,38)+'<span><b>'+esc(person.display||peer)+'</b><small>@'+esc(peer)+'</small></span></button>'+
    actionButton('chatOptions','more','Conversation options','',true)+'</div>':
    pageHeading('Inbox','Messages',actionButton('newChat','plus','New message','primary fit'))
  panel('messages','<section class="mail'+(peer?' chatting':'')+'">'+header+
    (peer?'<div class="chatWindow"><div id="conversation" role="log" aria-label="Messages"></div>'+
      '<button id="latestChat" hidden type="button">New messages ↓</button></div>'+
      (data.disabled?'<p class="mutedNote">Messaging is off for this conversation.</p>':
      '<form id="dmCompose"><textarea aria-label="Message" placeholder="Write a message…" name="body" rows="1" maxlength="1500" required></textarea>'+
      '<button class="primary fit" aria-label="Send message" title="Send · Ctrl or ⌘ + Enter">'+icon('send')+'</button></form>'):
      '<div class="inboxTools"><div class="searchField">'+icon('finder')+'<input type="search" id="chatSearch" maxlength="60" autocomplete="off" aria-label="Search conversations by member" placeholder="Search conversations"></div>'+
      actionButton('chatPrivacy','settings','Message settings','',true)+'</div>'+
      (data.off?'<p class="mutedNote">Messages are off. Open message settings to enable chats.</p>':'')+
      '<div id="chatList"></div><p class="chatNote">'+icon('lock')+'<span>Only participants can open a conversation in the app. Messages are stored on the server without end-to-end encryption.</span></p>')+
    '</section>',true,'/messages'+(peer?'/'+peer:''))
  const view=document.querySelector('#panel .mail')
  const current=()=>view.isConnected&&page==='messages'
  if(!peer){
    on('chatPrivacy',()=>{
      popup('Message settings','<p>'+(data.off?'Messages are turned off. Your conversations are still here.':'Members can send you messages. You can also block someone from their chat.')+
        '</p>'+btn('allowDM',data.off?'Enable messages':'Turn off messages',data.off?'primary':'wide danger'))
      on('allowDM',async e=>{
        e.currentTarget.disabled=true
        try{
          await api('dmSettings',{off:!data.off})
          if(!current())return
          if($('allowDM'))$('modal').close()
          await messages()
        }finally{if($('allowDM'))$('allowDM').disabled=false}
      })
    })
    on('newChat',startChat)
    const search=$('chatSearch'),list=$('chatList')
    let generation=0,signature='',checking=false,timer,expanded=false
    function render(rows,more=false){
      if(!current())return
      if(!more){
        list.replaceChildren()
        signature=JSON.stringify(rows)
      }
      $('olderChats')?.remove()
      for(const r of rows){
        const button=document.createElement('button')
        button.className='chatRow'+(r.unread?' unread':'')
        button.innerHTML=avatar({...r,id:r.peer},46)+'<span><b>'+esc(r.display||r.peer)+'</b><small>'+
          (chatDrafts.has(chatKey(r.peer))?'<em>Unsent draft</em>':(r.sender===user.who?'You · ':'')+esc(r.body))+'</small></span><span>'+timeStamp(r.sent)+
          (r.unread?'<strong>'+r.unread+'</strong>':'')+'</span>'
        button.onclick=()=>messages(r.peer)
        list.append(button)
      }
      if(!list.children.length){
        const term=!!search.value.trim()
        list.innerHTML=blankState(term?'finder':'invite',term?'No matching chats':'Start a conversation',
          term?'Search by name or username.':'Find a member by name or message them from their profile.',
          btn('startFresh',term?'Clear search':'Find members','fit'))
        on('startFresh',()=>{if(!term)return startChat();search.value='';load()})
      }
      if(rows.length===30){
        list.insertAdjacentHTML('beforeend',btn('olderChats','Older chats'))
        on('olderChats',()=>load(rows.at(-1).latest))
      }
    }
    async function load(before=0,poll=false){
      if(!current())return
      const id=++generation
      if(before)$('olderChats').disabled=true
      checking=true
      try{
        const result=await api('dmInbox',{search:search.value,...(before?{before}:{})},true)
        if(!current()||id!==generation)return
        unreadIndicator(result.unread)
        expanded=!!before
        if(!poll||signature!==JSON.stringify(result.threads))render(result.threads,!!before)
      }catch(e){
        if(current()&&id===generation&&!poll){
          if(before)notify(e.message)
          else{
            list.innerHTML=blankState('cloud','Couldn’t load chats',e.message,btn('retryMail','Try again','fit'))
            on('retryMail',()=>load())
          }
        }
      }finally{
        if(id===generation){
          checking=false
          if(current()&&$('olderChats'))$('olderChats').disabled=false
        }
      }
    }
    render(data.threads)
    search.oninput=()=>{
      clearTimeout(timer)
      generation++
      checking=true
      timer=setTimeout(()=>load(),240)
    }
    dmTimer=setInterval(()=>{
      if(checking||expanded||!current()||document.hidden||$('modal').open||!navigator.onLine)return
      load(0,true)
    },15000)
    return
  }
  on('chatOptions',()=>{
    popup('Conversation options','<p>@'+esc(peer)+'</p>'+btn('reportChat','Report conversation')+
      btn('muteChat',data.blocked?'Unblock member':'Block member','wide danger'))
    on('reportChat',()=>reportForm('Chat with @'+peer))
    on('muteChat',async e=>{
      e.currentTarget.disabled=true
      try{
        await api('dmBlock',{name:peer,off:!data.blocked})
        chatDrafts.delete(chatKey(peer))
        if(!current())return
        if($('muteChat'))$('modal').close()
        await messages(peer)
      }finally{if($('muteChat'))$('muteChat').disabled=false}
    })
  })
  on('dmProfile',()=>profile(peer))
  on('allChats',()=>messages())
  const box=$('conversation'),latestButton=$('latestChat')
  const day=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'})
  const clock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit'})
  const bubble=r=>'<div class="bubble '+(r.sender===user.who?'mine':'')+'" data-day="'+day.format(r.sent)+'">'+esc(r.body)+
    '<time datetime="'+new Date(r.sent).toISOString()+'" title="'+day.format(r.sent)+'">'+clock.format(r.sent)+'</time></div>'
  function addDayLabels(){
    let last=''
    for(const el of box.querySelectorAll('.bubble')){
      const header=el.previousElementSibling
      if(last!==el.dataset.day){
        if(!header?.classList.contains('chatDay'))el.insertAdjacentHTML('beforebegin','<div class="chatDay">'+el.dataset.day+'</div>')
      }else if(header?.classList.contains('chatDay'))header.remove()
      last=el.dataset.day
    }
  }
  function prepend(rows){
    const height=box.scrollHeight
    $('olderDM')?.remove()
    box.insertAdjacentHTML('afterbegin',(rows.length===50?btn('olderDM','Earlier messages','plain'):'')+rows.map(bubble).join(''))
    addDayLabels()
    box.scrollTop+=box.scrollHeight-height
    on('olderDM',async e=>{
      const button=e.currentTarget
      button.disabled=true
      try{
        const d=await api('dmThread',{name:peer,before:rows[0].id})
        if(current())prepend(d.rows)
      }finally{button.disabled=false}
    })
  }
  function bottom(){
    box.scrollTop=box.scrollHeight
    latestButton.hidden=true
  }
  const atEnd=()=>box.scrollHeight-box.scrollTop-box.clientHeight<65
  box.onscroll=()=>{if(atEnd())latestButton.hidden=true}
  latestButton.onclick=bottom
  if(data.rows.length)prepend(data.rows)
  else box.innerHTML='<div id="emptyChat">'+avatar(person,62)+'<b>@'+esc(peer)+'</b><p>Only you and this member can open this chat in the app. Messages are stored without end-to-end encryption.</p></div>'
  bottom()
  let latest=data.rows.at(-1)?.id||0
  let checking=false,revision=0
  async function refresh(force=false){
    if(!current()||document.hidden||(!force && (checking||!navigator.onLine||$('modal').open)))return
    const request=++revision
    checking=true
    let d
    try{
      d=await api('dmThread',{name:peer,after:latest},true)
    }finally{
      if(request===revision)checking=false
    }
    if(!current()||request!==revision)return
    if(data.disabled!==d.disabled)return messages(peer)
    unreadIndicator(d.unread)
    const rows=d.rows.filter(r=>r.id>latest)
    const stick=atEnd()
    if(rows.length){
      $('emptyChat')?.remove()
      box.insertAdjacentHTML('beforeend',rows.map(bubble).join(''))
      latest=rows.at(-1).id
      addDayLabels()
      latestButton.hidden=stick||force
    }
    if(force||stick)bottom()
  }
  if(!data.disabled){
    const composer=$('dmCompose'),input=composer.elements.body,key=chatKey(peer)
    input.oninput=()=>{
      rememberChat(key,input.value)
      const stick=atEnd()
      input.style.height='auto'
      input.style.height=Math.min(input.scrollHeight+2,120)+'px'
      if(stick)bottom()
    }
    if(chatDrafts.has(key)){
      input.value=chatDrafts.get(key)
      input.oninput()
      bottom()
    }
    input.onkeydown=e=>{
      if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){
        e.preventDefault()
        composer.requestSubmit()
      }
    }
    let pending
    submit('dmCompose',async p=>{
      if(!p.body.trim())throw Error('Write a message first.')
      if(!pending||pending.body!==p.body)pending={body:p.body,nonce:crypto.randomUUID()}
      await api('dmSend',{name:peer,...pending})
      pending=null
      if(chatDrafts.get(key)===p.body)chatDrafts.delete(key)
      if(!current())return
      if(input.value===p.body){composer.reset();input.style.height=''}
      if(matchMedia('(pointer:fine)').matches)input.focus()
      await refresh(true)
    })
  }
  dmTimer=setInterval(()=>refresh().catch(()=>{}),7000)
}
