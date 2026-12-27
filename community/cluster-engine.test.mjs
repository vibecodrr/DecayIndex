// Synthetic catalogue, no network or production coordinates.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const code=readFileSync(new URL('public/cluster-engine.js',import.meta.url),'utf8')
function engine(fetch){
  const messages=[]
  const scope={self:{postMessage:data=>messages.push(data)},fetch,AbortSignal}
  runInNewContext(code,scope)
  return {group:scope.groupOverview,send:data=>scope.self.onmessage({data}),messages}
}
const params={
  width:512,height:512,scale:512,originX:0,originY:0,spacing:66,threshold:-1,
  chunks:[{north:30,south:-30,west:-180,east:180,start:0,length:4}],
  groups:['tower','chimney',null]
}
const points=new DataView(new ArrayBuffer(20))
for(const [i,x] of [0,1,2,65535].entries()){
  points.setUint16(i*5,32768,true)
  points.setUint16(i*5+2,x,true)
  points.setUint8(i*5+4,[0,1,2,0][i])
}
const bands=new DataView(Uint8Array.of(0,40,100,60).buffer)
const grid=new DataView(new ArrayBuffer(12))
grid.setInt32(0,-17950000,true)
grid.setInt32(4,10000,true)
grid.setUint32(8,125,true)

test('Climb filters keep documented heights and omit unknowns without counting hidden kinds',()=>{
  const {group}=engine()
  assert.equal(group(params,points,null,null).structures,3)
  assert.equal(group({...params,threshold:0},points,bands,null).count,2)
  assert.equal(group({...params,threshold:41},points,bands,null).count,1)
  assert.equal(group({...params,threshold:61},points,bands,null).count,0)
  assert.equal(group({...params,groups:[null,'chimney']},points,null,null).count,1)
})

test('Climb groups both sides of the date line and includes each electrical record once',()=>{
  const {group}=engine()
  const clipped={...params,width:60,height:80,originX:500,originY:216}
  const d=group(clipped,points,null,grid)
  assert.equal(d.structures,3)
  assert.equal(d.pylons,125)
  assert.equal(d.count,128)
  assert.equal(d.clusters.length,1)
  assert.equal(d.clusters[0].n,128)
  assert.ok(d.clusters[0].x>=12 && d.clusters[0].x<13)
  assert.equal(group({...clipped,originY:0},points,null,grid).count,0)
})

test('superseded requests cannot repaint, and the worker reuses a fetched overview',async()=>{
  let finish,n=0
  const pending=new Promise(resolve=>{finish=resolve})
  const {send,messages}=engine(async()=>{
    n++
    await pending
    return {ok:true,arrayBuffer:()=>points.buffer}
  })
  const first=send({...params,id:1,overview:'fixtures.bin'})
  const second=send({...params,id:2,overview:'fixtures.bin'})
  finish()
  await Promise.all([first,second])
  assert.equal(n,1)
  assert.equal(messages.length,1)
  assert.equal(messages[0].id,2)
  assert.equal(messages[0].count,3)
})

test('an unavailable electrical layer leaves the main overview usable and retries later',async()=>{
  let n=0
  const {send,messages}=engine(async path=>{
    if(path.startsWith('/grid/'))return {ok:++n>1,arrayBuffer:()=>grid.buffer}
    return {ok:true,arrayBuffer:()=>points.buffer}
  })
  await send({...params,id:1,grid:true,overview:'local.bin'})
  assert.equal(messages[0].gridFailed,true)
  assert.equal(messages[0].count,3)
  await send({...params,id:2,grid:true,overview:'local.bin'})
  assert.equal(messages[1].gridFailed,false)
  assert.equal(messages[1].count,128)
})
