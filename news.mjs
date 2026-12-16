const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(
      /&(amp|quot|apos|lt|gt|#39);/g,
      (_, k) =>
        ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', '#39': "'" })[k],
    )
    .trim()
export function headlines(xml) {
  if (!xml.includes('<rss')) throw Error('News unavailable')
  const seen = new Set(),
    rows = []
  for (const block of xml.split('<item>').slice(1)) {
    const title = decode(block.split('<title>')[1]?.split('</title>')[0] || '')
    const url = decode(block.split('<link>')[1]?.split('</link>')[0] || '')
    const time = Date.parse(block.split('<pubDate>')[1]?.split('</pubDate>')[0])
    const key = title.split(' - ')[0].toLowerCase()
    if (
      !key ||
      seen.has(key) ||
      !url.startsWith('https://news.google.com/rss/articles/') ||
      !Number.isFinite(time)
    )
      continue
    seen.add(key)
    const date = new Date(time).toISOString().slice(0, 10)
    rows.push({
      title: date + ' · ' + title,
      url,
      content: 'Headline only. Published ' + date,
      date,
    })
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date))
}
export async function news(request, query) {
  const url =
    'https://news.google.com/rss/search?' +
    new URLSearchParams({ q: query, hl: 'en-GB', gl: 'GB', ceid: 'GB:en' })
  return headlines(await (await request(url, {}, 6000)).text())
}

export function searchName(caption) {
  const first = caption
    .split(/[,·(]/)[0]
    .replace(
      /^(?:(?:a|an|the|former|abandoned|closed|empty|derelict|disused|boarded[- ]up)\s+)+/i,
      '',
    )
    .replace(
      /^(?:building|pub|factory|shop|mill|house|warehouse|hotel)\s+(?=[A-Z])/,
      '',
    )
    .replace(/^.*?\s(?:near|at|on|by|opposite)\s+(?:the junction of )?/i, '')
    .replace(/\s+\d{2}$/, '')
    .trim()
  return first.length >= 5 &&
    first.split(' ').length >= 2 &&
    /[A-Z]/.test(first)
    ? first.slice(0, 90)
    : ''
}
