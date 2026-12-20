const test = require('node:test')
const assert = require('node:assert/strict')
const {destination, memory} = require('./core')
test('addresses and searches', () => {
  assert.equal(destination('example.com'), 'https://example.com/')
  assert.equal(destination('localhost:3000'), 'http://localhost:3000/')
  assert.equal(destination('orbit browser'), 'https://duckduckgo.com/?q=orbit%20browser')
})
test('reject local files, script URLs and embedded credentials', () => {
  for (const input of ['file:///etc', 'javascript:alert(1)', 'https://name:pass@example.com']) {
    assert.equal(destination(input), null)
  }
})
test('sum working sets and convert system bytes', () => {
  assert.deepEqual(memory([1024,2048].map(workingSetSize => ({memory:{workingSetSize}})), 8*2**30, 3*2**30),
    {orbit:3, used:5, total:8})
})
test('only idle unprotected background tabs can sleep', () => {
  const {canSleep} = require('./core')
  const tab = {url:'https://example.com', idleSince:100}
  assert.equal(canSleep(tab,1100,1000),true)
  assert.equal(canSleep(tab,1099,1000),false)
  assert.equal(canSleep(tab,1100,0),false)
  for (const key of ['active','dirty','busy','protected','error']) {
    assert.equal(canSleep({...tab,[key]:true},1100,1000),false)
  }
})
test('memory pressure respects budget, grace period and protected tabs', () => {
  const {pressureTarget} = require('./core')
  const page = {url:'https://example.com',idleSince:5000,size:20}
  const old = {...page,idleSince:1000}
  const list = [page,old,{...old,idleSince:0,protected:true},{...old,idleSince:0,dirty:true}]
  assert.equal(pressureTarget(list,600,512,40000),old)
  assert.equal(pressureTarget(list,600,512,30000),undefined)
  assert.equal(pressureTarget(list,512,512,40000),undefined)
  assert.equal(pressureTarget(list,600,0,40000),undefined)
})
test('tracker filter matches domain boundaries and preserves direct visits',()=>{
  const {blocked}=require('./profile')
  assert.equal(blocked('https://ads.doubleclick.net/','script'),true)
  assert.equal(blocked('https://notdoubleclick.net/','image'),false)
  assert.equal(blocked('https://doubleclick.net/','mainFrame'),false)
})
