const { ipcRenderer } = require('electron')
window.addEventListener('DOMContentLoaded', () => {
  const get = id => document.getElementById(id)
  const address = get('address')
  document.querySelectorAll('form').forEach(form => {
    form.onsubmit = e => {
      e.preventDefault()
      const value = form.querySelector('input').value
      if (value.trim()) ipcRenderer.send('navigate', 'go', value)
    }
  })
  for (const action of ['back','forward','reload']) {
    get(action).onclick = () => ipcRenderer.send('navigate', action)
  }
  ipcRenderer.on('select', () => { address.focus(); address.select() })
  ipcRenderer.on('invalid', () => {
    address.setCustomValidity('Enter an HTTP or HTTPS address')
    address.reportValidity()
    address.setCustomValidity('')
  })
  ipcRenderer.on('state', (_, state) => {
    address.value = state.url
    get('back').disabled = !state.back
    get('forward').disabled = !state.forward
    get('error').textContent = state.error
  })
  ipcRenderer.on('memory', (_, m) => {
    get('orbit').textContent = Math.round(m.orbit) + ' MiB'
    get('system').textContent = m.used.toFixed(1) + ' / ' + m.total.toFixed(1) + ' GiB'
    get('meter').value = m.used / m.total
  })
})
