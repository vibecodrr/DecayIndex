"""Build a separate opt-in OSM transmission-tower layer from GMWID using DuckDB and NumPy."""
import sys, json, hashlib
from pathlib import Path
import numpy as np
import duckdb
base=Path(__file__).parent/'public'/'grid'
base.mkdir(exist_ok=True)
db=duckdb.connect()
db.execute("set threads=2")
db.execute("set memory_limit='780MB'")
db.read_parquet(sys.argv[1]).create_view('pylons')
# Each tile stores two 24-bit offsets (1e-5 degrees) and a 40-bit OSM node ID.
def store(data,ext):
    name=hashlib.sha256(data).hexdigest()[:16]+ext
    if not (base/name).exists(): (base/name).write_bytes(data)
    return name
tiles=[]
total=0
quality=[]
def flush():
    if not quality:return
    name=store(b''.join(quality),'.bin')
    pos=0
    for tile,blob in zip(tiles[-len(quality):],quality):
        tile.extend([name,pos])
        pos+=len(blob)
    quality.clear()
# Keep memory bounded. OSM nodes are unique in this source.
for west in range(-180,180,60):
    r=db.sql(f"""select osm_id::ubigint as id, floor(bbox.xmin*100000)::int as x, floor(bbox.ymin*100000)::int as y,
        ((nullif(design,'') is not null)::int+2*(nullif(material,'') is not null)::int+
        4*(nullif(name,'') is not null or nullif(ref,'') is not null)::int)::utinyint as flags
    from pylons where type='tower' and lifecycle='active' and origin='osm' and osm_type='node'
    and bbox.xmin>={west} and bbox.xmin<{west+60} and abs(bbox.ymin)<85
    and coalesce(tags['access'],'yes') in ('yes','public','permissive') and tags['military'] is null
    and coalesce(tags['location'],'') not in ('underground','indoor')""").fetchnumpy()
    x,y,ids=r['x'],r['y'],r['id']
    assert ids.max()<2**40
    k=(x//400000)*100+y//400000+30
    ix=np.argsort(k,kind='stable')
    keys,start=np.unique(k[ix],return_index=True)
    for key,lo,hi in zip(keys,start,list(start[1:])+[len(ix)]):
        idx=ix[lo:hi]
        a,b=int(key//100)*4,int(key%100-30)*4
        p=np.empty((len(idx),11),dtype=np.uint8)
        for offset,n,v in [(0,3,x[idx]-a*100000),(3,3,y[idx]-b*100000),(6,5,ids[idx])]:
            assert v.min()>=0 and v.max()<2**(8*n)
            for j in range(n): p[:,offset+j]=(v>>(8*j))&255
        blob=p.tobytes()
        assert len(blob)<24000000
        tiles.append([a,b,len(idx),store(blob,'.bin')])
        total+=len(idx)
        quality.append(r['flags'][idx].tobytes())
        if sum(map(len,quality))>=320000:flush()
    print(west,total,flush=True)
flush()
assert len(set((a,b) for a,b,*_ in tiles))==len(tiles)
(base/'index.json').write_text(json.dumps(dict(total=total,tiles=tiles),separators=(',',':')))
