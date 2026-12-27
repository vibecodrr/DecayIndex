const androidBuild=Number(/\bDecayIndexApp\/(\d+)/.exec(navigator.userAgent)?.[1]||0)
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches
const installHelp = () => {
  if(location.hostname==='app.decayindex.co.uk') return location.assign('https://decayindex.co.uk/login?install=ios')
  popup('Install DecayIndex',
    '<div class="iosSteps"><img src="/icon-180.png" alt="" width="68" height="68">'+
    '<ol><li>Open <b>decayindex.co.uk</b> in Safari on your iPhone or iPad.</li>'+
    '<li>Tap <b>Share</b> (the square with an up arrow). You may find it in the page menu.</li>'+
    '<li>Choose <b>Add to Home Screen</b>. Turn on <b>Open as Web App</b> if shown, then tap <b>Add</b>.</li></ol>'+
    '<p>Launch DecayIndex from your Home Screen and sign in. An internet connection is required.</p></div>')
}
function adaptDownload(){
  const download=document.querySelector('#modal .androidDownload') || document.querySelector('#gate .androidDownload')
  if(!download)return
  if(installed||androidBuild>=10){download.hidden=true;return}
  if(androidBuild){
    download.innerHTML='Update Android'
    download.setAttribute('aria-label','Download DecayIndex 1.1 for Android')
    return
  }

  const button=document.createElement('button')
  button.className='download iosInstall'
  button.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6l4-4 4 4M12 2v13M6 10H4v11h16V10h-2"/></svg> iOS'
  button.onclick=installHelp
  button.setAttribute('aria-label','Install on iOS')
  button.title='Install on iPhone or iPad'
  const group=document.createElement('div')
  group.className='installPair'
  download.replaceWith(group)
  group.append(download,button)
}
window.addEventListener('DOMContentLoaded',()=>{
  adaptDownload()
  if(!installed && new URLSearchParams(location.search).get('install')==='ios')installHelp()
  if('serviceWorker' in navigator && location.hostname!=='app.decayindex.co.uk')
    navigator.serviceWorker.register('/sw.js').catch(()=>{})
})
