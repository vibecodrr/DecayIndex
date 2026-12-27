// These preferences belong to this browser, including the signed-out screen.
const palettes = {
  'Radioactive Green': '#ccfc84', 'Solar Yellow': '#ffdf67',
  'Signal Red': '#ff827c', 'Glacier Blue': '#83c6ff',
  'Ultraviolet': '#c3a2ff', 'Tangerine': '#ffad6e',
}
function liteMode() {
  return localStorage.getItem('di-performance') === 'lite' ||
    (!localStorage.getItem('di-performance') && (navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4))
}
function applyPreferences() {
  const root = document.documentElement
  const theme = palettes[localStorage.getItem('di-theme')] || palettes['Radioactive Green']
  root.style.setProperty('--lime', theme)
  root.classList.toggle('tinted', theme !== palettes['Radioactive Green'])
  const enabled = localStorage.getItem('decayindex-motion') !== 'off'
  root.classList.toggle('motionOn', enabled)
  root.classList.toggle('motionOff', !enabled)
  root.classList.toggle('lite', liteMode())
}
applyPreferences()

// Move a search between the two tools without putting the map centre in a URL.
// The area is for the same account and tab and is consumed on arrival.
function sendAreaTo(tool,member,area){
  try{sessionStorage.setItem(tool+'Area-'+member,JSON.stringify({...area,expires:Date.now()+300000}))}catch{}
}
function receiveArea(tool,member){
  try{
    const key=tool+'Area-'+member
    const raw=sessionStorage.getItem(key)
    sessionStorage.removeItem(key)
    const value=JSON.parse(raw)
    if(value && value.expires>Date.now() && [value.lat,value.lon,value.km].every(Number.isFinite) &&
      Math.abs(value.lat)<=85 && Math.abs(value.lon)<=180 && value.km>0 && value.km<=15)return value
  }catch{}
}
