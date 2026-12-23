"""Extract only public structure fields from FCC ASR r_tower.zip, never registrant details."""
import json, sys, zipfile
from datetime import datetime
from pathlib import Path

archive=Path(sys.argv[1])
with zipfile.ZipFile(archive) as z:
    date=datetime.strptime(z.open('counts').readline().decode().strip().split(': ',1)[1].replace(' EST ',' ').replace(' EDT ',' '),'%a %b %d %H:%M:%S %Y').date().isoformat()
    coords={}
    def degrees(a,i):
        return (float(a[i])+float(a[i+1])/60+float(a[i+2])/3600)*(-1 if a[i+3] in ('W','S') else 1)
    for raw in z.open('CO.dat'):
        a=raw.decode('latin1').split('|')
        if len(a)>15 and all(a[6:9]+a[11:14]) and a[5]=='T' and a[9] in ('N','S') and a[14] in ('W','E'):
            coords[a[2]]=(degrees(a,6),degrees(a,11))
    rows=[]
    for raw in z.open('RA.dat'):
        a=raw.decode('latin1').split('|')
        if len(a)<34 or a[2] not in coords or a[8]!='C' or a[13] or not a[3].isdigit(): continue
        if a[32] not in ('GTOWER','LTOWER','MTOWER','MAST','TOWER'): continue
        h=float(a[30] or 0)
        if 100<=h<=650:
            rows.append([*coords[a[2]],a[3],h,a[32],a[24][:48],a[25][:3]])
    archive.with_name('fcc-heights.json').write_text(json.dumps(dict(date=date,rows=rows)))
    print(date,len(rows),sum(row[3]>=600 for row in rows))

