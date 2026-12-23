import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'

const base=new URL('./public/atlas/',import.meta.url)
const index=JSON.parse(fs.readFileSync(new URL('index.json',base)))
function bytes(name){
  const data=fs.readFileSync(new URL(name,base))
  assert.equal(createHash('sha256').update(data).digest('hex').slice(0,16),name.split('.')[0])
  return data
}
test('regional records and world overview represent the same structures',()=>{
  const world=bytes(index.overview)
  assert.equal(world.length,index.total*5)
  const bands=bytes(index.bands), high=JSON.parse(bytes(index.high))
  let tall=0
  let reported=0
  const ids=new Set()
  const quadrants=new Set()
  for(const c of index.chunks){
    assert.equal(c.start,ids.size)
    const rows=JSON.parse(bytes(c.file))
    assert.equal(rows.length,c.length)
    for(const [y,x,k,id,h,title] of rows){
      const pos=ids.size*5
      assert.ok(index.kinds[k] && world[pos+4]===k)
      assert.ok(Math.abs(y/1e5-c.south-world.readUInt16LE(pos)*(c.north-c.south)/65535)<.003)
      assert.ok(Math.abs(x/1e5-c.west-world.readUInt16LE(pos+2)*(c.east-c.west)/65535)<.003)
      assert.ok(Math.abs(y)<=8505113 && Math.abs(x)<=18000000)
      assert.ok(Number.isFinite(h)&&h>=0&&typeof title==='string')
      if(/^[nwr]/.test(id)&&h)assert.match(rows[ids.size-c.start][6],/\|UK-AGL$/)
      if(id.startsWith('F')&&h)assert.equal(h,Math.round(rows[ids.size-c.start][6][3]*.3048))
      if(h>0)reported++
      assert.equal(bands[ids.size],Math.min(h,100))
      if(h>=100)assert.equal(high[tall++][3],id)
      if(id==='Q650097')assert.equal(h,298)
      if(id==='Q57965')assert.equal(h,634)
      assert.match(id,/^(?:[nwrQAR]\d+|F[\w-]+)$/)
      assert.ok(!ids.has(id))
      ids.add(id)
      quadrants.add(Math.sign(y)+':'+Math.sign(x))
    }
  }
  assert.equal(tall,high.length)
  assert.equal(reported,index.withHeight)
  assert.equal(ids.size,index.total)
  for(const q of ['1:1','1:-1','-1:1','-1:-1'])assert.ok(quadrants.has(q))
})

test('electrical reference tiles are complete, bounded and separate from height rankings',()=>{
  const path=new URL('./public/grid/',import.meta.url)
  const {tiles,total}=JSON.parse(fs.readFileSync(new URL('index.json',path)))
  const keys=new Set()
  let count=0
  for(const [x,y,n,file,quality,offset] of tiles){
    const flags=fs.readFileSync(new URL(quality,path))
    assert.equal(createHash('sha256').update(flags).digest('hex').slice(0,16)+'.bin',quality)
    assert.ok(offset>=0&&offset+n<=flags.length)
    assert.ok(flags.subarray(offset,offset+n).every(v=>v<=7))
    const data=fs.readFileSync(new URL(file,path))
    assert.equal(createHash('sha256').update(data).digest('hex').slice(0,16)+'.bin',file)
    assert.equal(data.length,n*11)
    keys.add(x+','+y)
    for(let i=0;i<data.length;i+=11){
      if(data.readUIntLE(i,3)>=400000||data.readUIntLE(i+3,3)>=400000||!data.readUIntLE(i+6,5))assert.fail(file)
    }
    count+=n
  }
  assert.equal(tiles.length,keys.size)
  assert.equal(total,count)
})
