let challengeId, challengeScript
function removeChallenge() {
  if (challengeId != null) window.turnstile?.remove(challengeId)
  challengeId = undefined
}
function resetChallenge() {
  if (challengeId != null) window.turnstile?.reset(challengeId)
}
async function mountChallenge() {
  const target = $('challenge')
  const submitButton = $('access').querySelector('.primary')
  submitButton.disabled = true
  try {
    const {siteKey} = await api('signupConfig')
    if (!siteKey) throw Error()
    if (!challengeScript) challengeScript = new Promise((resolve,reject) => {
      const script = document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.onload = () => window.turnstile ? resolve() : reject(Error())
      script.onerror = () => { challengeScript = null; reject(Error()) }
      document.head.append(script)
    })
    await challengeScript
    if (!target.isConnected) return
    target.replaceChildren()
    challengeId = turnstile.render(target,{
      sitekey:siteKey, action:'signup', theme:'dark',
      size:target.clientWidth < 300 ? 'compact' : 'flexible',
      callback:()=>{submitButton.disabled=false},
      'expired-callback':()=>{submitButton.disabled=true;resetChallenge()},
      'error-callback':()=>{submitButton.disabled=true},
    })
  } catch {
    target.textContent = 'Security check unavailable. Allow Cloudflare and reload to try again.'
  }
}
const samples = [
  ['theme','tide','Tide'],['theme','ember','Ember'],['theme','aurora','Aurora'],
  ['font','mono','Terminal'],['font','editorial','Editorial'],['font','poster','Poster'],
  ['layout','center','Spotlight'],['layout','folio','Journal'],['layout','panorama','Panorama']
]
function previewControls(){
  const u=user.me
  const choices={}
  const render=()=>{
    const card=$('sampleProfile')
    card.className='profilePage '+Object.values(choices).map(x=>'look-'+x).join(' ')
    card.style.setProperty('--tint',u.accent)
    card.innerHTML='<div class="cover" '+(u.cover?'style="background-image:url(' + mediaBase + u.cover+')"':'')+'></div>'+
      '<div class="identity">'+avatar(u,68)+'</div><div class="bio"><h2>'+handleName(u)+'</h2>@'+esc(u.id)+
      badges(u)+'<p>'+esc(u.bio||'Your profile bio')+'</p></div>'
    for(const [kind,id] of samples) $('try-'+id).setAttribute('aria-pressed',choices[kind]===id)
  }
  for(const [kind,id] of samples) on('try-'+id,()=>{
    if(choices[kind]===id) delete choices[kind]
    else choices[kind]=id
    render()
  })
  render()
}
async function openWallet(tab='Earn') {
  const current=pendingDialog()
  const d=await api('wallet')
  if(!current()) return
  user.coins=d.coins
  titlebar()
  const tabs=['Earn','Affiliate','Preview','History']
  const nav='<div class="tabs walletTabs">'+tabs.map(t=>btn('tab'+t,t,t===tab?'active':'')).join('')+'</div>'
  let content=''
  if(tab==='Earn'){
    content='<section class="prize"><small>AVAILABLE BALANCE</small><strong>'+d.coins+' coins</strong>Earn only · Spending is paused</section>'+
      [['Daily visit','Once per UTC day',2],['Publish a public spot','Three distinct areas per UTC day',3],['Highly rated spot','Average 4+ from two or more other members. Once per spot, up to five per day.',5],['Affiliate signup','Share your code in Affiliate',10]].map(([title,note,n])=>
      '<div class="row card"><div><b>'+title+'</b><br><small>'+note+'</small></div><strong class="accent">+'+n+'</strong></div>').join('')
  } else if(tab==='Preview'){
    content='<div id="sampleProfile"></div><p>Shop preview only. Mix styles or tap again to remove. Nothing is saved.</p>'+
      ['theme','font','layout'].map(k=>'<small>'+k.toUpperCase()+'</small><div class="stock">'+samples.filter(([kind])=>kind===k).map(([,id,title])=>btn('try-'+id,title,'look-'+id)).join('')+'</div>').join('')
  } else if (tab==='Affiliate') {
    content='<section class="prize"><small>YOUR AFFILIATE CODE</small><strong>'+esc(user.who)+'</strong></section>' +
      '<p>Earn 10 coins when a new member joins with your code. No self-referrals. One reward per referring code per network every 24 hours.</p>' +
      btn('copyAffiliate','Copy code') + btn('copyAffiliateLink','Copy signup link','primary') +
      '<p>'+d.referrals+' rewarded referrals · '+(d.referrals*10)+' coins earned</p>'
  } else {
    content=d.history.map(x=>'<div class="row card"><span>'+esc(x.reason)+'<br><small>'+date(x.created)+'</small></span><b>'+(x.delta>0?'+':'')+x.delta+'</b></div>').join('') || '<p>Your recent coin activity will appear here.</p>'
  }
  popup('Wallet · '+d.coins+' coins',nav+content)
  for (const name of tabs) on('tab'+name,()=>openWallet(name))
  on('copyAffiliate',()=>copyText(user.who))
  on('copyAffiliateLink',()=>copyText(loginBase+'/login?ref='+encodeURIComponent(user.who)))
  if(tab==='Preview') previewControls()
  $('modal').scrollTop=0
}
async function securitySettings(){
  const current=pendingDialog()
  const d=await api('security')
  if(!current())return
  popup('Account security','<p>'+d.devices+' active sign-ins · '+(d.hasKey?'Recovery key active':'No recovery key')+'</p>'+
    '<p>Save a one-time key in a password manager. Use it under Forgot password to reset your account without support. Changing your password or generating another key invalidates it.</p>'+
    btn('makeKey',d.hasKey?'Replace recovery key':'Generate recovery key','primary wide')+
    btn('signOutOthers','Sign out other devices','wide'))
  for(const [id,action,title] of [['makeKey','backupKey','Generate a new key'],['signOutOthers','revokeOthers','Sign out other devices']]){
    on(id,()=>{
      popup(title,form('verifySecurity',field('password','Current password',128,'','password'),title))
      submit('verifySecurity',async p=>{
        const result=await api(action,{current:await proof(user.who,p.password)})
        if(!result.token) return securitySettings()
        popup('Save your recovery key','<p>Shown once for @'+esc(user.who)+'. Keep this private. Anyone with this key can change your password.</p><code style="display:block;overflow-wrap:anywhere;user-select:all">'+result.token+'</code>'+btn('copyKey','Copy key','primary'))
        on('copyKey',()=>copyText(result.token))
        $('modal').addEventListener('close',()=>{$('modal').replaceChildren()},{once:true})
      })
    })
  }
}
