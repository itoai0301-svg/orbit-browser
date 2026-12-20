// Validate available/current states without installing a binary or using GitHub.
const {app}=require('electron')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'orbit-update-')))
app.whenReady().then(async()=>{
  const {autoUpdater}=require('electron-updater')
  autoUpdater.forceDevUpdateConfig=true
  autoUpdater.autoDownload=false
  autoUpdater.autoInstallOnAppQuit=false
  autoUpdater.logger=null
  let version=autoUpdater.currentVersion.version
  const server=require('node:http').createServer((req,res)=>{
    res.end('version: '+version+'\npath: Orbit.AppImage\nsha512: dummy\n')
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  autoUpdater.setFeedURL({provider:'generic',url:'http://127.0.0.1:'+server.address().port})
  const current=await autoUpdater.checkForUpdates()
  assert.equal(current.isUpdateAvailable,false)
  version=require('semver').inc(version,'patch')
  const next=await autoUpdater.checkForUpdates()
  assert.equal(next.isUpdateAvailable,true)
  assert.equal(next.downloadPromise,null)
  console.log('Passed local update feed checks')
  server.close()
  app.exit(0)
}).catch(e=>{console.error(e);app.exit(1)})
