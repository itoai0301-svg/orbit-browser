const fs = require('node:fs')
const {safeURL} = require('./core')
const trackers = ['doubleclick.net','google-analytics.com','googletagmanager.com',
  'connect.facebook.net','analytics.twitter.com','hotjar.com','clarity.ms','segment.io']

function blocked(url, type) {
  if (type === 'mainFrame') return false
  const host = new URL(url).hostname
  return trackers.some(domain => host === domain || host.endsWith('.'+domain))
}

function profile(file) {
  const data = {bookmarks:[], history:[], downloads:[], protection:true}
  if (file && fs.existsSync(file)) {
    try { Object.assign(data,JSON.parse(fs.readFileSync(file,'utf8'))) }
    catch { fs.renameSync(file,file+'.bad-'+Date.now()) }
  }
  function save() {
    if (!file) return
    fs.writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600})
    fs.renameSync(file+'.tmp',file)
  }
  function visit(url) {
    if (!file || !safeURL(url)) return
    data.history = [{url,time:Date.now()},...data.history.filter(x=>x.url!==url)].slice(0,500)
  }
  return {data,save,visit}
}
module.exports = {profile,blocked}
