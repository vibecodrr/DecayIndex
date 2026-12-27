// Run after community/test.mjs against the same disposable local Worker.
// Requires playwright-core with its Chromium browser installed.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'

const browser=await chromium.launch()
try {
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  // A provider outage must leave the pins and recovery controls usable.
  // Keep tests independent of both live tile services.
  let outage=true
  const testTile=route=>outage?route.abort():route.fulfill({
    contentType:'image/svg+xml',
    body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect fill="#152426" width="256" height="256"/></svg>'
  })
  await page.route('https://server.arcgisonline.com/**',testTile)
  await page.route('https://tile.openstreetmap.org/**',testTile)
  await page.goto('http://127.0.0.1:8768/login',{waitUntil:'domcontentloaded'})
  await page.fill('#username','DecayIndex')
  await page.fill('#password','local-test-owner-only')
  await page.click('#access .primary')
  await page.waitForSelector('#grip')
  await page.waitForSelector('#basemap.road')
  await page.waitForSelector('#retryTiles')
  outage=false
  await page.click('#retryTiles')
  await page.waitForSelector('#map .leaflet-tile-loaded')
  await page.waitForSelector('#tileStatus',{state:'hidden'})
  await page.click('#basemap')
  await page.click('#view-air')
  await page.waitForSelector('#basemap:not(.road)')
  await page.waitForSelector('#map .leaflet-tile-loaded')
  await page.evaluate(()=>profile())
  await page.click('#subnav #activity')
  assert.equal(await page.textContent('#subnav .active'),'Posts')
  await page.click('#openMenu')
  await page.fill('#featureSearch','badges')
  await page.press('#featureSearch','Enter')
  await page.waitForSelector('#myBadges')

  // Hold the first response until the second navigation completes.
  async function overlap(action,first,second){
    const pattern='**/api'
    let release,started
    const held=new Promise(resolve=>{release=resolve})
    const ready=new Promise(resolve=>{started=resolve})
    let waiting=true
    const handler=async route=>{
      if(waiting&&route.request().postDataJSON().action===action){
        waiting=false
        started()
        await held
      }
      await route.continue()
    }
    await page.route(pattern,handler)
    const task=page.evaluate(first)
    try{
      await Promise.race([ready,task.then(()=>assert.fail('Missing '+action+' request'))])
      await page.evaluate(second)
    }finally{
      release()
      await task
      await page.unroute(pattern,handler)
    }
  }
  await overlap('profile',()=>profile(),()=>badgeGuide())
  assert.match(page.url(),/\/badges$/)
  await overlap('wallet',()=>openWallet(),()=>forum())
  assert.equal(await page.locator('#modal').isVisible(),false)
  await page.evaluate(()=>openWallet())
  await overlap('wallet',()=>openWallet('History'),()=>document.querySelector('#modal').close())
  assert.equal(await page.locator('#modal').isVisible(),false)

  await page.evaluate(()=>maps('public'))
  await page.evaluate(()=>document.getElementById('spotFilters').click())
  for(const key of ['risk0','risk4','nomine'])await page.check('#spotChoices input[value="'+key+'"]')
  const expected=await page.evaluate(async()=>(await api('map',{map:'public'})).spots
    .filter(x=>[0,4].includes(x.risk||0)&&x.author!==user.who).length)
  assert.equal(Number((await page.textContent('#applySpots')).split(' ')[1]),expected)
  await page.click('#applySpots')
  assert.equal(await page.locator('#pinList .item').count(),Math.min(40,expected))
  await page.evaluate(()=>document.getElementById('clearFilters').click())
  assert.equal(await page.locator('#activeFilters button').count(),0)
  await page.context().grantPermissions(['geolocation'])
  await page.context().setGeolocation({latitude:51,longitude:0,accuracy:5})
  await page.click('#locate')
  await page.waitForSelector('.locationDot')
  await page.fill('#search input','53, -2')
  await page.press('#search input','Enter')
  await page.waitForSelector('.searchDestination')
  await page.context().setGeolocation({latitude:51.001,longitude:0,accuracy:5})
  await page.waitForFunction(()=>{
    let moved=false
    map.eachLayer(layer=>{
      if(layer.options?.icon?.options.className==='locationDot'&&layer.getLatLng().lat===51.001)moved=true
    })
    return moved
  })
  await page.waitForTimeout(500)
  assert.ok(await page.evaluate(()=>map.distance(map.getCenter(),[53,-2])<5))
  await page.click('#locate')
  await page.fill('#search input','Test public spot')
  await page.click('#place0')
  await page.evaluate(()=>forum())
  assert.equal(await page.locator('.searchDestination').count(),0)
  assert.equal(await page.inputValue('#search input'),'')
  // My places, deep links, and the shared Back path used by the Android shell.
  await page.evaluate(()=>maps('public'))
  await page.press('body','Control+k')
  await page.fill('#featureSearch','bookmarks')
  await page.press('#featureSearch','Enter')
  await page.waitForSelector('#shelfSearch')
  assert.match(page.url(),/\/library\/saved$/)
  await page.click('#libraryMap')
  await page.waitForSelector('#grip')
  await page.press('#grip','End')
  await page.waitForSelector('#panel.expanded')
  const mark='#pinList .spotCard:first-child .bookmark'
  await page.waitForSelector(mark)
  if(await page.getAttribute(mark,'aria-pressed')==='true'){
    await page.click(mark)
    await page.waitForSelector(mark+'[aria-pressed="false"]')
  }
  await page.click(mark)
  await page.waitForSelector(mark+'[aria-pressed="true"]')
  await page.click('#library')
  await page.click('#shelfSpot1')
  await page.waitForSelector('.placeActions .bookmark[aria-pressed="true"]')
  await page.click('.placeActions .bookmark')
  await page.waitForSelector('.placeActions .bookmark[aria-pressed="false"]')
  await page.goBack()
  await page.waitForSelector('#shelfSearch')
  await page.click('#updates')
  await page.waitForSelector('#updateList')
  await page.click('#maps')
  await page.waitForSelector('#add')
  await page.evaluate(()=>editSpot({lat:51,lon:-1}))
  await page.fill('#save input[name=title]','Sample')
  await page.selectOption('#placeType','Industrial')
  await page.click('#save .primary')
  await page.waitForSelector('#reviewPin')
  await page.click('#revisePin')
  assert.equal(await page.inputValue('#placeType'),'Industrial')
  assert.equal(await page.evaluate(()=>window.diBack()),true)
  assert.equal(await page.locator('dialog[open]').count(),0)

  // Text drafts survive a closed dialog. No test post or photo is published.
  await page.evaluate(()=>forum())
  await page.click('#newPost')
  await page.fill('#compose textarea','Temporary draft')
  await page.press('#compose textarea','Escape')
  await page.click('#newPost')
  assert.equal(await page.inputValue('#compose textarea'),'Temporary draft')
  await page.click('#discard')
  assert.equal(await page.inputValue('#compose textarea'),'')
  await page.evaluate(()=>window.diBack())
  await page.click('#boardKit')
  await page.click('#newKit')
  assert.equal(await page.inputValue('#compose textarea'),'')
  assert.ok(await page.evaluate(()=>document.querySelector('#compose').scrollWidth<=innerWidth))
  await page.evaluate(()=>window.diBack())

  // The bridge only reads the active export, in bounded pieces that preserve
  // UTF-16 pairs. This simulates calls made by the signed Android activity.
  const result=await page.evaluate(async()=>{
    await loadFeature('import')
    const text='x'.repeat(49151)+'📷'+ 'y'.repeat(64000)
    activeBackup={id:'synthetic',data:text,button:document.createElement('button')}
    const wrong=diBackupChunk('different',0)
    const a=diBackupChunk('synthetic',0)
    const b=diBackupChunk('synthetic',a.length)
    const c=diBackupChunk('synthetic',a.length+b.length)
    diBackupResult('synthetic','saved')
    return [wrong,a.length,text===a+b+c,diBackupChunk('synthetic',0)]
  })
  assert.deepEqual(result,[null,49151,true,null])
  for(const version of [8,9,10]){
    const response=await page.request.get('http://127.0.0.1:8768/login',{headers:{'User-Agent':'DecayIndexApp/'+version}})
    assert.equal((await response.text()).includes('Update required'),version<9)
  }
  assert.deepEqual(errors,[])
  console.log('Profile, menu, navigation, wallet, tile recovery, GPS, library, editor, drafts and Android handoff checks passed')
}finally{
  await browser.close()
}
