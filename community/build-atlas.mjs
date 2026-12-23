// node community/build-atlas.mjs <directory of Overpass and Wikidata JSON exports>
// Derivative OpenStreetMap database © OSM contributors, ODbL 1.0. Wikidata CC0.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('./',import.meta.url))
const dir=join(root,'public','atlas')
fs.mkdirSync(dir,{recursive:true})
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'))
const uk=read(join(root,'uk-industrial.json'))
const kinds=[...uk.classes,'industrial_tower','grain_elevator','radio_tower','stack','tower_crane','gantry_crane','transmission_tower','tower_structure','antenna','meteorological_mast']
kinds.push('lighting_mast','guyed_mast','wind_turbine')
const rows=new Map(), dates={}, omitted=[]
function add(lat,lon,kind,id,height,title,extra){
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85.05113||Math.abs(lon)>180||!kinds.includes(kind))return
  const h=Number(height)
  rows.set(id,[Math.round(lat*1e5),Math.round(lon*1e5),kinds.indexOf(kind),id,
    h>0 && h<=650 ? Math.round(h) : 0, String(title||'').trim().slice(0,100),...(extra?[extra]:[])])
}
for(const [y,x,k,id,h,t] of uk.rows) add(y/1e5,x/1e5,uk.classes[k],(id<0?'w':'n')+Math.abs(id),h,t)
dates.UK=uk.date
const excluded=new Set()
for(const kind of kinds){
  const file=join(process.argv[2],'osm-'+kind+'.json')
  if(!fs.existsSync(file)){if(uk.classes.includes(kind))omitted.push(kind);continue}
  importOsm(file,kind,kind)
}
const regions=join(process.argv[2],'regions')
if(fs.existsSync(regions))for(const file of fs.readdirSync(regions).sort()){
  const kind=file.split('-').pop().replace(/\.json$/,'')
  if(kinds.includes(kind))importOsm(join(regions,file),kind,file.slice(0,-5))
}
function importOsm(file,kind,key){
  const d=read(file)
  const stamp=d.osm3s.timestamp_osm_base
  dates[key]=/^\d{4}-\d\d-\d\d/.test(stamp)?stamp.slice(0,10):'sequence '+stamp
  if(d.remark)omitted.push(key+' (partial)')
  for(const e of d.elements){
    const t=e.tags||{}, c=e.center||e, id=e.type[0]+e.id
    if(t.military||t.landuse==='military'||t.access==='customers'||t.abandoned==='yes'||t.location==='roof'||t.location==='rooftop'||t.demolished==='yes'||t.disused==='yes'||['private','no','military','restricted'].includes(t.access)){
      rows.delete(id)
      excluded.add(id)
      continue
    }
    if(excluded.has(id))continue
    const type=t['tower:type']
    const h=parseFloat(String(t.height).replace(',','.'))*(/ft|feet|'/i.test(t.height) ? .3048 : 1)
    let label=kind
    if(kind==='tower'||kind==='mast'){
      if(type==='lighting'){
        if(!(h>=25)){rows.delete(id);excluded.add(id);continue}
        label='lighting_mast'
      }else if(['siren','advertising','popinjay','lightning_protection'].includes(type)){
        rows.delete(id);excluded.add(id);continue
      }else if(type==='industrial')label='industrial_tower'
      else if(type==='meteorological'||type==='monitoring')label='meteorological_mast'
      else if(kind==='tower')label='communication_tower'
    }
    if(label==='mast'&&/guyed/.test(t['tower:construction']||t['mast:construction']||''))label='guyed_mast'
    add(c.lat,c.lon,label,id,h,t.name||t['name:en'],[t.material,t['crane:type']||type,t.start_date].map(v=>String(v||'').slice(0,48)).join('|').replace(/\|+$/,''))
  }
}
const telecom=join(process.argv[2],'gmw137','telecom.csv')
if(fs.existsSync(telecom)){
  const {createInterface}=await import('node:readline')
  for await(const line of createInterface({input:fs.createReadStream(telecom),crlfDelay:Infinity})){
    const [id,y,x,kind]=line.split(',')
    if(!rows.has(id)&&!excluded.has(id)&&/^[nwr]\d+$/.test(id))add(y/1e5,x/1e5,kind,id,0,'')
  }
}
// Generic map tags can describe elevation or a different unit.
const checks=join(process.argv[2],'uk-crosscheck.json')
const checked=fs.existsSync(checks)?read(checks):{}
for(const row of rows.values()){
  const h=checked[row[3]]
  if(!h||row[4]!==Math.round(h))row[4]=0
  else row[6]=(row[6]||'').split('|').slice(0,3).concat(['','','']).slice(0,3).join('|')+'|UK-AGL'
}
const nearby=new Set()
const cell=(a,b)=>Math.round(a*2000)+':'+Math.round(b*2000)
for(const [a,b] of rows.values()) nearby.add(cell(a/1e5,b/1e5))
// ANFR lists a support once per radio station. Keep a single physical support.
const supports=join(process.argv[2],'SUP_SUPPORT.txt')
if(fs.existsSync(supports)){
  const types={4:'water_tower',11:'mast',12:'mast',21:'communication_tower',22:'communication_tower',23:'communication_tower',24:'mast',25:'communication_tower',26:'communication_tower',31:'silo',33:'radio_tower',42:'mast'}
  const {createInterface}=await import('node:readline')
  for await(const line of createInterface({input:fs.createReadStream(supports),crlfDelay:Infinity})){
    const a=line.split(';'), kind=types[a[2]]
    if(!kind||!/^\d+$/.test(a[0])||a[6]!=='N'||!['E','W'].includes(a[10]))continue
    const coord=i=>+a[i]+a[i+1]/60+a[i+2]/3600
    const y=coord(3),x=coord(7)*(a[10]==='W'?-1:1),h=Number(a[11].replace(',','.'))
    if(!(y>=41&&y<=52&&x>=-6&&x<=10&&h>=10&&h<500))continue
    const key=cell(y,x)
    if(nearby.has(key)||rows.has('A'+a[0]))continue
    nearby.add(key)
    add(y,x,kind,'A'+a[0],h,'')
  }
  dates.ANFR='2026-11-30'
}
// Only normalized length measurements in metres, never raw P2048 quantities.
const metres=new Map()
for(const file of fs.readdirSync(process.argv[2]).filter(f=>/^metric-\d+\.json$/.test(f))){
  for(const v of read(join(process.argv[2],file))){
    const q=v.item.value.split('/').pop(), h=Number(v.height?.value)
    if(h>0 && h<=650){
      const prev=metres.get(q)
      metres.set(q,prev===undefined?h:prev===0||Math.abs(prev-h)>1?0:Math.min(h,prev))
    }
  }
}
function wiki(y,x,id,kind,h,title){
  if(nearby.has(cell(y,x)))return
  add(y,x,kind,id,metres.get(id)||0,title)
  nearby.add(cell(y,x))
}
for(const [y,x,t,k,id] of read(join(root,'structures.json')))wiki(y,x,id,/chimney/i.test(k)?'chimney':/crane/i.test(k)?'crane':'communication_tower',0,t)
for(const [id,kind] of Object.entries({11166728:'radio_tower',1536423:'crane',1056661:'stack',193886:'water_tower',1520009:'silo'})){
  const file=join(process.argv[2],'typed-'+id+'.json')
  if(!fs.existsSync(file))continue
  for(const v of read(file)){
    const [x,y]=v.loc.value.slice(6,-1).split(' ').map(Number)
    const name=v.name?.value
    const type=({Q193886:'cooling_tower',Q1520009:'grain_elevator',Q1536423:'tower_crane',Q475354:'gantry_crane',Q1772282:'tower'})[v.type.value.split('/').pop()] || kind
    wiki(y,x,v.item.value.split('/').pop(),type,v.height?.value,name)
  }
}
// Only include subclasses that describe physical structures, not stations or service areas.
const subclasses={Q136032232:'mast',Q107096063:'radio_tower',Q228065:'radio_tower',Q277990:'mast',
  Q804399:'radio_tower',Q27888184:'crane',Q3995481:'water_tower',Q970092:'crane',Q104522199:'crane'}
for(const name of ['radiotypes-11166728.json','other-types-1536423.json']){
  const file=join(process.argv[2],name)
  if(!fs.existsSync(file))continue
  for(const row of read(file)){
    const kind=subclasses[row.type.value.split('/').pop()]
    if(!kind)continue
    const [x,y]=row.loc.value.slice(6,-1).split(' ').map(Number)
    wiki(y,x,row.item.value.split('/').pop(),kind,row.height?.value,row.name?.value)
  }
}
// Join the public FCC construction register to nearby mapped towers, including
// adjacent grid cells. Keep FCC registration IDs, never registrant information.
const registrations=join(process.argv[2],'fcc-heights.json')
const fccGrid=new Map()
function registrationAt(y,x,h){
  const a=Math.round(y*1000),b=Math.round(x*1000)
  for(let i=a-1;i<=a+1;i++)for(let j=b-2;j<=b+2;j++){
    const items=fccGrid.get(i*1e6+j)
    if(items)for(const item of items){
      const m=111320*Math.hypot(y-item[0],(x-item[1])*Math.cos(y*Math.PI/180))
      if(m<=20||m<=85&&h&&Math.abs(h-item[3])<12)return item
    }
  }
}
if(fs.existsSync(registrations)){
  const fcc=read(registrations)
  dates.FCC=fcc.date
  const records=[]
  for(const item of fcc.rows.sort((a,b)=>b[3]-a[3])){
    const [y,x,id,h]=item
    if(registrationAt(y,x,h))continue
    const key=Math.round(y*1000)*1e6+Math.round(x*1000)
    if(!fccGrid.has(key))fccGrid.set(key,[])
    fccGrid.get(key).push(item)
    records.push(item)
  }
  for(const [y,x,k,id,h,title] of rows.values()){
    if(!/^(communication_tower|radio_tower|mast|guyed_mast|tower|antenna)$/.test(kinds[k]))continue
    const match=registrationAt(y/1e5,x/1e5,h)
    if(match){
      if(title&&!match[7])match[7]=title
      rows.delete(id)
    }
  }
  for(const [y,x,id,h,type,town,state,name] of records){
    const kind=type==='GTOWER'?'guyed_mast':type==='MAST'?'mast':'communication_tower'
    add(y,x,kind,'R'+id,h,name||[town,state].filter(Boolean).join(', '),'|'+type)
    nearby.add(cell(y,x))
  }
}
const faa=join(process.argv[2],'DOF.CSV')
if(fs.existsSync(faa)){
  const categories={STACK:'stack',TOWER:'tower_structure','T-L TWR':'transmission_tower',ANTENNA:'antenna',
    SILO:'silo',CRANE:'crane','COOL TWR':'cooling_tower','GRAIN ELEVATOR':'grain_elevator',MET:'meteorological_mast'}
  const {createInterface}=await import('node:readline')
  for await(const line of createInterface({input:fs.createReadStream(faa),crlfDelay:Infinity})){
    const a=line.split(',')
    if(a.length!==19||!Object.hasOwn(categories,a[9].trim())||a[17]==='D')continue
    if(a[9].trim()==='TOWER'&&registrationAt(+a[5],+a[6],Number(a[11])*.3048))continue
    const key=cell(+a[5],+a[6])
    if(nearby.has(key))continue
    nearby.add(key)
    add(+a[5],+a[6],categories[a[9].trim()],'F'+a[0],Number(a[11])*.3048,'',[a[4].trim(),a[3].trim(),a[2].trim(),+a[11]])
  }
}
// Supplement the named catalogue after matching official records. Do not
// infer height from the type, capacity or rotor dimensions.
const {createInterface:lines}=await import('node:readline')
for(const kind of kinds){
  const file=join(process.argv[2],'gmw137','osm-'+kind+'.tsv')
  if(!fs.existsSync(file))continue
  dates['supplement-'+kind]=fs.statSync(file).mtime.toISOString().slice(0,10)
  for await(const line of lines({input:fs.createReadStream(file),crlfDelay:Infinity})){
    const [type,key,y,x]=line.split('\t')
    if(!['node','way','relation'].includes(type)||!/^\d+$/.test(key)||!x||!y)continue
    const id=type[0]+key
    if(excluded.has(id)||rows.has(id)||nearby.has(cell(+y,+x)))continue
    add(+y,+x,kind,id,0,'')
    nearby.add(cell(+y,+x))
  }
}
const high=[],bands=Buffer.alloc(rows.size)
const chunks=[],points=Buffer.alloc(rows.size*5)
let offset=0
function write(data,ext){
  const file=createHash('sha256').update(data).digest('hex').slice(0,16)+ext
  fs.writeFileSync(join(dir,file),data)
  return file
}
function split(part){
  let south=90,west=180,north=-90,east=-180
  for(const [y,x] of part){
    south=Math.min(south,y/1e5);north=Math.max(north,y/1e5)
    west=Math.min(west,x/1e5);east=Math.max(east,x/1e5)
  }
  if(part.length>7000){
    const k=north-south>east-west?0:1
    part.sort((a,b)=>a[k]-b[k])
    const half=part.length>>1
    split(part.slice(0,half));split(part.slice(half))
    return
  }
  const file=write(JSON.stringify(part),'.json')
  chunks.push({south,west,north,east,file,start:offset,length:part.length})
  for(const row of part){
    const [y,x,k,,h]=row
    bands[offset]=Math.min(h,100)
    if(h>=100)high.push(row)
    points.writeUInt16LE(Math.round((y/1e5-south)/(north-south||1)*65535),offset*5)
    points.writeUInt16LE(Math.round((x/1e5-west)/(east-west||1)*65535),offset*5+2)
    points[offset*5+4]=k
    offset++
  }
}
split([...rows.values()])
const index={groundOnly:true,high:write(JSON.stringify(high),".json"),bands:write(bands,".bin"),kinds,dates,omitted,withHeight:[...rows.values()].filter(row=>row[4]>0).length,total:rows.size,chunks,overview:write(points,'.bin')}
fs.writeFileSync(join(dir,'index.json'),JSON.stringify(index))
console.log(rows.size,'records',chunks.length,'parts',dates,omitted)
