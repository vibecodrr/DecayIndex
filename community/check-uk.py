"""Check existing UK map heights against NATS VFR obstacle Height AGL, never Elevation AMSL."""
import json, math, re, sys, zipfile
from pathlib import Path
import xlrd

def degrees(s):
    return (int(s[:-8])+int(s[-8:-6])/60+float(s[-6:-1])/3600)*(-1 if s[-1] in 'SW' else 1)

def load(path):
    with zipfile.ZipFile(path) as z:
        book=xlrd.open_workbook(file_contents=z.read(next(f for f in z.namelist() if f.endswith('.xls'))))
    sheet=book.sheet_by_name('All')
    assert sheet.cell_value(0,4)=='Height AGL'
    records=[]
    for i in range(1,sheet.nrows):
        _,kind,pos,_,h=sheet.row_values(i)[:5]
        if not kind.startswith(('RADIO/TV TOWER','MISCELLANEOUS TOWER')): continue
        if not re.fullmatch(r'\d+ FT',h): continue
        match=re.fullmatch(r'(\d{6}\.\d\d[N])\s+(\d{7}\.\d\d[WE])',pos)
        if match: records.append((*map(degrees,match.groups()),int(h.split()[0])*.3048))
    return records

root=Path(sys.argv[1])
ref=load(sys.argv[2])
ok={}
for kind in ['mast','tower']:
    for item in json.loads((root/'regions'/('euro-'+kind+'.json')).read_text(encoding='utf8'))['elements']:
        p=item.get('center',item)
        y,x=p['lat'],p['lon']
        if not (49<y<61 and -9<x<2): continue
        h=item['tags'].get('height','')
        if not re.fullmatch(r'\d+(?:\.\d+)?',h): continue
        if any(abs(float(h)-z)<=2 and math.hypot(y-a,(x-b)*math.cos(math.radians(y)))*111320<=45 for a,b,z in ref):
            ok[item['type'][0]+str(item['id'])]=float(h)
print(len(ref),len(ok),sum(h>=200 for h in ok.values()))
(root/'uk-crosscheck.json').write_text(json.dumps(ok))
