const {app} = require('electron')
const assert = require('node:assert/strict')
const wait = require('node:timers/promises').setTimeout
const server = require('node:http').createServer((req,res)=>{
  res.setHeader('Content-Type','text/html')
  res.end('<title>Test '+req.url+'</title><input><p>Local page</p>')
})
server.listen(0,'127.0.0.1')
app.once('browser-window-created', (_,win)=>{
  const ui = win.webContents
  const run = code => ui.executeJavaScript(code)
  const views = () => win.contentView.children
  const go = path => run('document.querySelector("#address").value="http://127.0.0.1:'+server.address().port+path+'";document.forms[0].requestSubmit()')
  async function until(code) {
    for(let i=0;i<70;i++){
      if(await run(code)) return
      await wait(80)
    }
    throw Error('Timed out: '+code)
  }
  ui.once('did-finish-load',async()=>{
    try {
      await until('document.querySelector("article") !== null')
      await go('/one')
      await until('tabs.innerText.includes("Test /one")')
      const first = views()[0].webContents
      assert.equal(await first.executeJavaScript('typeof require'),'undefined')
      await go('/two')
      await until('tabs.innerText.includes("Test /two")')
      await run('document.getElementById("new").click()')
      await until('tabs.children.length === 2')
      await go('/three')
      await until('tabs.innerText.includes("Test /three")')
      await until('[...tabs.querySelectorAll("em")].every(e=>e.innerText.includes("MiB"))')
      console.log(await run('document.querySelector("header").innerText'))
      await until('cpuGraph.title && ramGraph.title && meter.value>0')
      await until('[ramGraph,cpuGraph].every(c=>c.getContext("2d").getImageData(0,0,484,132).data.some(v=>v))')
      await run("panel.click()")
      await until('document.body.classList.contains("compact")')
      assert.equal(views()[1].getBounds().width,win.getContentSize()[0])
      await run("panel.click()")
      await run('protect.click();tabs.firstChild.firstChild.click()')
      await until('address.value.endsWith("/two")')
      const clock = Date.now
      Date.now = () => clock()+601000
      await wait(1300)
      assert.equal(views().length,2)
      await run('tabs.lastChild.firstChild.click()')
      await until('address.value.endsWith("/three")')
      Date.now = () => clock()+1202000
      await until('tabs.innerText.includes("Sleep")')
      assert.ok(first.isDestroyed())
      assert.equal(views().length,1)
      await run('tabs.firstChild.firstChild.click()')
      await until('!back.disabled && address.value.endsWith("/two")')
      await run('back.click()')
      await until('address.value.endsWith("/one")')
      await run('tabs.lastChild.lastChild.click()')
      await until('tabs.children.length === 1')
      console.log('Passed isolation, navigation, telemetry, protection, sleep, wake, history and close')
      app.exit(0)
    } catch(error) { console.error(error); app.exit(1) }
  })
})
setTimeout(()=>app.exit(1),25000)
require('./index')
