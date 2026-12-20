function destination(input) {
  const s = input.trim()
  if (!s) return null
  if (/^(localhost|[^\s/:]+\.[^\s/:]+|\[::1\])(:\d+)?([/?#]|$)/i.test(s)) {
    return safeURL((/^(localhost|127\.0\.0\.1|\[::1\])[:/?#]?($|\d)/i.test(s) ? 'http://' : 'https://') + s)
  }
  if (/^[a-z][\w+.-]*:/i.test(s)) return safeURL(s)
  return 'https://duckduckgo.com/?q=' + encodeURIComponent(s)
}

function safeURL(input) {
  try {
    const url = new URL(input)
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {}
  return null
}

function memory(metrics, total, free) {
  // Electron reports KiB. Node OS counters are bytes.
  const orbit = metrics.reduce((sum, p) => sum + p.memory.workingSetSize, 0) / 1024
  return { orbit, used: (total - free) / 2**30, total: total / 2**30 }
}
module.exports = { destination, safeURL, memory }

function canSleep(t, now, delay) {
  return Boolean(delay && !t.active && t.url && !t.protected && !t.busy &&
    !t.dirty && !t.error && now - t.idleSince >= delay)
}
module.exports.canSleep = canSleep

// Recheck usage after each eviction. Prefer the oldest untouched page.
function pressureTarget(tabs, usage, budget, now) {
  if (!budget || usage <= budget) return
  return tabs.filter(t => canSleep(t,now,30000))
    .sort((a,b) => a.idleSince-b.idleSince || b.size-a.size)[0]
}
module.exports.pressureTarget = pressureTarget
