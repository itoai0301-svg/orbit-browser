// No APIs are exposed to page scripts. Err on the side of keeping edits alive.
const { ipcRenderer } = require('electron')
window.addEventListener('input', e => {
  if (e.isTrusted) ipcRenderer.send('edited')
}, true)
