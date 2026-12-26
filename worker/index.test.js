import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { getPlatformProxy } from 'wrangler'
import worker, { readAgent } from './index.js'

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143.0 Safari/537.36'
const SITE = 'https://site.test'
let proxy, db, env
before(async () => {
  proxy = await getPlatformProxy({ configPath: new URL('../wrangler.jsonc', import.meta.url).pathname, persist: false })   // Cloudflare's own local D1
  db = proxy.env.DB
  env = { DB: db, STATS_KEY: 'right-key', ASSETS: { fetch: async () => new Response('the site') } }
  const sql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '')
  for (const s of sql.split(';').map((x) => x.trim()).filter(Boolean)) await db.prepare(s).run()
})
after(() => proxy.dispose())
const call = (url, o = {}) => worker.fetch(new Request(url, o), env)

const post = (body, { ua = MAC, ip = '1.1.1.1', ...h } = {}) => call(`${SITE}/api/e`, {
  method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'user-agent': ua, 'cf-connecting-ip': ip, origin: SITE, ...h } })
const rows = async () => (await db.prepare('SELECT * FROM events ORDER BY rowid').all()).results
const stats = async (q = '', key = 'right-key') => call(`${SITE}/api/stats${q}`, { headers: { authorization: `Bearer ${key}` } })
const view = (p, s, o = {}) => ({ t: 'view', p, s, w: 1200, e: 1, b: 0, fw: '2026-12-21', ...o })

test('counts people, visits and views correctly', async () => {
  await post([view('/', 'v1', { r: 'reddit.com' }), view('/nfl', 'v1', { e: 0 }), { t: 'act', p: '/nfl', s: 'v1', n: 'play', v: 'nfl|1' }, { t: 'end', p: '/nfl', s: 'v1', v: 42, n: '80' }])
  await post([view('/', 'v2', { b: 1 })])                                   // same person, second visit
  await post([view('/', 'v3', { u: 'newsletter' })], { ip: '2.2.2.2', ua: PHONE })
  const r = await (await stats('?days=7')).json()
  assert.equal(r.now.visitors, 2)
  assert.equal(r.now.visits, 3)
  assert.equal(r.now.views, 4)
  assert.equal(r.now.actions, 1)
  assert.equal(r.live, 2)
  assert.equal(r.people, 2)
  assert.deepEqual(r.pages[0].k, '/')
  assert.deepEqual([r.pages.find((p) => p.k === '/nfl').secs, r.pages.find((p) => p.k === '/nfl').depth], [42, 80])
  assert.ok(r.sources.some((s) => s.k === 'reddit.com') && r.sources.some((s) => s.k === 'newsletter') && r.sources.some((s) => s.k === 'Direct'))
  assert.deepEqual(r.devices.map((d) => d.k).sort(), ['Computer', 'Phone'])
  assert.ok(Math.abs(r.bounce - 2 / 3) < 1e-9)
})

test('never stores an IP address', async () => {
  const all = JSON.stringify(await rows())
  assert.ok(!all.includes('1.1.1.1') && !all.includes('2.2.2.2'))
})

test('the same person gets a different code when the daily secret changes', async () => {
  const a = (await rows())[0].visitor
  await db.prepare('UPDATE salts SET salt = ?').bind('another day').run()
  await post([view('/', 'v9')])
  assert.notEqual((await rows()).at(-1).visitor, a)
})

test('ignores bots, opted-out browsers and other sites', async () => {
  const n = (await rows()).length
  await post([view('/', 'x')], { ua: 'Googlebot/2.1' })
  await post([view('/', 'x')], { 'sec-gpc': '1' })
  await post([view('/', 'x')], { dnt: '1' })
  assert.equal((await post([view('/', 'x')], { origin: 'https://evil.test' })).status, 403)
  assert.equal((await rows()).length, n)
})

test('junk input is refused or cleaned, never crashes', async () => {
  const n = (await rows()).length
  assert.equal((await post('not json')).status, 400)
  assert.equal((await post({ t: 'view' })).status, 400)
  assert.equal((await post('x'.repeat(20000))).status, 413)
  await post([null, 7, { t: 'nope', p: '/' }, { t: 'view', p: 5 }, { t: 'view', p: '/stats', s: 'a' }])
  assert.equal((await rows()).length, n)
  await post([view(`/${'a'.repeat(500)}`, "'); DROP TABLE events;--", { w: 'wide', fw: '<b>' })])
  const last = (await rows()).at(-1)
  assert.equal(last.path.length, 90)
  assert.equal(last.width, null)
  assert.equal(last.first_week, null)
})

test('stats and export need the key', async () => {
  assert.equal((await stats('', 'wrong')).status, 401)
  assert.equal((await stats('', '')).status, 401)
  assert.equal((await call(`${SITE}/api/export`)).status, 401)
  assert.equal((await stats()).status, 200)
})

test('export cannot smuggle a spreadsheet formula', async () => {
  await post([{ t: 'err', p: '/', s: 'z', n: '=HYPERLINK("http://evil.test")' }])
  const text = await (await call(`${SITE}/api/export?days=2`, { headers: { authorization: 'Bearer right-key' } })).text()
  assert.ok(text.includes(`"'=HYPERLINK`))
})

test('a pick is counted once per person and can change sides', async () => {
  for (const s of ['h', 'a']) await post([{ t: 'act', p: '/games', s: 'v1', n: 'pick', v: `nfl-1|${s}` }])
  const c = (await db.prepare("SELECT * FROM crowd WHERE game = 'nfl-1'").all()).results
  assert.equal(c.length, 1)
  assert.equal(c[0].side, 'a')
})

test('daily cleanup removes old secrets and old records only', async () => {
  await db.prepare("INSERT INTO salts VALUES ('2020-01-01', 's')").run()
  await db.prepare("INSERT INTO events (ts, day, visitor, visit, type, path) VALUES (1, '2020-01-01', 'a', 'a', 'view', '/')").run()
  const n = (await rows()).length
  await worker.scheduled({}, env)
  assert.equal((await rows()).length, n - 1)
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM salts WHERE day = '2020-01-01'").first()).n, 0)
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM salts').first()).n, 1)
})

test('everything else is the website', async () => {
  assert.equal(await (await call(`${SITE}/nfl`)).text(), 'the site')
  assert.equal((await call(`${SITE}/api/nothing`)).status, 404)
})

test('reads devices', () => {
  assert.deepEqual(readAgent(PHONE, 390), { os: 'iOS', browser: 'Safari', device: 'Phone' })
  assert.deepEqual(readAgent(MAC, 1400), { os: 'macOS', browser: 'Chrome', device: 'Computer' })
})
