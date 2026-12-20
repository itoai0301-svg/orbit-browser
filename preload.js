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
    renderTools(s)
    for (const t of s.tabs.filter(t=>t.space===s.space)) {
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
    telemetry = m; refreshMetrics()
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

  let state, telemetry, currentBoard
  const boards = new Map(JSON.parse(localStorage.getItem('layouts')||'[]'))
  for (const b of boards.values()) b.positions = new Map(b.positions)
  function persist() {
    if (!state || state.privateMode) return
    const valid = new Set(state.tabs.map(t=>t.id))
    for (const [id,b] of boards) {
      if (!state.spaces.some(([key])=>key===id)) boards.delete(id)
      for (const key of b.positions.keys()) if (!valid.has(key)) b.positions.delete(key)
    }
    localStorage.setItem('layouts',JSON.stringify([...boards],(_,v)=>v instanceof Map?[...v]:v))
  }
  window.addEventListener('pagehide',persist)
  let section = 'bookmarks'
  get('bookmark').onclick = ()=>send('bookmark')
  get('private').onclick = ()=>send(state.privateMode?'normal':'private')
  get('shield').onchange = ()=>send('protection')
  get('clearHistory').onclick = ()=>send('clearHistory')
  for (const id of ['bookmarks','history','downloads']) get(id).onclick = ()=>{
    section=id
    library(state)
  }
  function library(s) {
    const list = get('items')
    list.replaceChildren()
    get('shield').checked=s.protection
    get('clearHistory').hidden = section!=='history'
    for (const id of ['bookmarks','history','downloads']) get(id).disabled = section===id
    if (!s.library[section].length) list.append(element('p','No '+section+' yet.'))
    for (const item of s.library[section]) {
      const row=element('section','')
      if (section==='downloads') {
        row.append(element('span',item.name),element('b',item.status))
        row.dataset.time=item.time
        if (!['completed','cancelled','interrupted'].includes(item.status)) row.append(button('Cancel',()=>send('cancel',item.time)))
      } else {
        const open = button(item.title||item.url,()=>send('go',item.url))
        open.title=item.url
        row.append(open)
        if (section==='bookmarks') row.append(button('Remove',()=>send('bookmark',item.url)))
        else row.append(element('span',new Date(item.time).toLocaleString()))
      }
      list.append(row)
    }
  }
  const element = (tag,text) => {
    const node = document.createElement(tag)
    node.textContent = text
    return node
  }
  function button(label,fn) {
    const b = element('button',label)
    b.onclick = fn
    return b
  }
  for (const mode of ['board','tasks','library','dismiss']) get(mode).onclick = () => send('show',mode)
  window.addEventListener('keydown',e=>{
    if (e.key === 'Escape' && state.overlay) send('show','')
  })
  get('budget').onchange = e => {
    if (e.target.reportValidity()) send('budget',Number(e.target.value))
  }
  get('spaces').onchange = e => send('space',Number(e.target.value))
  get('move').onchange = e => send('move',Number(e.target.value))
  get('addSpace').onclick = () => {
    send('addSpace',get('name').value)
    get('name').value = ''
  }
  get('name').onkeydown = e => { if (e.key==='Enter') get('addSpace').click() }

  function refreshMetrics() {
    if (!state || !telemetry) return
    get('privacy').textContent = telemetry.blockedCount+' tracker requests blocked · '+(state.privateMode?'Private session. Saved downloads remain on disk.':'Normal session')
    get('updates').textContent = state.privateMode?'':('Orbit 1.0 · '+telemetry.updateStatus)
    for (const item of telemetry.transfers) {
      const label = get('items').querySelector('[data-time="'+item.time+'"] b')
      if (label) label.textContent=item.status
    }
    const {budget} = state
    get('pressure').textContent = budget ?
      (telemetry.orbit > budget ? 'Over budget · checking idle tabs' : 'Within budget') :
      'Optional soft limit · clear to disable'
    for (const row of get('rows').children) {
      const id = row.dataset.id
      const load = telemetry.loads[id]
      row.children[1].textContent = load == null || row.dataset.sleep ? '—' :
        sizes[id]+' MiB · '+load.toFixed(1)+'%'
    }
  }
  function tasks(s) {
    const saved = s.tabs.reduce((sum,t)=>sum+(t.saved||0),0)
    get('savings').textContent = saved+' MiB estimated savings · Sum of sleeping renderers before suspension. RAM and CPU estimates can include shared processes.'
    get('rows').replaceChildren()
    for (const t of s.tabs) {
      const row = element('section','')
      row.dataset.id = t.id
      if (t.sleeping) row.dataset.sleep = 'yes'
      const open = button(t.title,()=>send('switch',t.id))
      open.title = t.url
      const sleep = button(t.sleeping?'Wake':'Sleep',()=>send(t.sleeping?'switch':'sleep',t.id))
      sleep.disabled = !t.sleeping && (t.id===s.id || t.dirty || t.pinned || !t.url)
      const status = t.sleeping?'Sleeping':t.id===s.id?'Active':t.dirty?'Edited':t.pinned?'Protected':'Background'
      row.append(open,element('b',''),element('span',new Map(s.spaces).get(t.space)+' · '+status),
        button(t.pinned?'Unpin':'Pin',()=>send('pin',t.id)), sleep,button('Close',()=>send('close',t.id)))
      get('rows').append(row)
    }
    refreshMetrics()
  }
  function transform() {
    const {x,y,z} = currentBoard
    get('world').style.transform = 'translate('+x+'px,'+y+'px) scale('+z+')'
    get('zoom').textContent = Math.round(z*100)+'%'
    persist()
    get('canvas').style.backgroundPosition = x+'px '+y+'px'
  }
  function zoom(step) {
    const b = currentBoard
    const next = Math.max(.4,Math.min(2,b.z+step))
    for (const [key,dim] of [['x','clientWidth'],['y','clientHeight']]) {
      const center = get('canvas')[dim]/2
      b[key] = center-(center-b[key])*next/b.z
    }
    b.z = next
    transform()
  }
  get('more').onclick = () => zoom(.2)
  get('less').onclick = () => zoom(-.2)
  get('zoom').onclick = () => { Object.assign(currentBoard,{x:0,y:0,z:1}); transform() }
  function draggable(node,pos,paint) {
    node.onpointerdown = e => {
      if (e.button || e.target.closest('button,textarea')) return
      e.stopPropagation()
      node.setPointerCapture(e.pointerId)
      const {x,y} = pos
      const scale = node === get('canvas') ? 1 : currentBoard.z
      node.onpointermove = move => {
        pos.x = x+(move.clientX-e.clientX)/scale
        pos.y = y+(move.clientY-e.clientY)/scale
        paint()
      }
      node.onlostpointercapture = () => { node.onpointermove = null; persist() }
    }
  }
  function card(pos,...children) {
    const node = element('section','')
    node.className = 'card'
    node.append(...children)
    const paint = () => { node.style.transform = 'translate('+pos.x+'px,'+pos.y+'px)' }
    draggable(node,pos,paint)
    paint()
    get('world').append(node)
  }
  get('note').onclick = () => {
    const b = currentBoard
    b.notes.push({x:(40-b.x)/b.z,y:(60-b.y)/b.z,text:''})
    draw()
    get('world').lastChild.querySelector('textarea').focus()
  }
  function draw() {
    const b = currentBoard
    get('world').replaceChildren()
    const local = state.tabs.filter(t=>t.space===state.space)
    local.forEach((t,i)=>{
      if (!b.positions.has(t.id)) b.positions.set(t.id,{x:26+i%2*252,y:28+Math.floor(i/2)*156})
      const title = element('strong',t.title)
      title.title = t.url
      card(b.positions.get(t.id),element('small',t.sleeping?'SLEEPING':t.id===state.id?'CURRENT TAB':'TAB'),
        title,element('span',t.url || 'Start page'),button(t.sleeping?'Wake ↗':'Open ↗',()=>send('switch',t.id)))
    })
    for (const note of b.notes) {
      const input = element('textarea',note.text)
      input.placeholder = 'Write a note…'
      input.oninput = () => { note.text = input.value; persist() }
      card(note,element('small','NOTE'),button('×',()=>{b.notes.splice(b.notes.indexOf(note),1);draw()}),input)
    }
    transform()
  }
  function renderTools(s) {
    const old = state
    state = s
    document.body.classList.toggle('private',s.privateMode)
    document.title = s.privateMode?'Orbit · Private':'Orbit'
    get('private').textContent=s.privateMode?'Private · Exit':'Private'
    get('bookmark').disabled=!s.url
    get('bookmark').textContent=s.bookmarked?'★':'☆'
    get('overlay').hidden = !s.overlay
    if (document.activeElement !== get('budget')) get('budget').value = s.budget || ''
    if (!s.overlay) return
    const board = s.overlay === 'board'
    get('heading').textContent = board?'Workspaces':'Task manager'
    get('workspace').hidden = !board
    get('manager').hidden = s.overlay !== 'tasks'
    get('collection').hidden = !s.library
    if (s.library) {
      get('heading').textContent='Library'
      return library(s)
    }
    if (!board) return tasks(s)
    for (const id of ['spaces','move']) {
      const select = get(id)
      select.replaceChildren()
      if (id==='move') select.add(new Option('Move tab to…',''))
      for (const [key,name] of s.spaces) {
        if (id==='spaces'||key!==s.space) select.add(new Option(name,key))
      }
    }
    get('spaces').value = s.space
    get('move').disabled = s.spaces.length<2
    if (!boards.has(s.space)) boards.set(s.space,{x:0,y:0,z:1,notes:[],positions:new Map()})
    currentBoard = boards.get(s.space)
    draggable(get('canvas'),currentBoard,transform)
    if (old?.overlay !== s.overlay || old.space !== s.space ||
        JSON.stringify(old.tabs)!==JSON.stringify(s.tabs)) draw()
  }
})
