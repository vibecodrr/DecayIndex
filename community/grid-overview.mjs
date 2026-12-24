import fs from 'node:fs'
const root=new URL('./public/grid/',import.meta.url)
const {tiles}=JSON.parse(fs.readFileSync(new URL('index.json',root)))
const samples=[]
for(const [w,s,n,file] of tiles){
  const data=fs.readFileSync(new URL(file,root))
  const seen=new Map()
  for(let i=0;i<n*11;i+=11){
    const x=data.readUIntLE(i,3),y=data.readUIntLE(i+3,3)
    const key=Math.floor(x/12500)*32+Math.floor(y/12500)
    if(seen.has(key)){samples[seen.get(key)]++;continue}
    seen.set(key,samples.length+2)
    samples.push(w*100000+x,s*100000+y,1)
  }
}
const output=Buffer.alloc(samples.length*4)
samples.forEach((v,i)=>output.writeInt32LE(v,i*4))
fs.writeFileSync(new URL('overview141.bin',root),output)
console.log(samples.length/3)
