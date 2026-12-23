if(new URLSearchParams(location.search).get('standalone')==='1')
  document.querySelector('.return').href='/finder?standalone=1'
let memberId, providerKeys, configured
fetch(location.hostname==='app.decayindex.co.uk'?'https://decayindex.co.uk/api':'/api', {
    credentials:'include',
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ action: 'check' }),
})
  .then(async (r) => {
    if (!r.ok) return location.replace('/')
    memberId = (await r.json()).who
    providerKeys = JSON.parse(
      sessionStorage.getItem('providers-' + memberId) || '{}',
    )
    configured = Object.keys(providerKeys)
    const js = document.createElement('script')
    js.src = '/lab/app.js?v=world130'
    document.body.appendChild(js)
  })
  .catch(() => location.replace('/'))
