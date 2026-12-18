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
function cosmeticClasses(u) {
  return Object.values(JSON.parse(u.cosmetics || '{}')).map(id=>'look-'+esc(id)).join(' ')
}
function prizePanel(d) {
  return '<section class="prize"><small>NEXT PRIZE POOL</small><strong>' + d.pool +
    ' coins</strong></section>' + (d.draw ?
    '<h3>Live giveaway · ' + d.draw.prize + ' coins</h3><p>' + d.draw.total +
    ' entered · One free entry per account. The owner draws one random winner.</p>' :
    '<p>The owner starts a giveaway from the pool. Entry is free. Donations never improve your odds.</p>') +
    (d.previous ? '<p>Last winner · @' + esc(d.previous.winner) + ' won ' + d.previous.prize + ' coins</p>' : '')
}
async function drawControls(box) {
  const d = await api('wallet')
  if (!box.isConnected) return
  box.innerHTML = prizePanel(d) + (d.draw ?
    btn('endDraw','Draw winner and award coins','primary') :
    btn('startDraw','Start giveaway · '+d.pool+' coins','primary')) +
    '<p>Starting locks in the prize. Further donations go to the next pool. Suspended accounts cannot win.</p>'
  const button = $(d.draw ? 'endDraw' : 'startDraw')
  button.disabled = d.draw ? !d.draw.total : !d.pool
  button.onclick = async () => {
    if (!confirm(button.textContent+'?')) return
    button.disabled = true
    try {
      await api(d.draw?'endDraw':'startDraw',{draw:d.draw?.id,prize:d.pool})
    } finally { await drawControls(box) }
  }
}
function adjustCoins(u) {
  const key = crypto.randomUUID()
  popup('Adjust @'+u.id, '<p>Current balance · '+u.coins+' coins. Enter a positive amount to add or a negative amount to subtract.</p>' +
    form('adjustForm','<label>Coin change<input type="number" required name="amount" min="-1000000" max="1000000" step="1"></label>','Apply change'))
  submit('adjustForm',async p=>{
    await api('adjustCoins',{name:u.id,expected:u.coins,amount:Number(p.amount),key})
    $('modal').close()
    if (u.id === user.who) {user.coins+=Number(p.amount);titlebar()}
    await admin('members')
  })
}
let walletVersion=0
async function openWallet(tab='Shop') {
  const version=++walletVersion
  const d=await api('wallet')
  if (version!==walletVersion) return
  user.coins=d.coins
  titlebar()
  const equipped=JSON.parse(d.cosmetics)
  const tabs=['Shop','Affiliate','Giveaway','History']
  const nav='<div class="tabs walletTabs">'+tabs.map(t=>btn('tab'+t,t,t===tab?'active':'')).join('')+'</div>'
  let content=''
  if (tab==='Shop') {
    content = '<p>Buy once and equip instantly. Coins are virtual and have no cash value.</p>' +
      ['theme','font','layout'].map(kind=>'<h3>Profile '+kind+'s</h3><div class="stock">'+
        d.catalogue.filter(item=>item.kind===kind).map(item=>{
          const label=equipped[kind]===item.id?'Remove':d.owned.includes(item.id)?'Equip':item.price+' coins'
          return '<button type="button" id="shop-'+item.id+'" class="product look-'+item.id+'">'+
            '<small>'+item.rarity+'</small><b>'+item.name+'</b><span>'+label+'</span></button>'
        }).join('')+'</div>').join('')
  } else if (tab==='Affiliate') {
    content='<section class="prize"><small>YOUR AFFILIATE CODE</small><strong>'+esc(user.who)+'</strong></section>' +
      '<p>Earn 10 coins when a new member joins with your code. No self-referrals. One reward per referring code per network every 24 hours.</p>' +
      btn('copyAffiliate','Copy code') + btn('copyAffiliateLink','Copy signup link','primary') +
      '<p>'+d.referrals+' rewarded referrals · '+(d.referrals*10)+' coins earned</p>'
  } else if (tab==='Giveaway') {
    content=prizePanel(d)+(d.draw ? d.draw.joined ? '<b class="accent">You’re entered</b>' : btn('enter','Enter free','primary') : '') +
      '<p>Donate to the next pool. Donations are final and never affect your odds.</p>' +
      (d.coins ? form('donate','<label>Coins<input name="amount" type="number" min="1" max="'+Math.min(1000000,d.coins)+'" step="1" required></label>','Donate coins') : '<p>Earn coins by sharing your affiliate code.</p>')
  } else {
    content=d.history.map(x=>'<div class="row card"><span>'+esc(x.reason)+'<br><small>'+date(x.created)+'</small></span><b>'+(x.delta>0?'+':'')+x.delta+'</b></div>').join('') || '<p>Your recent coin activity will appear here.</p>'
  }
  popup('Wallet · '+d.coins+' coins',nav+content)
  for (const name of tabs) on('tab'+name,()=>openWallet(name))
  on('copyAffiliate',()=>copyText(user.who))
  on('copyAffiliateLink',()=>copyText(location.origin+'/login?ref='+encodeURIComponent(user.who)))
  const act=async(action,props)=>{
    await api(action,props)
    if (page==='profile' && ['buy','equip'].includes(action)) await profile()
    await openWallet(tab)
  }
  for(const item of d.catalogue) on('shop-'+item.id,async e=>{
    const owned=d.owned.includes(item.id)
    if(!owned && d.coins<item.price) return notify('You need '+(item.price-d.coins)+' more coins')
    if(!owned && !confirm('Spend '+item.price+' coins on '+item.name+'?')) return
    const button=e.currentTarget
    button.disabled=true
    try { await act(owned?'equip':'buy',{item:item.id,remove:equipped[item.kind]===item.id}) }
    finally { button.disabled=false }
  })
  on('enter',()=>act('enterDraw',{draw:d.draw.id}))
  if ($('donate')) {
    const key=crypto.randomUUID()
    submit('donate',p=>{
      if(confirm('Donate '+p.amount+' coins to the next pool?')) return act('donate',{amount:Number(p.amount),key})
    })
  }
}
