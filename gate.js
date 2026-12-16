let sessionKey = '',
  configured = []
const gate = document.getElementById('gate')
gate.showModal()
gate.oncancel = (e) => e.preventDefault()
document.getElementById('unlock').onsubmit = async (e) => {
  e.preventDefault()
  const input = document.getElementById('access'),
    feedback = document.getElementById('feedback'),
    button = e.target.querySelector('button')
  button.disabled = true
  feedback.textContent = 'Checking key…'
  try {
    const access = input.value.trim()
    const response = await fetch('/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ access }),
    })
    const data = await response.json()
    if (!response.ok || !Array.isArray(data))
      throw Error(data.error || 'Could not verify access')
    configured = data
    sessionKey = access
    input.value = ''
    const script = document.createElement('script')
    script.src = 'app.js'
    script.onload = () => gate.close()
    script.onerror = () => {
      feedback.textContent = 'Unable to load the map. Restart the app.'
      button.disabled = false
    }
    document.head.append(script)
  } catch (err) {
    feedback.textContent = err.message
    button.disabled = false
    input.focus()
  }
}
