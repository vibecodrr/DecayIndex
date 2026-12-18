// Network only. Never persist account pages, map data, media or API responses.
self.addEventListener('fetch', event => {
  const request=event.request
  if(request.mode!=='navigate'||request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return
  event.respondWith(fetch(request).catch(()=>new Response(
    '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<title>DecayIndex · Offline</title><body style="background:#101311;color:#eff8ec;font:16px system-ui;padding:10vh 7vw">'+
    '<h1>DecayIndex</h1><p>You’re offline. Reconnect to open your maps.</p>'+
    '<a href="" style="color:#cdfb80">Try again</a></body></html>',
    {headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store',"Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"}}
  )))
})
