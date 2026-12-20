const { app, BrowserWindow, WebContentsView, ipcMain, session } = require('electron')
const path = require('node:path')
const os = require('node:os')
const { destination, safeURL, memory, canSleep } = require('./core')

app.enableSandbox()
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 850, minHeight: 600,
    autoHideMenuBar: true, backgroundColor: '#10131a',
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  })
  const shell = win.webContents
  shell.on('will-navigate', e => e.preventDefault())
  shell.setWindowOpenHandler(() => ({ action: 'deny' }))
  const web = session.fromPartition('persist:web')
  web.setPermissionRequestHandler((wc, permission, reply) => reply(false))
  web.setPermissionCheckHandler(() => false)
  web.on('will-download', e => e.preventDefault())

  const tabs = []
  let active, serial = 0, panel = true
  let minutes = 10
  function layout() {
    const [width, height] = win.getContentSize()
    active?.view?.setBounds({ x: 0, y: 104, width: width - (panel ? 288 : 0), height: height - 104 })
  }
  win.on('resize', layout)
  function update() {
    if (!active || win.isDestroyed()) return
    const h = active.view?.webContents.navigationHistory
    shell.send('state', {
      tabs: tabs.map(({id,title,url,history,protected: pinned,dirty}) =>
        ({id,title,url,sleeping:!!history,pinned,dirty})),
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
      view.setVisible(active === t)
      update()
    })
    wc.on('did-navigate-in-page', (_,url,main) => {
      if (main) { t.url = url; update() }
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
    if (t.history) {
      const history = t.history
      t.history = null
      t.restoring = true
      attach(t).navigationHistory.restore(history).catch(() => {
        if (t.view && !t.error) t.view.webContents.loadURL(t.url).catch(() => {})
      }).finally(() => { t.restoring = false; update() })
    }
    layout()
    t.view?.setVisible(!t.error)
    if (t.view && !t.error) t.view.webContents.focus()
    else shell.focus()
    update()
  }
  function create(url) {
    const t = {id:++serial, url:'', title:'New tab'}
    tabs.push(t)
    activate(t)
    if (url) command('go',url)
    else shell.send('select')
  }
  function command(action,value) {
    const t = tabs.find(item => item.id === value)
    const wc = active.view?.webContents
    const h = wc?.navigationHistory
    switch (action) {
      case 'new': return create()
      case 'switch': if (t) activate(t); return
      case 'cycle': return activate(tabs[(tabs.indexOf(active)+1)%tabs.length])
      case 'close': {
        if (!t) return
        const i = tabs.indexOf(t)
        tabs.splice(i,1)
        release(t)
        if (!tabs.length) return create()
        if (t === active) activate(tabs[i] || tabs[i-1])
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
  ipcMain.on('navigate', (event, action, value) => {
    if (event.senderFrame === shell.mainFrame) command(action,value)
  })
  await win.loadFile('index.html')
  create()
  function sample() {
    const metrics = app.getAppMetrics()
    const ram = memory(metrics,os.totalmem(),os.freemem())
    const cpu = metrics.reduce((n,p) => n + p.cpu.percentCPUUsage,0)
    const sizes = {}
    for (const t of tabs) {
      const wc = t.view?.webContents
      if (!wc) continue
      const busy = t.restoring || wc.isLoading() || wc.isCurrentlyAudible() || wc.isBeingCaptured()
      if (busy) t.idleSince = Date.now()
      if (canSleep({...t,active:t===active,busy}, Date.now(),minutes*60000)) {
        const h = wc.navigationHistory
        if (h.getActiveIndex() < 0) continue
        t.history = {entries:h.getAllEntries(),index:h.getActiveIndex()}
        release(t)
        update()
        continue
      }
      const processInfo = metrics.find(p => p.pid === wc.getOSProcessId())
      if (processInfo) sizes[t.id] = Math.round(processInfo.memory.workingSetSize/1024)
    }
    shell.send('memory',{...ram,cpu,sizes})
  }
  sample()
  const timer = setInterval(sample,1000)
  win.on('closed', () => {
    clearInterval(timer)
    for (const t of tabs) t.view?.webContents.close()
    app.quit()
  })
})
