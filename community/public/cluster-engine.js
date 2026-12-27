// The binary overview can contain millions of points. Keep projection and
// binning off the UI thread and only send visible touch targets to the map.
const binaries = new Map()
async function binary(path){
  if(!binaries.has(path)){
    const request=fetch(path,{signal:AbortSignal.timeout?.(22000)})
      .then(r=>{if(!r.ok)throw Error('Catalogue download failed');return r.arrayBuffer()})
      .then(buffer=>new DataView(buffer))
      .catch(error=>{binaries.delete(path);throw error})
    binaries.set(path,request)
  }
  return binaries.get(path)
}

function groupOverview(params,points,bands,pylons){
  const {width,height,originX,originY,scale,spacing,threshold,chunks,groups}=params
  const columns=Math.ceil(width/spacing)+1
  const cells=new Array(columns*(Math.ceil(height/spacing)+1))
  const rad=Math.PI/180,pixelsPerDegree=scale/360,centre=width/2
  let count=0
  const northY=originY, southY=originY+height
  const latAt=y=>Math.atan(Math.sinh(Math.PI*(1-2*y/scale)))/rad
  const north=latAt(northY),south=latAt(southY)
  function add(lat,lon,group,weight,pylon=false){
    if(lat<south||lat>north)return
    let x=(lon+180)*pixelsPerDegree-originX
    x+=Math.round((centre-x)/scale)*scale
    if(x<0||x>width)return
    const y=(.5-Math.asinh(Math.tan(lat*rad))/(2*Math.PI))*scale-originY
    if(y<0||y>height)return
    count+=weight
    const slot=Math.floor(y/spacing)*columns+Math.floor(x/spacing)
    const cell=cells[slot]
    if(!cell){
      cells[slot]={x,y,lat,lon,group,n:weight,record:pylon?{pylon:true}:null}
      return
    }
    cell.n+=weight
    cell.x+=(x-cell.x)*weight/cell.n
    cell.y+=(y-cell.y)*weight/cell.n
  }
  for(const c of chunks){
    const latStep=(c.north-c.south)/65535, lonStep=(c.east-c.west)/65535
    const stop=(c.start+c.length)*5
    for(let i=c.start*5;i<stop;i+=5){
      const group=groups[points.getUint8(i+4)]
      if(!group||bands&&bands.getUint8(i/5)<Math.max(1,threshold))continue
      const lat=c.south+points.getUint16(i,true)*latStep
      if(lat<south||lat>north)continue
      add(lat,c.west+points.getUint16(i+2,true)*lonStep,group,1)
    }
  }
  const structures=count
  if(pylons)for(let i=0;i<pylons.byteLength;i+=12){
    const lat=pylons.getInt32(i+4,true)/1e5
    if(lat>=south&&lat<=north)add(lat,pylons.getInt32(i,true)/1e5,'power',pylons.getUint32(i+8,true),true)
  }
  return {clusters:cells.filter(Boolean),count,structures,pylons:count-structures}
}

let latest=0
self.onmessage=async({data})=>{
  const {id,overview,bands,grid}=data
  latest=id
  try{
    const [points,heights,pylons]=await Promise.all([
      binary('/atlas/'+overview),
      bands?binary('/atlas/'+bands):null,
      grid?binary('/grid/overview141.bin').catch(()=>null):null,
    ])
    if(id!==latest)return
    const result=groupOverview(data,points,heights,pylons)
    self.postMessage({id,...result,gridFailed:grid&&!pylons})
  }catch{
    self.postMessage({id,failed:true})
  }
}
