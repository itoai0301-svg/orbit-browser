const { app, BrowserWindow, WebContentsView, ipcMain } = require('electron')
const path = require('node:path')
const os = require('node:os')
const { destination, safeURL, memory } = require('./core')

app.enableSandbox()
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1220, height: 800, minWidth: 790, minHeight: 420,
    autoHideMenuBar: true, backgroundColor: '#10131a',
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  })
  const shell = win.webContents
  shell.on('will-navigate', e => e.preventDefault())
  shell.setWindowOpenHandler(() => ({ action: 'deny' }))
  const view = new WebContentsView({ webPreferences: {
    partition: 'persist:web', sandbox: true, nodeIntegration: false, contextIsolation: true
  } })
  const page = view.webContents
  page.session.setPermissionRequestHandler((wc, permission, reply) => reply(false))
  page.session.setPermissionCheckHandler(() => false)
  page.session.on('will-download', e => e.preventDefault())
  page.setWindowOpenHandler(() => ({ action: 'deny' }))
  for (const name of ['will-navigate', 'will-redirect']) {
    page.on(name, (e, url) => { if (!safeURL(e.url || url)) e.preventDefault() })
  }
  win.contentView.addChildView(view)
  function layout() {
    const [width, height] = win.getContentSize()
    view.setBounds({ x: 0, y: 64, width, height: height - 64 })
  }
  layout()
  win.on('resize', layout)
  view.setVisible(false)
  function update(error = '') {
    const history = page.navigationHistory
    shell.send('state', { url: page.getURL(), back: history.canGoBack(),
      forward: history.canGoForward(), error })
  }
  for (const name of ['did-navigate', 'did-navigate-in-page']) page.on(name, () => update())
  page.on('did-fail-load', (e, code, reason, url, main) => {
    if (main && code !== -3) {
      view.setVisible(false)
      update('Could not open page · ' + reason)
    }
  })
  function navigate(action, input) {
    const history = page.navigationHistory
    if (action === 'go') {
      const url = destination(input)
      if (!url) return shell.send('invalid')
      page.loadURL(url).catch(() => {}) // did-fail-load reports navigation failures
    } else if (action === 'back' && history.canGoBack()) history.goBack()
    else if (action === 'forward' && history.canGoForward()) history.goForward()
    else if (action === 'reload' && page.getURL()) page.reload()
    else return
    view.setVisible(true)
    page.focus()
  }
  ipcMain.on('navigate', (event, action, input) => {
    if (event.senderFrame === shell.mainFrame) navigate(action, input)
  })
  for (const wc of [shell, page]) wc.on('before-input-event', (e, key) => {
    if (key.type !== 'keyDown' || !(key.control || key.meta)) return
    if (key.code === 'KeyL') {
      e.preventDefault()
      shell.focus()
      shell.send('select')
    } else if (key.code === 'KeyR') {
      e.preventDefault()
      navigate('reload')
    }
  })
  await win.loadFile('index.html')
  function sample() {
    shell.send('memory', memory(app.getAppMetrics(), os.totalmem(), os.freemem()))
  }
  sample()
  const timer = setInterval(sample, 1000)
  win.on('closed', () => {
    clearInterval(timer)
    if (!page.isDestroyed()) page.close()
    app.quit()
  })
})
