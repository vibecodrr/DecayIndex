const legalLinks='<div class="policyLinks" aria-label="Policies"><a href="/privacy" target="_blank" rel="noopener">Privacy</a><a href="/terms" target="_blank" rel="noopener">Terms & safety</a><a href="/cookies" target="_blank" rel="noopener">Cookies</a></div>'
function requestCard(t,admin=false){
  return '<article class="caseCard"><b>#'+t.id+' · '+esc(t.category)+'</b><p>'+date(t.created)+(admin?' · @'+esc(t.who):'')+'</p><p>'+esc(t.details)+'</p>'+
    (admin?btn('case'+t.id,'Review & respond'):t.resolved?'<b>Response</b><p>'+esc(t.answer)+'</p>':'Awaiting review')+'</article>'
}
async function supportCentre(){
  const current=pendingDialog()
  const d=await api('myRequests')
  if(!current())return
  popup('Privacy & safety',legalLinks+
    '<p>Contact the owner about account data, safety, illegal content, copyright or moderation. For immediate danger call 999 in the UK. Never upload illegal images.</p>'+
    btn('eraseRequest','Request account deletion','wide danger')+btn('newRequest','Report a problem or exercise a right')+
    btn('clearLocal','Clear local preferences & research')+
    '<p>Prefer email? <a href="mailto:support@decayindex.co.uk">support@decayindex.co.uk</a></p><h3>My requests</h3>'+
    (d.items.map(t=>requestCard(t)).join('')||'<p>No requests yet.</p>'))
  on('newRequest',()=>supportForm())
  on('eraseRequest',()=>supportForm('Erasure'))
  on('clearLocal',async()=>{
    if(!confirm('Clear saved research for this account and preferences on this site? Close any other research tabs first.'))return
    for(const key of ['decayindex-motion','di-performance','di-theme'])localStorage.removeItem(key)
    for(const key of ['providers-','sites-','seen-','candidate-','save-scan-'])sessionStorage.removeItem(key+user.who)
    sessionStorage.removeItem('mapSheet')
    const job=indexedDB.deleteDatabase('DecayIndexResearch-'+user.who)
    job.onblocked=()=>notify('Close the other research tabs to finish.')
    job.onerror=()=>notify('Unable to clear the saved scan.')
    job.onsuccess=()=>location.reload()
  })
}
function supportForm(type='Safety'){
  const erase=type==='Erasure'
  popup(erase?'Request deletion':'Contact the owner',form('supportForm',
    (erase?'<p>Ask the owner to erase your account and personal data. This sends a request for review. Your account stays active until action is taken. Include an optional contact address if you want a reply after closure.</p>'+
    field('confirm','Type your username without @',24):
    type==='Donation verification'?'<input type="hidden" name="category" value="Donation verification"><h3>Donator badge</h3><p>Send your Buy Me a Coffee receipt reference or crypto network and transaction ID, with the date and amount. A public transaction ID alone does not prove ownership. The owner may ask for additional proof. Never send recovery phrases, private keys or card details.</p>':
    '<label>Reason<select name="category">'+['Safety','Copyright','Appeal','Privacy complaint','Access','Correction','Objection'].map(k=>'<option>'+k+'</option>').join('')+'</select></label>')+
    '<label>Details'+(erase?' · optional':'')+'<textarea maxlength="1400" name="details" '+(erase?'':'required')+'></textarea></label>'+
    '<p>Only include what the owner needs. No passwords, keys or illegal media. For a report include the username, date and page link. Check My requests for a reply.</p>',
    erase?'Send deletion request':'Send request'))
  submit('supportForm',async p=>{
    const d=await api('supportRequest',{...p,category:erase?'Erasure':p.category})
    await supportCentre()
    notify('Request #'+d.id+' received')
  })
}
async function reportCentre(){
  const current=pendingDialog()
  const d=await api('myReports')
  if(!current())return
  popup('Reports',btn('newReport','New report','primary wide')+
    '<h3>My reports</h3>'+(d.items.map(t=>requestCard(t)).join('')||'<p>No reports yet.</p>'))
  on('newReport',()=>reportForm(''))
}
function reportForm(context){
  popup('New report',form('sendReport',
    (context?'<p>'+esc(context)+'</p>':'')+
    '<label>Category<select name="category"><option>Safety</option><option>Content</option><option>Bug</option><option>Copyright</option><option>Appeal</option></select></label>'+
    '<label>What happened?<textarea name="details" required maxlength="1200" placeholder="Include relevant usernames or links."></textarea></label>'+
    '<p>The owner and official DecayIndex admin can review your report. Never include passwords or recovery keys. For immediate danger call local emergency services.</p>','Submit report'))
  submit('sendReport',async p=>{
    if(!p.details.trim())throw Error('Describe what happened.')
    await api('supportRequest',{category:p.category,details:(context?context+' · ':'')+p.details.trim()})
    await reportCentre()
    notify('Report submitted')
  })
}
async function requestQueue(box,reports=false){
  const d=await api(reports?'reportQueue':'requestQueue')
  if(!box.isConnected)return
  box.innerHTML=(reports?'<p>Open reports · Safety first. Replies close the report and appear in My reports.</p>':'<p>Check email too. Acknowledge privacy complaints within 30 days and normally answer rights requests within one month. Responding closes a ticket and does not delete data. Keep a separate record of action taken.</p>')+
    (d.items.map(t=>requestCard(t,true)).join('')||blankState(reports?'flag':'invite',reports?'No open reports':'No open requests',reports?'New reports from members will appear here.':'New privacy and support requests will appear here.'))
  for(const t of d.items)on('case'+t.id,()=>{
    popup('Reply to @'+t.who,form('answerCase','<p>'+esc(t.category)+' · '+esc(t.details)+'</p>'+(t.category==='Donation verification'?'<label><input type="checkbox" name="grant" value="yes"> I verified this donation and the sender. Award the Donator badge.</label>':'')+'<label>Reply shown to the sender<textarea required maxlength="1400" name="answer"></textarea></label><p>Complete the requested action or explain the decision and how to challenge it before closing.</p>','Reply & close'))
    submit('answerCase',async p=>{
      await api('respondRequest',{id:t.id,answer:p.answer,awardDonator:p.grant==="yes"})
      $('modal').close()
      await admin(reports?'reports':'requests')
    })
  })
}

function ageQuestion(existing){
  $('auth').innerHTML='<small class="eyebrow">Adults only</small><h2>Are you 18 or over?</h2>'+
    '<p>DecayIndex is for adults. We don’t need your birth date or ID.</p>'+
    (existing?'<p>Read the <a href="/terms" target="_blank" rel="noopener">terms and safety rules</a> before continuing.</p>':'')+
    btn('adultYes',existing?'Yes, I’m 18+ and agree to the terms':'Yes, I’m 18 or over','primary wide')+
    btn('adultNo','No, I’m under 18','wide')+btn('ageExit','Return to sign in','plain wide')
  on('adultYes',async()=>{
    if(!existing)return auth('join','',true)
    await api('acceptTerms',{adult:true,terms:'uk1'})
    await start()
  })
  const leave=async()=>{
    if(existing){await api('logout');sessionStorage.clear()}
    location.replace(loginBase+'/login')
  }
  on('ageExit',leave)
  on('adultNo',async()=>{
    if(existing){await api('logout');sessionStorage.clear();user=null}
    $('auth').innerHTML='<h2>Adults only</h2><p>You must be at least 18 to use DecayIndex. To remove an existing account, email <a href="mailto:support@decayindex.co.uk">support@decayindex.co.uk</a>.</p>'
  })
}
