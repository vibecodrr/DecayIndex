import { server } from './server.mjs'
server.listen(0, '127.0.0.1', async () => {
  const origin = 'http://127.0.0.1:' + server.address().port
  async function api(path, body) {
    return (
      await fetch(origin + '/' + path, {
        method: 'POST',
        headers: { origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...body,
          access: process.env.DECAYINDEX_ACCESS,
        }),
      })
    ).json()
  }
  try {
    for (const k of ['GEMINI_KEY', 'TAVILY_KEY', 'MAPILLARY_KEY'])
      delete process.env[k]
    const data = await api('scan', { bounds: [51.506, -0.101, 51.509, -0.097] })
    if (data.error || !data.count) throw Error(data.error || 'No results')
    console.log(
      data.error,
      data.count,
      data.rows?.slice(0, 3).map((x) => x.name),
    )
    const x =
      data.rows?.find((x) => x.name.includes('Tate Modern')) || data.rows[0]
    const r = await api('research', { x })
    console.log(
      x.name,
      r.error,
      r.photos?.map((p) => p.label),
      r.edits?.length,
      r.notes,
    )
  } finally {
    server.close()
  }
})
