let dmTimer
function unreadIndicator(n){
  user.unread=n
  $('messages').classList.toggle('hasMail',n>0)
  $('messages').setAttribute('aria-label',n?'Messages · '+n+' unread chats':'Messages')
}
async function messages(peer){
  if(exampleMode)return notify('Messaging is unavailable in the example account')
  const request=++sequence
  const data=await api(peer?'dmThread':'dmInbox',peer?{name:peer}:{})
  if(request!==sequence)return
  unreadIndicator(data.unread)
  const header=peer?
    btn('allChats','← Inbox','plain')+btn('dmProfile','@'+peer,'plain')+btn('muteChat',data.blocked?'Unblock':'Block','plain'):
    '<h2>Messages</h2>'+btn('newChat','New message','primary fit')
  panel('messages','<section class="mail"><div class="row mailHeader">'+header+'</div>'+
    (peer?btn('reportChat','Report conversation','plain')+'<div id="conversation" aria-label="Messages"></div>'+
      (data.disabled?'<p>Messaging is turned off for this conversation.</p>':
      '<form id="dmCompose"><textarea aria-label="Message" placeholder="Write a message…" name="body" rows="2" maxlength="1500" required></textarea><button class="primary fit">Send</button></form>'):
      '<p>Only participants can open a chat in the app. Messages are stored on the server without end-to-end encryption.</p>'+
      btn('allowDM',data.off?'Enable messages':'Turn off messages','plain')+'<div id="chatList"></div>')+
    '</section>',true,'/messages'+(peer?'/'+peer:''))
  const version=sequence
  const current=()=>version===sequence && page==='messages'
  if(!peer){
    on('allowDM',async()=>{
      await api('dmSettings',{off:!data.off})
      if(current())await messages()
    })
    on('newChat',()=>{
      popup('New message',form('startChat',field('name','Member username',25),'Open conversation')+btn('browsePeople','Browse members','plain'))
      on('browsePeople',()=>{$('modal').close();people()})
      submit('startChat',async p=>{
        const name=p.name.trim().replace(/^@/,'').toLowerCase()
        if(!/^[a-z0-9_-]{3,24}$/.test(name))throw Error('Enter a username')
        await messages(name)
        $('modal').close()
      })
    })
    const render=(rows,more=false)=>{
      if(!current())return
      const list=$('chatList')
      if(!more)list.replaceChildren()
      $('olderChats')?.remove()
      for(const r of rows){
        const button=document.createElement('button')
        button.className='chatRow'
        button.innerHTML=avatar({...r,id:r.peer},38)+'<span><b>@'+esc(r.peer)+'</b><small>'+esc(r.body)+'</small></span>'+
          (r.unread?'<strong>'+r.unread+'</strong>':'')
        button.onclick=()=>messages(r.peer)
        list.append(button)
      }
      if(!list.children.length)list.innerHTML='<p>No messages yet. Start a chat with a username or visit a member’s profile.</p>'
      if(rows.length===30){
        list.insertAdjacentHTML('beforeend',btn('olderChats','Older chats'))
        on('olderChats',async()=>render((await api('dmInbox',{before:rows.at(-1).latest})).threads,true))
      }
    }
    render(data.threads)
    let checking=false, signature=JSON.stringify(data.threads)
    dmTimer=setInterval(async()=>{
      if(checking||!current()||document.hidden||$('modal').open||$('chatList').children.length>31)return
      try{
        checking=true
        const d=await api('dmInbox',{},true)
        if(!current() || $('chatList').children.length>31)return
        unreadIndicator(d.unread)
        const next=JSON.stringify(d.threads)
        if(signature!==next){
          signature=next
          render(d.threads)
        }
      }catch{}finally{checking=false}
    },15000)
    return
  }
  on('reportChat',()=>reportForm('Chat with @'+peer))
  on('dmProfile',()=>profile(peer))
  on('allChats',()=>messages())
  on('muteChat',async()=>{
    await api('dmBlock',{name:peer,off:!data.blocked})
    if(current())await messages(peer)
  })
  const box=$('conversation')
  const bubble=r=>'<div class="bubble '+(r.sender===user.who?'mine':'')+'">'+esc(r.body)+'<time>'+esc(new Date(r.sent).toLocaleString('en-GB',{dateStyle:'short',timeStyle:'short'}))+'</time></div>'
  function prepend(rows){
    const height=box.scrollHeight
    $('olderDM')?.remove()
    box.insertAdjacentHTML('afterbegin',(rows.length===50?btn('olderDM','Earlier messages','plain'):'')+rows.map(bubble).join(''))
    box.scrollTop+=box.scrollHeight-height
    on('olderDM',async()=>{
      const d=await api('dmThread',{name:peer,before:rows[0].id})
      if(current())prepend(d.rows)
    })
  }
  prepend(data.rows)
  box.scrollTop=box.scrollHeight
  let latest=data.rows.at(-1)?.id||0
  let checking=false, revision=0
  async function refresh(force=false){
    if(!current()||document.hidden||(!force && checking))return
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
    const bottom=box.scrollHeight-box.scrollTop-box.clientHeight<65
    if(rows.length){
      box.insertAdjacentHTML('beforeend',rows.map(bubble).join(''))
      latest=rows.at(-1).id
    }
    if(force||bottom)box.scrollTop=box.scrollHeight
  }
  if(!data.disabled){
    $('dmCompose').elements.body.onkeydown=e=>{
      if(e.key==='Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing){
        e.preventDefault()
        $('dmCompose').requestSubmit()
      }
    }
    let pending
    submit('dmCompose',async p=>{
      if(!pending||pending.body!==p.body) pending={body:p.body,nonce:crypto.randomUUID()}
      await api('dmSend',{name:peer,...pending})
      pending=null
      if(!current())return
      if($('dmCompose').elements.body.value===p.body)$('dmCompose').reset()
      await refresh(true)
    })
  }
  dmTimer=setInterval(()=>refresh().catch(()=>{}),7000)
}
