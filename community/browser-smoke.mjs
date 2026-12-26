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
  await page.goto('http://127.0.0.1:8768/login',{waitUntil:'domcontentloaded'})
  await page.fill('#username','DecayIndex')
  await page.fill('#password','local-test-owner-only')
  await page.click('#access .primary')
  await page.waitForSelector('#grip')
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
  assert.deepEqual(errors,[])
  console.log('Profile, menu, navigation, wallet, GPS and map search checks passed')
}finally{
  await browser.close()
}
