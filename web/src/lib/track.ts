// Visitor stats, first party and cookie-free. See /privacy for what is and isn't kept.
// Nothing is sent when the browser asks not to be tracked, or when no collector is set up.
const URL_ = (import.meta.env.VITE_COLLECT_URL as string | undefined) ?? ''
const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
const quiet = !URL_ || nav.globalPrivacyControl === true || nav.doNotTrack === '1' || nav.webdriver === true

const today = () => new Date().toLocaleDateString('en-CA')
function first(): { week: string; back: 0 | 1 } {
  try {
    const seen = localStorage.getItem('tts.first')
    if (!seen) localStorage.setItem('tts.first', today())
    const d = new Date(`${seen ?? today()}T12:00`)
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    return { week: d.toLocaleDateString('en-CA'), back: seen && seen !== today() ? 1 : 0 }
  } catch { return { week: '', back: 0 } }
}
const visit = (() => {                                   // one id per tab visit, forgotten when the tab closes
  try {
    let v = sessionStorage.getItem('tts.visit')
    if (!v) sessionStorage.setItem('tts.visit', (v = crypto.randomUUID().slice(0, 12)))
    return v
  } catch { return crypto.randomUUID().slice(0, 12) }
})()

let queue: object[] = []
let timer = 0
function flush() {
  if (!queue.length) return
  const body = JSON.stringify(queue.splice(0, 40))
  clearTimeout(timer); timer = 0
  if (!navigator.sendBeacon?.(URL_, body)) fetch(URL_, { method: 'POST', body, keepalive: true }).catch(() => {})
}
function send(e: Record<string, unknown>) {
  if (quiet) return
  queue.push({ s: visit, p: path, ...e })
  if (queue.length >= 20) flush()
  else timer ||= window.setTimeout(flush, 2500)
}

let path = '/', since = performance.now(), awake = 0, deepest = 0, open = false
const pause = () => { if (open) { awake += performance.now() - since; open = false } }
const resume = () => { if (!open) { since = performance.now(); open = true } }
function leave() {
  pause()
  if (awake > 500) send({ t: 'end', v: Math.min(Math.round(awake / 1000), 3600), n: String(deepest) })
  awake = 0; deepest = 0
}

/** Count a page view and close the previous one with its reading time and scroll depth. */
export function view(next: string) {
  if (quiet) return
  const start = path === '/' && !open && !awake
  if (!start) leave()
  path = next
  resume()
  const q = new URLSearchParams(location.search), f = first()
  let ref = ''
  try { ref = document.referrer && new URL(document.referrer).host !== location.host ? new URL(document.referrer).host : '' } catch { /* odd referrer */ }
  send({ t: 'view', r: start ? ref : '', u: start ? (q.get('utm_source') ?? q.get('ref') ?? '').slice(0, 40) : '',
    c: start ? (q.get('utm_campaign') ?? '').slice(0, 40) : '', e: start ? 1 : 0, w: innerWidth, fw: f.week, b: f.back })
}

/** Count something a visitor did: play, pick, matchup, share, sort... */
export const act = (name: string, value = '') => send({ t: 'act', n: name, v: value })

if (!quiet) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { leave(); flush() } else resume()
  })
  addEventListener('pagehide', () => { leave(); flush() })
  addEventListener('scroll', () => {
    const h = document.documentElement.scrollHeight - innerHeight
    if (h > 0) deepest = Math.max(deepest, Math.round(Math.min(scrollY / h, 1) * 100))
  }, { passive: true })
  addEventListener('error', (e) => send({ t: 'err', n: String(e.message).slice(0, 120) }))
  // Loading speed, layout jumps and slowest tap, as real visitors get them.
  let lcp = 0, cls = 0, inp = 0
  const watch = (type: string, fn: (e: PerformanceEntry & { value?: number; hadRecentInput?: boolean; interactionId?: number }) => void, o = {}) => {
    try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...o }) } catch { /* unsupported */ }
  }
  watch('largest-contentful-paint', (e) => { lcp = e.startTime })
  watch('layout-shift', (e) => { if (!e.hadRecentInput) cls += e.value ?? 0 })
  watch('event', (e) => { if (e.interactionId) inp = Math.max(inp, e.duration) }, { durationThreshold: 40 })
  let sent = false
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || sent || !lcp) return
    sent = true
    send({ t: 'speed', v: Math.round(lcp), n: `${Math.round(cls * 1000)}/${Math.round(inp)}` })
    flush()
  })
}
