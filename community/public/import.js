// Parse exports locally. Ignore linked resources, non-point geometry and embedded media.
async function readKMZ(bytes) {
  const v = new DataView(bytes),
    u = (i) => v.getUint32(i, true),
    w = (i) => v.getUint16(i, true)
  const entries = []
  let i = bytes.byteLength - 22
  while (i >= 0 && i > bytes.byteLength - 65559 && u(i) !== 0x06054b50) i--
  if (i < 0 || u(i) !== 0x06054b50) throw Error('Invalid KMZ archive')
  const count = w(i + 10)
  i = u(i + 16)
  for (let n = 0; n < count; n++) {
    if (u(i) !== 0x02014b50) throw Error('Invalid KMZ directory')
    const name = new TextDecoder().decode(
      new Uint8Array(bytes, i + 46, w(i + 28)),
    )
    if (/\.kml$/i.test(name))
      entries.push({
        name,
        offset: u(i + 42),
        method: w(i + 10),
        size: u(i + 20),
        length: u(i + 24),
      })
    i += 46 + w(i + 28) + w(i + 30) + w(i + 32)
  }
  const entry = entries.find((x) => /^doc\.kml$/i.test(x.name)) || entries[0]
  if (!entry || entry.length > 16e6)
    throw Error('No usable KML document under 16 MB')
  const { offset: o, size, method } = entry
  const start = o + 30 + w(o + 26) + w(o + 28)
  const blob = new Blob([new Uint8Array(bytes, start, size)])
  if (method === 0 && size <= 16e6) return blob.text()
  if (method !== 8) throw Error('Unsupported KMZ compression. Export as KML.')
  const reader = blob
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader()
  const parts = []
  let length = 0
  while (true) {
    const next = await reader.read()
    if (next.done) break
    if ((length += next.value.length) > 16e6) {
      await reader.cancel()
      throw Error('Expanded KML exceeds 16 MB')
    }
    parts.push(next.value)
  }
  return new Blob(parts).text()
}
function readCSV(s) {
  const first = s.split(/\r?\n/)[0]
  const delimiter = first.includes('\t')
    ? '\t'
    : first.includes(';')
      ? ';'
      : ','
  const rows = []
  let line = [],
    cell = '',
    quoted = false
  for (let i = 0; i <= s.length; i++) {
    const c = s[i] ?? '\n'
    if (c === '"') {
      if (quoted && s[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && (c === delimiter || c === '\n')) {
      line.push(cell.trim())
      cell = ''
      if (c === '\n') {
        if (line.some(Boolean)) rows.push(line)
        line = []
      }
    } else if (c !== '\r') cell += c
  }
  const keys = (rows.shift() || []).map((k) =>
    k.toLowerCase().replace(/\W/g, ''),
  )
  return rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]])))
}
async function parseMarkers(file) {
  if (!file || file.size > 16e6)
    throw Error('Choose a marker export under 16 MB')
  const s = (
    /\.kmz$/i.test(file.name)
      ? await readKMZ(await file.arrayBuffer())
      : await file.text()
  ).trim()
  const points = []
  let skipped = 0
  function add(lat, lon, name, note, metadata={}) {
    if (
      lat == null ||
      lon == null ||
      !String(lat).trim() ||
      !String(lon).trim() ||
      !Number.isFinite(+lat) ||
      !Number.isFinite(+lon) ||
      Math.abs(+lat) > 90 ||
      Math.abs(+lon) > 180
    ) {
      skipped++
      return
    }
    points.push({
      lat: +(+lat).toFixed(6),
      lon: +(+lon).toFixed(6),
      ...(placeTypes.includes(metadata.placeType)?{placeType:metadata.placeType}:{}),
      ...(Number.isInteger(metadata.risk)&&metadata.risk>=0&&metadata.risk<=5?{risk:metadata.risk}:{}),
      title:
        String(name || 'Imported marker')
          .trim()
          .slice(0, 90) || 'Imported marker',
      note: String(note || '')
        .replace(/<[^>]*>/g, ' ')
        .trim()
        .slice(0, 1200),
    })
  }
  if (s.startsWith('<')) {
    if (/<!DOCTYPE|<!ENTITY/i.test(s))
      throw Error('Please export XML without external entities')
    const doc = new DOMParser().parseFromString(s, 'application/xml')
    if (doc.querySelector('parsererror')) throw Error('Invalid KML or GPX file')
    const nodes = (x, key) => Array.from(x.getElementsByTagNameNS('*', key))
    const text = (x, key) => nodes(x, key)[0]?.textContent?.trim()
    for (const p of nodes(doc, 'Placemark')) {
      const geo = nodes(p, 'Point')
      if (!geo.length) skipped++
      for (const g of geo) {
        const [lon, lat] = (text(g, 'coordinates') || '').split(',')
        add(lat, lon, text(p, 'name'), text(p, 'description'))
      }
    }
    for (const p of nodes(doc, 'wpt'))
      add(
        p.getAttribute('lat'),
        p.getAttribute('lon'),
        text(p, 'name'),
        text(p, 'desc') || text(p, 'cmt'),
      )
  } else if (s.startsWith('{') || s.startsWith('[')) {
    const obj = JSON.parse(s)
    for (const f of Array.isArray(obj) ? obj : obj.features || [obj]) {
      const p = f.properties || f
      if (f.geometry?.type && f.geometry.type !== 'Point') {
        skipped++
        continue
      }
      const [lon, lat] = f.geometry?.coordinates || [
        p.longitude ?? p.lon,
        p.latitude ?? p.lat,
      ]
      add(
        lat,
        lon,
        p.name || p.Name || p.title || p.Title || p.location?.name,
        p.description ||
          p.Description ||
          p.note ||
          p.address ||
          p.location?.address,
        p.decayIndex||{},
      )
    }
  } else {
    for (const r of readCSV(s)) {
      const match =
        (r.url || r.link || r.googlemapsurl || '').match(
          /(?:[?&](?:q|query)=)(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
        ) || (r.url || '').match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)
      add(
        r.latitude || r.lat || match?.[1],
        r.longitude || r.lon || r.lng || r.long || match?.[2],
        r.name || r.title || r.markername || r.label,
        r.description || r.notes || r.note || r.comment,
      )
    }
  }
  if (points.length > 5000)
    throw Error('Split this export into files of up to 5,000 markers.')
  const unique = [
    ...new Map(
      points.map((x) => [JSON.stringify([x.lat, x.lon, x.title]), x]),
    ).values(),
  ]
  return { points: unique, skipped: skipped + points.length - unique.length }
}
// Only a user gesture on an export button can launch the Android system picker.
// The activity reads small pieces from the active document through a one-use ID.
let activeBackup
function androidBackup(data,button){
  if(activeBackup)return notify('Finish saving the current backup first.')
  const id=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('')
  activeBackup={data,id,button,expiry:setTimeout(()=>window.diBackupResult(id,'expired'),300000)}
  button.disabled=true
  location.assign('decayindex://backup?id='+id)
}
window.diBackupChunk=(id,at)=>{
  if(!activeBackup || id!==activeBackup.id || !Number.isSafeInteger(at) || at<0 || at>activeBackup.data.length)return null
  const text=activeBackup.data
  let end=at+49152
  if(/[\ud800-\udbff]/.test(text.charAt(end-1)))end--
  return text.slice(at,end)
}
window.diBackupResult=(id,result)=>{
  if(activeBackup?.id!==id)return
  clearTimeout(activeBackup.expiry)
  activeBackup.button.disabled=false
  activeBackup=null
  if(result==='expired')notify('Save timed out. Try exporting again.')
}
window.addEventListener('pagehide',()=>{if(activeBackup)window.diBackupResult(activeBackup.id,'cancelled')})
// Only a map owner can back up a private map. Build the file in the browser.
// Photos, account identifiers, reactions and other members’ pins stay out.
function exportMap(m,spots){
  if(m.kind!=='private'||m.owner!==user.who)return
  if(androidBuild && androidBuild<10)return popup('Update the Android app',
    '<p>To save map files, install version 1.1 over your current app or open DecayIndex in your browser.</p>'+
    '<a class="primary download" href="https://decayindex.co.uk/android.apk" download>Download update</a>')
  const mine=spots.filter(s=>s.author===user.who)
  const chunkSize=1500
  const downloads=Array.from({length:Math.ceil(mine.length/chunkSize)},(_,i)=>mine.slice(i*chunkSize,(i+1)*chunkSize))
  popup('Export private pins','<p><b>'+esc(m.title)+'</b></p><p>Download '+mine.length+(mine.length===1?' pin':' pins')+
    ' as GeoJSON. Each file includes your pin names, exact coordinates, notes, place types and risk levels.</p>'+
    '<p>Only pins you created are included. Photos, comments and ratings stay on DecayIndex. Keep the files private.</p>'+
    downloads.map((_,i)=>btn('saveMapFile'+i,downloads.length>1?'Download part '+(i+1)+' of '+downloads.length:'Download GeoJSON','primary')).join(''))
  downloads.forEach((rows,i)=>on('saveMapFile'+i,e=>{
    const features=rows.map(s=>({
      type:'Feature',geometry:{type:'Point',coordinates:[s.lon,s.lat]},
      properties:{name:s.title,description:s.note||'',decayIndex:{placeType:s.placeType||'',risk:s.risk||0}}
    }))
    const data=JSON.stringify({type:'FeatureCollection',features})
    if(androidBuild>=10)return androidBackup(data,e.currentTarget)
    const file=new Blob([data],{type:'application/geo+json'})
    const url=URL.createObjectURL(file)
    const link=document.createElement('a')
    link.href=url
    link.download='DecayIndex-'+new Date().toISOString().slice(0,10)+(downloads.length>1?'-'+(i+1):'')+'.geojson'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(()=>URL.revokeObjectURL(url),60000)
  }))
}
async function importMap() {
  popup(
    'Import markers',
    '<p>Use a file from Google My Maps, Google Earth, Map Marker or DecayIndex. Photos and routes stay out.</p>'+
    '<label class="importFile">'+icon('upload')+'<span><b>Choose a marker file</b><small>KML, KMZ, GPX, GeoJSON or CSV · 16 MB</small></span>'+
    '<input id="exportFile" type="file" accept=".kml,.kmz,.gpx,.json,.geojson,.csv"></label><div id="preview" role="status"></div>',
  )
  const input = $('exportFile')
  input.onchange = async () => {
    const preview = $('preview'),
      file = input.files[0]
    if (!file) return
    input.disabled = true
    preview.textContent = 'Checking coordinates…'
    try {
      const {points, skipped:skip} = await parseMarkers(file)
      if (!points.length)
        throw Error(
          'No valid coordinates found. A Google list with place links alone needs an export containing coordinates.',
        )
      preview.innerHTML =
        '<b>' +
        points.length +
        (points.length === 1 ? ' marker · ' : ' markers · ') +
        skip +
        ' skipped</b><p>Preview only. No marker data has been uploaded.</p>' +
        points
          .slice(0, 3)
          .map(
            (x) =>
              '<div class="card">' +
              esc(x.title) +
              ' · ' +
              x.lat +
              ', ' +
              x.lon +
              '</div>',
          )
          .join('') +
        '<label>Destination</label><select id="dest"><option value="new">New private map</option>' +
        mapChoices('') +
        '</select>' +
        btn('commit', 'Import ' + points.length + ' markers', 'primary')
      on('commit', async () => {
        const button = $('commit')
        const destination=$('dest')
        let id = destination.value
        if(id==='public'&&points.length>5)return notify('Choose a private map or import up to 5 public spots at a time.')
        if (
          id !== 'new' &&
          user.maps.find((x) => x.id === id)?.kind !== 'private' &&
          !confirm(
            'Share these locations and notes with everyone who can view this map?',
          )
        )
          return
        button.disabled = true
        input.disabled = true
        $('dest').disabled = true
        let added = 0,processed=0
        try {
          if (id === 'new') {
            id = (
              await api('newMap', {
                title:
                  file.name
                    .replace(/\.[^.]+$/, '')
                    .trim()
                    .slice(0, 64) || 'Imported map',
                kind: 'private',
              })
            ).id
          }
          for (let i = 0; i < points.length; i += 40) {
            if(!button.isConnected||!$('modal').open)break
            button.textContent = 'Importing ' + i + ' / ' + points.length
            const r = await api('import', {
              map: id,
              points: points.slice(i, i + 40),
            })
            added += r.added
            processed+=Math.min(40,points.length-i)
          }
          if(!button.isConnected||!$('modal').open){
            notify('Import stopped · '+added+' added, '+(points.length-processed)+' remaining.')
            return
          }
          $('modal').close()
          await maps(id)
          notify(
            added + ' added · ' + (points.length - added) + ' already saved',
          )
        } catch (e) {
          if(!button.isConnected||!$('modal').open)return notify(added+' added. '+e.message)
          $('modal').close()
          await maps(id === 'new' ? active : id)
          notify(added + ' added. ' + e.message + ' Retry in the same map.')
        }
      })
    } catch (e) {
      preview.textContent = e.message
    } finally {
      input.disabled = false
    }
  }
}
