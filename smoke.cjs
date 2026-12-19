const {app,BrowserWindow} = require('electron')
const assert = require('node:assert/strict')
const server = require('node:http').createServer((req,res)=>res.end('Orbit smoke test'))
server.listen(0,'127.0.0.1')
app.once('browser-window-created', (_,win)=>{
  const ui = win.webContents
  ui.once('did-finish-load',async()=>{
    try {
      const page = win.contentView.children[0].webContents
      const loaded = require('node:events').once(page,'did-finish-load')
      await ui.executeJavaScript('document.querySelector("#address").value="http://127.0.0.1:'+server.address().port+'";document.forms[0].requestSubmit()')
      await loaded
      assert.equal(await page.executeJavaScript('document.body.innerText.trim()'),'Orbit smoke test')
      assert.equal(await page.executeJavaScript('typeof require'),'undefined')
      await new Promise(resolve=>setTimeout(resolve,1300))
      const stats = await ui.executeJavaScript('document.querySelector("header").innerText')
      console.log(stats)
      assert.match(stats,/[1-9]\d* MiB/)
      assert.match(stats,/GiB/)
      app.exit(0)
    } catch(error) { console.error(error); app.exit(1) }
  })
})
setTimeout(()=>app.exit(1),15000)
require('./index')
