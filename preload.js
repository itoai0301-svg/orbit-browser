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
  const send = (action,value) => ipcRenderer.send('navigate',action,value)
  get('new').onclick = () => send('new')
  get('panel').onclick = () => send('panel')
  get('protect').onchange = () => send('protect')
  get('delay').onchange = e => send('delay',Number(e.target.value))
  let current, url, sizes = {}
  function showSizes() {
    for (const el of get('tabs').children) {
      const size = sizes[el.dataset.id]
      el.querySelector('em').textContent = el.dataset.sleep ? 'Sleep' :
        size == null ? '' : size + ' MiB'
    }
  }
  address.onkeydown = e => { if (e.key === 'Escape') address.value = url }
  ipcRenderer.on('state', (_,s) => {
    const changed = current !== s.id
    if (changed || url !== s.url) address.value = s.url
    url = s.url
    current = s.id
    get('back').disabled = !s.back
    get('forward').disabled = !s.forward
    get('error').textContent = s.error || ''
    document.body.classList.toggle('compact',!s.panel)
    get('delay').value = s.minutes
    const tab = s.tabs.find(t => t.id === current)
    get('protect').checked = !!tab.pinned
    get('status').textContent = tab.dirty ? 'Awake · edits detected' :
      s.tabs.filter(t=>t.sleeping).length + ' sleeping / ' + s.tabs.length + ' tabs'
    const strip = get('tabs')
    const left = strip.scrollLeft
    strip.replaceChildren()
    for (const t of s.tabs) {
      const el = document.createElement('article')
      el.dataset.id = t.id
      if (t.sleeping) el.dataset.sleep = 'yes'
      if (current === t.id) el.className = 'current'
      const open = document.createElement('button')
      const title = document.createElement('span')
      title.textContent = t.title || t.url
      open.title = (t.url || t.title) + ' · Main renderer RAM estimate'
      open.append(title,document.createElement('em'))
      open.onclick = () => send('switch',t.id)
      const close = document.createElement('button')
      close.textContent = '×'
      close.title = 'Close ' + t.title
      close.onclick = () => send('close',t.id)
      el.append(open,close)
      strip.append(el)
    }
    strip.scrollLeft = left
    if (changed) strip.querySelector('.current').scrollIntoView({inline:'nearest'})
    showSizes()
  })
  const samples = []
  function plot(id,key,color,floor) {
    const ctx = get(id).getContext('2d')
    const max = Math.max(floor,...samples.map(s=>s[key]))
    ctx.clearRect(0,0,484,132)
    ctx.beginPath()
    samples.forEach((s,i)=>ctx.lineTo(482-(samples.length-1-i)*8,128-120*s[key]/max))
    ctx.lineWidth = 3
    ctx.strokeStyle = color
    ctx.stroke()
    ctx.lineTo(482,132)
    ctx.lineTo(482-(samples.length-1)*8,132)
    ctx.fillStyle = color+'25'
    ctx.fill()
    get(id).title = 'Scale 0 – ' + Math.ceil(max) + (key==='cpu'?'%':' MiB')
  }
  ipcRenderer.on('memory', (_,m) => {
    sizes = m.sizes
    showSizes()
    samples.push(m)
    if (samples.length > 61) samples.shift()
    get('orbit').textContent = Math.round(m.orbit) + ' MiB'
    get('summary').textContent = get('orbit').textContent + ' · ' + m.cpu.toFixed(1) + '% CPU'
    get('cpu').textContent = m.cpu.toFixed(1) + '%'
    get('system').textContent = m.used.toFixed(1) + ' / ' + m.total.toFixed(1) + ' GiB'
    get('meter').value = m.used/m.total
    plot('ramGraph','orbit','#80efd2',512)
    plot('cpuGraph','cpu','#c4afff',10)
  })
})
