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
  function add(lat, lon, name, note) {
    if (
      lat == null ||
      lon == null ||
      !String(lat).trim() ||
      !String(lon).trim() ||
      !Number.isFinite(+lat) ||
      !Number.isFinite(+lon) ||
      +lat < 49.8 ||
      +lat > 61 ||
      +lon < -8.8 ||
      +lon > 2
    ) {
      skipped++
      return
    }
    points.push({
      lat: +(+lat).toFixed(6),
      lon: +(+lon).toFixed(6),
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
async function importMap() {
  popup(
    'Import markers',
    '<p>Choose a Google My Maps, Google Earth, Map Marker or other export. Supports KML, KMZ, GPX waypoints, GeoJSON and CSV with coordinates. Photos and routes stay out.</p><input id="exportFile" type="file" accept=".kml,.kmz,.gpx,.json,.geojson,.csv"><div id="preview"></div>',
  )
  const input = $('exportFile')
  input.onchange = async () => {
    const preview = $('preview'),
      file = input.files[0]
    if (!file) return
    input.disabled = true
    preview.textContent = 'Checking coordinates…'
    try {
      const result = await parseMarkers(file)
      const rings = await api('outline')
      const polygons = rings.map(([ring]) => {
        const xs = ring.map((p) => p[0]),
          ys = ring.map((p) => p[1])
        return {
          ring,
          w: Math.min(...xs),
          e: Math.max(...xs),
          s: Math.min(...ys),
          n: Math.max(...ys),
        }
      })
      const points = result.points.filter(({ lat: y, lon: x }) =>
        polygons.some(({ ring, w, e, s, n }) => {
          if (x < w || x > e || y < s || y > n) return false
          let inside = false
          for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const [a, b] = ring[i],
              [c, d] = ring[j]
            if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a)
              inside = !inside
          }
          return inside
        }),
      )
      const skip = result.skipped + result.points.length - points.length
      if (!points.length)
        throw Error(
          'No UK points found. A Google list with place links alone needs an export containing coordinates.',
        )
      preview.innerHTML =
        '<b>' +
        points.length +
        (points.length === 1 ? ' UK marker · ' : ' UK markers · ') +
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
        let id = $('dest').value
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
        let added = 0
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
            button.textContent = 'Importing ' + i + ' / ' + points.length
            const r = await api('import', {
              map: id,
              points: points.slice(i, i + 40),
            })
            added += r.added
          }
          $('modal').close()
          await maps(id)
          notify(
            added + ' added · ' + (points.length - added) + ' already saved',
          )
        } catch (e) {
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
