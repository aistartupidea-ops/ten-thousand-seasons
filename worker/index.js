// The site's small backend: collects visitor stats and serves the private stats page.
// Everything else is a static file served by Cloudflare for free.
const ZONE = 'America/Phoenix'
const KEEP_DAYS = 396
const TYPES = new Set(['view', 'end', 'act', 'speed', 'err'])
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|monitor|curl|wget|python|node-fetch|axios|facebookexternalhit|embedly|whatsapp|telegram/i

const dayOf = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: ZONE })
const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } })
const clip = (v, n) => (v == null || v === '' ? null : String(v).slice(0, n))
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

export function readAgent(ua, width) {
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'ChromeOS'
    : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Other'
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Firefox|FxiOS/.test(ua) ? 'Firefox'
    : /Instagram|FBAN|FBAV|TikTok|musical_ly|Snapchat/.test(ua) ? 'In-app' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Other'
  const device = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'Tablet' : /Mobi|iPhone|iPod/.test(ua) ? 'Phone' : width && width < 600 ? 'Phone' : 'Computer'
  return { os, browser, device }
}

async function saltFor(env, day) {
  const got = await env.DB.prepare('SELECT salt FROM salts WHERE day = ?').bind(day).first()
  if (got) return got.salt
  await env.DB.prepare('INSERT OR IGNORE INTO salts (day, salt) VALUES (?, ?)').bind(day, crypto.randomUUID() + crypto.randomUUID()).run()
  return (await env.DB.prepare('SELECT salt FROM salts WHERE day = ?').bind(day).first()).salt
}

async function collect(req, env) {
  const ua = req.headers.get('user-agent') ?? ''
  if (req.headers.get('sec-gpc') === '1' || req.headers.get('dnt') === '1' || !ua || BOT.test(ua)) return new Response(null, { status: 204 })
  const origin = req.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(req.url).host) return new Response(null, { status: 403 })
  const text = await req.text()
  if (text.length > 16_000) return new Response(null, { status: 413 })
  let list
  try { list = JSON.parse(text) } catch { return new Response(null, { status: 400 }) }
  if (!Array.isArray(list)) return new Response(null, { status: 400 })
  const now = Date.now(), day = dayOf(now), ts = Math.floor(now / 1000)
  const ip = req.headers.get('cf-connecting-ip') ?? ''
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${await saltFor(env, day)}|${ip}|${ua}`))
  const visitor = hex(digest).slice(0, 16)
  const country = clip(req.cf?.country, 2)
  const jobs = []
  for (const e of list.slice(0, 40)) {
    if (!e || !TYPES.has(e.t) || typeof e.p !== 'string' || !e.p.startsWith('/') || e.p.startsWith('/stats')) continue
    const width = Number.isFinite(e.w) ? Math.min(Math.max(Math.round(e.w), 0), 9999) : null
    const a = readAgent(ua, width), view = e.t === 'view'
    jobs.push(env.DB.prepare(`INSERT INTO events (ts, day, visitor, visit, type, path, name, value, ref, source, campaign, country, device, browser, os, width, entry, back, first_week)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(ts, day, visitor, clip(e.s, 16) ?? visitor, e.t, clip(e.p, 90), clip(e.n, 120), clip(e.v, 90),
      clip(e.r, 90), clip(e.u, 40), clip(e.c, 40), country, view ? a.device : null, view ? a.browser : null, view ? a.os : null, width,
      e.e ? 1 : 0, e.b ? 1 : 0, /^\d{4}-\d\d-\d\d$/.test(e.fw) ? e.fw : null))
    if (e.t === 'act' && e.n === 'pick') {
      const [game, side] = String(e.v).split('|')
      if (game && /^[had]$/.test(side)) jobs.push(env.DB.prepare('INSERT INTO crowd VALUES (?,?,?,?) ON CONFLICT (game, visitor) DO UPDATE SET side = excluded.side').bind(game.slice(0, 80), visitor, side, day))
    }
  }
  if (jobs.length) await env.DB.batch(jobs)
  return new Response(null, { status: 204 })
}

