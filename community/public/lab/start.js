let memberId, providerKeys, configured
fetch('/api', {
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
    js.src = '/lab/app.js'
    document.body.appendChild(js)
  })
  .catch(() => location.replace('/'))
