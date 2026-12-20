// Launch two independent Chromium processes against one disposable profile.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const {once} = require('node:events')
const wait = require('node:timers/promises').setTimeout
async function parent() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'orbit-restart-'))
  const server = require('node:http').createServer((req,res)=>{
    if (req.url==='/file') {
      res.setHeader('Content-Disposition','attachment; filename="test.txt"')
      return res.end('Orbit download')
    }
    res.setHeader('Content-Type','text/html')
    res.end('<title>Restart '+req.url+'</title><a href="/file">Download</a>')
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  try {
    for(const phase of ['write','read']) {
      const child = require('node:child_process').spawn(require('electron'),[...process.argv.slice(2),__filename],
        {stdio:'inherit',env:{...process.env,phase,dir,origin:'http://127.0.0.1:'+server.address().port}})
      const [code]=await once(child,'exit')
      assert.equal(code,0)
      const data=fs.readFileSync(path.join(dir,'orbit.json'),'utf8')
      assert.ok(!data.includes('secret'))
      assert.equal(JSON.parse(data).bookmarks.length,1)
    }
    console.log('Passed restart, private isolation, downloads, library, notes and preferences')
  } finally {server.close()}
}
if (!process.versions.electron) parent().catch(e=>{console.error(e);process.exitCode=1})
else {
  const {app,session}=require('electron')
  const {dir,phase,origin}=process.env
  app.setPath('userData',dir)
  setTimeout(()=>app.exit(1),20000).unref()
  app.once('browser-window-created',(_,win)=>{
    exercise(win).catch(e=>{console.error(e);app.exit(1)})
  })
  async function exercise(win) {
    let ui=win.webContents
    const run=code=>ui.executeJavaScript(code)
    async function until(expr) {
      for(let i=0;i<80;i++){
        if(await run(expr)) return
        await wait(70)
      }
      throw Error('Timeout '+expr)
    }
    const go=route=>run('address.value="'+origin+route+'";document.forms[0].requestSubmit()')
    await once(ui,'did-finish-load')
    await until('tabs.children.length===1')
    if(phase==='write') {
      await go('/public')
      await until('tabs.innerText.includes("Restart /public")')
      const page=win.contentView.children[0].webContents
      await page.executeJavaScript('document.cookie="orbit=normal"')
      await run('bookmark.click();budget.value="2048";budget.dispatchEvent(new Event("change"));board.click()')
      await until('!workspace.hidden && !overlay.hidden')
      await run('note.click();const n=world.querySelector("textarea");n.value="Kept";n.dispatchEvent(new Event("input"));dismiss.click()')
      const file=path.join(dir,'test.txt')
      session.fromPartition('persist:web').once('will-download',(_,item)=>item.setSavePath(file))
      await page.executeJavaScript('document.querySelector("a").click()')
      await run('library.click()')
      await until('!collection.hidden && !overlay.hidden')
      await run('downloads.click()')
      await until('items.innerText.includes("completed")')
      assert.equal(fs.readFileSync(file,'utf8'),'Orbit download')
      await run('dismiss.click()')
      const opened=once(app,'browser-window-created')
      await run('document.getElementById("private").click()')
      const [,priv]=await opened
      ui=priv.webContents
      if (ui.isLoading() || !ui.getURL()) await once(ui,'did-finish-load')
      await until('tabs.children.length===1')
      await go('/secret')
      await until('tabs.innerText.includes("Restart /secret")')
      const secret=priv.contentView.children[0].webContents
      assert.equal(secret.session.isPersistent(),false)
      assert.equal(await secret.executeJavaScript('document.cookie'),'')
      await run('bookmark.click()')
      await until('bookmark.innerText==="★"')
      const closed=once(priv,'closed')
      await run('document.getElementById("private").click()').catch(()=>{})
      await closed
    } else {
      await until('address.value.endsWith("/public") && bookmark.innerText==="★"')
      assert.equal(await run('budget.value'),'2048')
      await run('board.click()')
      await until('world.querySelector("textarea")?.value==="Kept"')
      await run('library.click()')
      await until('items.innerText.includes("Restart /public")')
      await run('document.getElementById("history").click()')
      await until('items.innerText.includes("/public")')
      await run('clearHistory.click()')
      await until('items.innerText.includes("No history")')
    }
    win.close()
  }
  require('./index')
}