async function allowed(req, env) {
  if (!env.STATS_KEY) return false
  const h = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [a, b] = await Promise.all([h((req.headers.get('authorization') ?? '').replace(/^Bearer /, '')), h(env.STATS_KEY)])
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

export async function report(db, days, now = Date.now()) {
  const to = dayOf(now), from = dayOf(now - (days - 1) * 864e5)
  const before = dayOf(now - (2 * days - 1) * 864e5), beforeEnd = dayOf(now - days * 864e5)
  const all = (sql, ...b) => db.prepare(sql).bind(...b)
  const totals = (a, b) => all(`SELECT COUNT(DISTINCT CASE WHEN type='view' THEN day||visitor END) visitors, COUNT(DISTINCT CASE WHEN type='view' THEN visit END) visits,
    SUM(type='view') views, SUM(type='act') actions, AVG(CASE WHEN type='speed' THEN CAST(value AS REAL) END) lcp,
    SUM(CASE WHEN type='end' THEN CAST(value AS INTEGER) END) seconds, SUM(type='err') errors FROM events WHERE day BETWEEN ? AND ?`, a, b)
  const top = (col, n, where = "type='view'") => all(`SELECT ${col} k, COUNT(DISTINCT day||visitor) n FROM events WHERE day BETWEEN ? AND ? AND ${where} AND ${col} IS NOT NULL GROUP BY 1 ORDER BY n DESC, k LIMIT ${n}`, from, to)
  const q = [
    totals(from, to), totals(before, beforeEnd),
    all(`SELECT day, COUNT(DISTINCT visitor) visitors, COUNT(DISTINCT visit) visits, COUNT(*) views FROM events WHERE type='view' AND day BETWEEN ? AND ? GROUP BY day ORDER BY day`, from, to),
    all(`SELECT COUNT(DISTINCT visitor) n FROM events WHERE day >= ? AND ts > ?`, dayOf(now - 864e5), Math.floor(now / 1000) - 300),
    all(`SELECT path k, COUNT(DISTINCT CASE WHEN type='view' THEN day||visitor END) n, SUM(type='view') views,
      ROUND(AVG(CASE WHEN type='end' THEN CAST(value AS REAL) END)) secs, ROUND(AVG(CASE WHEN type='end' THEN CAST(name AS REAL) END)) depth
      FROM events WHERE type IN ('view','end') AND day BETWEEN ? AND ? GROUP BY path ORDER BY n DESC, views DESC LIMIT 25`, from, to),
    all(`SELECT CASE WHEN source IS NOT NULL THEN source WHEN ref IS NOT NULL THEN ref ELSE 'Direct' END k, COUNT(DISTINCT day||visitor) n FROM events WHERE type='view' AND entry=1 AND day BETWEEN ? AND ? GROUP BY 1 ORDER BY n DESC LIMIT 15`, from, to),
    top('campaign', 10), top('country', 15), top('device', 4), top('browser', 8), top('os', 8),
    all(`SELECT back k, COUNT(DISTINCT day||visitor) n FROM events WHERE type='view' AND entry=1 AND day BETWEEN ? AND ? GROUP BY back`, from, to),
    all(`SELECT name k, COUNT(*) n, COUNT(DISTINCT day||visitor) people FROM events WHERE type='act' AND day BETWEEN ? AND ? GROUP BY name ORDER BY people DESC, n DESC LIMIT 12`, from, to),
    all(`SELECT SUM(c=1) one, COUNT(*) n FROM (SELECT visit, COUNT(*) c FROM events WHERE type='view' AND day BETWEEN ? AND ? GROUP BY visit)`, from, to),
    all(`SELECT CAST(strftime('%w', day) AS INTEGER) dow, CAST(((ts - 25200) / 3600) % 24 AS INTEGER) hour, COUNT(DISTINCT visit) n FROM events WHERE type='view' AND day BETWEEN ? AND ? GROUP BY 1, 2`, from, to),
    all(`SELECT first_week w, day, COUNT(DISTINCT visitor) n FROM events WHERE type='view' AND entry=1 AND first_week IS NOT NULL AND first_week >= ? GROUP BY 1, 2`, dayOf(now - 56 * 864e5)),
    all(`SELECT name k, COUNT(*) n, MAX(day) last FROM events WHERE type='err' AND day BETWEEN ? AND ? GROUP BY name ORDER BY n DESC LIMIT 8`, from, to),
    all(`SELECT CAST(value AS REAL) v, name FROM events WHERE type='speed' AND day BETWEEN ? AND ? ORDER BY v LIMIT 5000`, from, to),
    all(`SELECT game k, SUM(side='h') h, SUM(side='a') a, SUM(side='d') d, COUNT(*) n FROM crowd WHERE day >= ? GROUP BY game ORDER BY n DESC LIMIT 10`, dayOf(now - 9 * 864e5)),
    // Each browser is new exactly once, so new visitors added up over all time is the number of people reached.
    all(`SELECT COUNT(DISTINCT day||visitor) n, MIN(day) since FROM events WHERE type='view' AND entry=1 AND back=0`),
  ]
  const r = (await db.batch(q)).map((x) => x.results)
  const p75 = (xs) => (xs.length ? xs.sort((a, b) => a - b)[Math.floor(xs.length * 0.75)] : null)
  const sp = r[17].map((x) => ({ lcp: x.v, cls: Number((x.name ?? '').split('/')[0]) / 1000, inp: Number((x.name ?? '').split('/')[1]) }))
  return {
    from, to, days, now: totalsOf(r[0][0]), before: totalsOf(r[1][0]), daily: r[2], live: r[3][0]?.n ?? 0, pages: r[4], sources: r[5], campaigns: r[6],
    countries: r[7], devices: r[8], browsers: r[9], systems: r[10], returning: r[11], actions: r[12], bounce: r[13][0]?.n ? r[13][0].one / r[13][0].n : null,
    hours: r[14], cohorts: r[15], errors: r[16], crowd: r[18], people: r[19][0]?.n ?? 0, since: r[19][0]?.since ?? null,
    speed: { n: sp.length, lcp: p75(sp.map((x) => x.lcp)), cls: p75(sp.map((x) => x.cls)), inp: p75(sp.map((x) => x.inp)) },
  }
}
const totalsOf = (t) => ({ visitors: t?.visitors ?? 0, visits: t?.visits ?? 0, views: t?.views ?? 0, actions: t?.actions ?? 0, errors: t?.errors ?? 0, perVisit: t?.visits ? (t.seconds ?? 0) / t.visits : 0 })

async function csv(db, days) {
  const cols = ['ts', 'day', 'visitor', 'visit', 'type', 'path', 'name', 'value', 'ref', 'source', 'campaign', 'country', 'device', 'browser', 'os', 'width', 'entry', 'back', 'first_week']
  const { results } = await db.prepare(`SELECT ${cols} FROM events WHERE day >= ? ORDER BY ts LIMIT 50000`).bind(dayOf(Date.now() - (days - 1) * 864e5)).all()
  // A leading = + - or @ would run as a formula in a spreadsheet, so those cells get a quote mark first.
  const cell = (v) => { const s = v == null ? '' : typeof v === 'string' && /^[=+\-@\t]/.test(v) ? `'${v}` : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  return new Response([cols.join(','), ...results.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n'), { headers: { 'content-type': 'text/csv', 'cache-control': 'no-store' } })
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url)
    if (url.pathname === '/api/e' && req.method === 'POST') {
      try { return await collect(req, env) } catch (err) { console.error('collect', err); return new Response(null, { status: 204 }) }      // stats must never break the site
    }
    if (url.pathname === '/api/stats' || url.pathname === '/api/export') {
      if (!(await allowed(req, env))) return json({ error: env.STATS_KEY ? 'Wrong key' : 'STATS_KEY is not set' }, 401)
      const days = Math.min(Math.max(parseInt(url.searchParams.get('days') ?? '30', 10) || 30, 1), 365)
      return url.pathname === '/api/export' ? csv(env.DB, days) : json(await report(env.DB, days))
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404)
    return env.ASSETS.fetch(req)
  },
  // Once a day: drop old salts, so past visitor codes can never be recomputed, and records past their keep date.
  async scheduled(_event, env) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM salts WHERE day < ?').bind(dayOf(Date.now() - 864e5)),
      env.DB.prepare('DELETE FROM events WHERE day < ?').bind(dayOf(Date.now() - KEEP_DAYS * 864e5)),
      env.DB.prepare('DELETE FROM crowd WHERE day < ?').bind(dayOf(Date.now() - 30 * 864e5)),
    ])
  },
}
