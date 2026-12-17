// One season only. UK midnight on New Year's Day.
(() => {
  const end = Date.parse('2027-01-01T00:00:00Z')
  if (Date.now() >= end) return

  const theme = document.createElement('link')
  theme.rel = 'stylesheet'
  theme.href = '/christmas.css'
  document.head.append(theme)

  function checkSeason() {
    const remaining = end - Date.now()
    if (remaining > 0) setTimeout(checkSeason, Math.min(remaining, 86400000))
    else theme.remove()
  }
  checkSeason()
})()
