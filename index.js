const { app, BrowserWindow, WebContentsView, session } = require('electron')
const path = require('node:path')
const os = require('node:os')
const { destination, safeURL, memory, canSleep, pressureTarget } = require('./core')

app.enableSandbox()
const {profile,blocked} = require('./profile')
let serialWindow = 0
let normal
app.whenReady().then(()=>launch(false))
app.on('window-all-closed',()=>app.quit())

async function launch(privateMode) {
  const id = ++serialWindow
  const {data,save,visit} = profile(privateMode ? null : path.join(app.getPath('userData'),'orbit.json'))
  let blockedCount = 0, updateStatus = 'Automatic updates require an installed build'
  const transfers = new Map()
  let flushTimer
  function flush() {
    clearTimeout(flushTimer)
    try { save() } catch { updateStatus = 'Could not save profile. Check disk space.' }
  }
  const win = new BrowserWindow({
    icon:path.join(__dirname,'icon.png'), width: 1280, height: 820, minWidth: 850, minHeight: 600,
    autoHideMenuBar: true, backgroundColor: '#10131a',
    webPreferences: { partition: privateMode ? 'private-ui-'+id : 'persist:orbit-ui', preload: path.join(__dirname, 'preload.js') }
  })
  const shell = win.webContents
  shell.on('will-navigate', e => e.preventDefault())
  shell.setWindowOpenHandler(() => ({ action: 'deny' }))
  if (!privateMode) normal = win
  const web = session.fromPartition(privateMode ? 'private-web-'+id : 'persist:web')
  web.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(req,done)=>{
    const cancel = data.protection && blocked(req.url,req.resourceType)
    if (cancel) blockedCount++
    done({cancel})
  })
  web.setPermissionRequestHandler((wc, permission, reply) => reply(false))
  web.setPermissionCheckHandler(() => false)
  web.on('will-download', (e,item) => {
    item.setSaveDialogOptions({title:'Save download'})
    const entry = {name:item.getFilename(),time:Date.now(),status:'Starting'}
    data.downloads.unshift(entry)
    data.downloads = data.downloads.slice(0,100)
    transfers.set(entry.time,item)
    item.on('updated',(_,state)=>{
      entry.status = state === 'interrupted' ? 'Interrupted' :
        Math.round(item.getReceivedBytes()/1024)+' KiB'
    })
    item.once('done',(_,state)=>{
      entry.status = state
      transfers.delete(entry.time)
      update()
    })
    update()
  })

  const tabs = []
  let active, serial = 0, panel = true
  let minutes = 10, budget = 0, overlay = '', lastPressure = -Infinity
  const spaces = new Map([[1,'Personal']])
  let space = 1, nextSpace = 1
  const localTabs = () => tabs.filter(t => t.space === space)
  function show(mode) {
    overlay = mode
    active.view?.setVisible(!mode && !active.error)
    if (mode) shell.focus()
    else if (!active.error) active.view?.webContents.focus()
    update()
  }
  function layout() {
    const [width, height] = win.getContentSize()
    active?.view?.setBounds({ x: 0, y: 104, width: width - (panel ? 288 : 0), height: height - 104 })
  }
  win.on('resize', layout)
  function update() {
    if (!active || win.isDestroyed()) return
    const h = active.view?.webContents.navigationHistory
    data.session = {tabs:tabs.map(({space,id,title,url,protected:pin})=>({space,id,title,url:safeURL(url)||'',protected:pin})),
      spaces:[...spaces],serial,nextSpace,active:active.id,minutes,budget,panel}
    if (!privateMode && !flushTimer) flushTimer = setTimeout(()=>{flushTimer=null;flush()},350)
    shell.send('state', {
      privateMode, protection:data.protection, bookmarked:data.bookmarks.some(b=>b.url===active.url),
      library:overlay==='library' ? {bookmarks:data.bookmarks,history:data.history,downloads:data.downloads} : null,
      space, spaces:[...spaces], overlay, budget,
      tabs: tabs.map(({id,title,url,history,protected: pinned,dirty,space,saved}) =>
        ({id,title,url,sleeping:!!history,pinned,dirty,space,saved})),
      id: active.id, url: active.url, error: active.error, panel, minutes,
      back: !active.restoring && h?.canGoBack(), forward: !active.restoring && h?.canGoForward()
    })
  }
  function shortcuts(wc) {
    wc.on('before-input-event', (e, key) => {
      if (key.type !== 'keyDown' || !(key.control || key.meta)) return
      const action = {KeyL:'select',KeyT:'new',KeyW:'close',KeyR:'reload',Tab:'cycle'}[key.code]
      if (!action) return
      e.preventDefault()
      command(action, active.id)
    })
  }
  shortcuts(shell)
  function attach(t) {
    const view = new WebContentsView({webPreferences:{
      session:web, sandbox:true, contextIsolation:true, nodeIntegration:false,
      preload:path.join(__dirname,'guard.js')
    }})
    t.view = view
    win.contentView.addChildView(view)
    layout()
    const wc = view.webContents
    shortcuts(wc)
    wc.setWindowOpenHandler(({url, disposition}) => {
      if (safeURL(url) && ['foreground-tab','background-tab'].includes(disposition)) {
        setImmediate(() => { if (!win.isDestroyed()) create(url) })
      }
      return {action:'deny'}
    })
    for (const name of ['will-navigate','will-redirect']) {
      wc.on(name, (e,url) => { if (!safeURL(e.url || url)) e.preventDefault() })
    }
    wc.ipc.on('edited', () => {
      if (!t.dirty) { t.dirty = true; update() }
    })
    wc.on('did-navigate', () => {
      t.dirty = false
      t.error = ''
      t.url = wc.getURL()
      t.title = new URL(t.url).hostname
      visit(t.url)
      view.setVisible(active === t && !overlay)
      update()
    })
    wc.on('did-navigate-in-page', (_,url,main) => {
      if (main) { t.url = url; visit(url); update() }
    })
    wc.on('page-title-updated', (_,title) => { t.title = title.slice(0,150); update() })
    function fail(message) {
      if (t.view !== view) return
      t.error = message
      view.setVisible(false)
      update()
    }
    wc.on('did-fail-load', (_,code,reason,url,main) => {
      if (main && code !== -3) {
        t.url = url
        fail('Could not open page · ' + reason)
      }
    })
    wc.on('render-process-gone', () => fail('Page stopped. Reload to try again.'))
    return wc
  }
  function release(t) {
    const view = t.view
    if (!view) return
    t.view = null
    win.contentView.removeChildView(view)
    view.webContents.close()
  }
  function activate(t) {
    if (active) {
      active.idleSince = Date.now()
      active.view?.setVisible(false)
    }
    active = t
    space = t.space
    overlay = ''
    t.saved = 0
    if (t.history) {
      const history = t.history
      t.history = null
      t.restoring = true
      const restored = attach(t)
      const original = t.url
      restored.navigationHistory.restore(history).catch(error => {
        if (win.isDestroyed() || restored.isDestroyed() || t.view?.webContents !== restored) return
        if (!t.error && t.url === original && error.code !== 'ERR_ABORTED') {
          return restored.loadURL(original).catch(() => {})
        }
      }).finally(() => { t.restoring = false; update() })
    }
    layout()
    t.view?.setVisible(!t.error)
    if (t.view && !t.error) t.view.webContents.focus()
    else shell.focus()
    update()
  }
  function create(url) {
    const t = {space,id:++serial, url:'', title:'New tab'}
    tabs.push(t)
    activate(t)
    if (url) command('go',url)
    else shell.send('select')
  }
  function command(action,value) {
    const t = tabs.find(item => item.id === value)
    const wc = active.view?.webContents
    const h = wc?.navigationHistory
    if (overlay && ['go','back','forward','reload'].includes(action)) show('')
    switch (action) {
      case 'private': return launch(true)
      case 'normal':
        if (normal && !normal.isDestroyed()) normal.focus()
        else launch(false)
        return win.close()
      case 'protection': data.protection = !data.protection; break
      case 'bookmark': {
        const url = value || active.url
        if (!safeURL(url)) return
        const index = data.bookmarks.findIndex(b=>b.url===url)
        if (index>=0) data.bookmarks.splice(index,1)
        else data.bookmarks.unshift({title:active.title,url})
        break
      }
      case 'clearHistory': data.history=[]; break
      case 'cancel': transfers.get(value)?.cancel(); break
      case 'show': return show(['board','tasks','library'].includes(value) && overlay !== value ? value : '')
      case 'budget':
        if (Number.isInteger(value) && (value === 0 || (value >= 256 && value <= 65536))) budget = value
        break
      case 'sleep': if (t) suspend(t); break
      case 'pin': if (t) t.protected = !t.protected; break
      case 'addSpace':
        if (!value.trim()) return
        space = ++nextSpace
        spaces.set(space,value.trim().slice(0,32))
        create()
        return show('board')
      case 'space': {
        if (!spaces.has(value)) return
        const mode = overlay
        space = value
        activate(localTabs().sort((a,b)=>(b.idleSince||0)-(a.idleSince||0))[0])
        return show(mode)
      }
      case 'move': {
        if (!spaces.has(value) || value === space) return
        active.space = value
        if (localTabs().length) activate(localTabs()[0])
        else create()
        return show('board')
      }
      case 'new': return create()
      case 'switch': if (t) activate(t); return
      case 'cycle': return activate(localTabs()[(localTabs().indexOf(active)+1)%localTabs().length])
      case 'close': {
        if (!t) return
        const mode = overlay
        const i = tabs.indexOf(t)
        tabs.splice(i,1)
        release(t)
        if (!tabs.some(x => x.space === t.space) && t !== active) spaces.delete(t.space)
        if (t === active) {
          if (localTabs().length) activate(localTabs()[0])
          else create()
          return show(mode)
        }
        break
      }
      case 'select': shell.focus(); shell.send('select'); return
      case 'panel': panel = !panel; layout(); break
      case 'protect': active.protected = !active.protected; break
      case 'delay': if ([0,1,5,10,30].includes(value)) minutes = value; break
      case 'back': if (h?.canGoBack()) h.goBack(); break
      case 'forward': if (h?.canGoForward()) h.goForward(); break
      case 'reload': if (active.error) return command('go',active.url)
        wc?.reload(); break
      case 'go': {
        const url = destination(value)
        if (!url) return shell.send('invalid')
        active.url = url
        active.error = ''
        const page = wc || attach(active)
        active.view.setVisible(true)
        page.focus()
        page.loadURL(url).catch(() => {}) // did-fail-load displays errors
        break
      }
    }
    update()
  }
  shell.ipc.on('navigate', (event, action, value) => {
    if (event.senderFrame === shell.mainFrame) command(action,value)
  })
  await win.loadFile('index.html')
  const prior = data.session
  if (prior?.tabs?.length) {
    spaces.clear()
    for (const [key,label] of prior.spaces) spaces.set(key,label)
    for (const tab of prior.tabs) {
      if (safeURL(tab.url)) tab.history = {entries:[{url:tab.url,title:tab.title}],index:0}
      tabs.push(tab)
    }
    ;({minutes,budget,panel,serial,nextSpace}=prior)
    activate(tabs.find(t=>t.id===prior.active)||tabs[0])
  } else create()
  if (!privateMode && app.isPackaged && (process.platform !== 'linux' || process.env.APPIMAGE)) {
    const {autoUpdater} = require('electron-updater')
    const status = message => { updateStatus = message }
    autoUpdater.on('error',()=>status('Update check failed'))
    autoUpdater.on('checking-for-update',()=>status('Checking for updates…'))
    autoUpdater.on('update-not-available',()=>status('Up to date'))
    autoUpdater.on('update-available',()=>status('Downloading update…'))
    autoUpdater.on('update-downloaded',()=>status('Update ready · quit to install'))
    const check = () => autoUpdater.checkForUpdates().catch(()=>status('Update check failed'))
    check()
    const repeat = setInterval(check,6*3600000)
    win.once('closed',()=>clearInterval(repeat))
  }
  function busy(t) {
    const wc = t.view.webContents
    return t.restoring || wc.isLoading() || wc.isCurrentlyAudible() || wc.isBeingCaptured()
  }
  function suspend(t) {
    if (!t.view || t === active || busy(t) || t.protected || t.dirty || t.error) return
    const h = t.view.webContents.navigationHistory
    if (h.getActiveIndex() < 0) return
    t.history = {entries:h.getAllEntries(),index:h.getActiveIndex()}
    t.saved = t.size || 0
    release(t)
    update()
  }
  function sample() {
    const metrics = app.getAppMetrics()
    const ram = memory(metrics,os.totalmem(),os.freemem())
    const cpu = metrics.reduce((n,p) => n + p.cpu.percentCPUUsage,0)
    const sizes = {}, loads = {}, candidates = []
    const now = Date.now()
    let expired = false
    for (const t of tabs) {
      const wc = t.view?.webContents
      if (!wc) continue
      const proc = metrics.find(p => p.pid === wc.getOSProcessId())
      if (proc) {
        sizes[t.id] = t.size = Math.round(proc.memory.workingSetSize/1024)
        loads[t.id] = proc.cpu.percentCPUUsage
      }
      if (busy(t)) { t.idleSince = now; continue }
      if (active === t) continue
      if (canSleep(t,now,minutes*60000)) {
        suspend(t)
        expired = true
      } else candidates.push(t)
    }
    if (!expired && now-lastPressure >= 5000) {
      const target = pressureTarget(candidates,ram.orbit,budget,now)
      if (target) { suspend(target); lastPressure = now }
    }
    shell.send('memory',{...ram,cpu,sizes,loads,blockedCount,updateStatus,
      transfers:[...transfers.keys()].map(time=>data.downloads.find(x=>x.time===time)).filter(Boolean)})
  }
  sample()
  const timer = setInterval(sample,1000)
  win.on('close',flush)
  win.on('closed', () => {
    clearInterval(timer)
    for (const t of tabs) t.view?.webContents.close()
    if (privateMode) web.clearStorageData().catch(()=>{})
  })
}
