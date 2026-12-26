// Private visitor stats. Needs the key set on the server.
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useData, type FlatGame } from '../lib/data'
import { shortDay, whole } from '../lib/format'
import { ORDER, PAPER, TAB } from '../lib/leagues'
import { getCsv, getReport, sampleReport, type KN, type Report } from '../lib/stats'
import { Poster } from '../ui/Poster'
import { Page } from '../ui/Shell'

const SAMPLE = import.meta.env.VITE_STATS_SAMPLE === '1'
const KEY = 'tts.key'
const DO: Record<string, string> = { play: 'Played a season', pick: 'Picked a game', matchup: 'Built a matchup', share: 'Shared a page', sort: 'Sorted a table' }
const region = new Intl.DisplayNames(['en'], { type: 'region' })
const country = (c: string) => { try { return region.of(c) ?? c } catch { return c } }
const mins = (s: number) => `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, '0')}s`
const share = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '0%')
const pageName = (p: string) => {
  const [, l, t] = p.split('/')
  if (!l) return 'Home'
  if (ORDER.includes(l)) return t ? `${t.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}, ${TAB[l]}` : TAB[l]
  return ({ games: 'Games', matchup: 'Matchup', picks: 'Your picks', record: 'Track record', how: 'How it works', privacy: 'Privacy', terms: 'Terms' } as Record<string, string>)[l] ?? p
}

export function Stats() {
  const [key, setKey] = useState(() => { try { return sessionStorage.getItem(KEY) ?? '' } catch { return '' } })
  const [typed, setTyped] = useState('')
  const [days, setDays] = useState(30)
  const [data, setData] = useState<Report | null>(SAMPLE ? () => sampleReport(30) : null)
  const [error, setError] = useState('')
  const get = useCallback((k: string, d: number) => {
    if (SAMPLE) { setData(sampleReport(d)); return }
    if (!k) return
    getReport(k, d).then((r) => { setData(r); setError(''); try { sessionStorage.setItem(KEY, k) } catch { /* asks again next time */ } },
      (e: Error) => { setError(e.message); setData(null); setKey(''); try { sessionStorage.removeItem(KEY) } catch { /* nothing saved */ } })
  }, [])
  useEffect(() => { get(key, days) }, [key, days, get])
  useEffect(() => { const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex'; document.head.append(m); return () => m.remove() }, [])
  const open = (e: FormEvent) => { e.preventDefault(); setError(''); setKey(typed) }

  return (
    <Page title="Visitor stats" paper={data ? '#d9f04c' : '#fff'}>
      <main id="main">
        {!data ? (
          <section className="plain">
            <h1>Visitor stats</h1>
            <form className="keyform" onSubmit={open}>
              <label htmlFor="stats-key">Stats key</label>
              <div><input id="stats-key" type="password" autoComplete="current-password" value={typed} onChange={(e) => setTyped(e.target.value)} /><button className="btn">Open</button></div>
              {error ? <p role="alert">{error}</p> : key ? <p role="status">Checking</p> : <p>This page is only for whoever runs the site.</p>}
            </form>
          </section>
        ) : <Board r={data} days={days} setDays={setDays} csv={SAMPLE ? undefined : () => getCsv(key, days)} />}
      </main>
    </Page>
  )
}

function Board({ r, days, setDays, csv }: { r: Report; days: number; setDays: (d: number) => void; csv?: () => void }) {
  const games = useData<FlatGame[]>('games')
  const [at, setAt] = useState<number | null>(null)
  const all: Report['daily'] = []
  for (let d = new Date(`${r.from}T12:00`); ; d.setDate(d.getDate() + 1)) {
    const k = d.toLocaleDateString('en-CA')
    all.push(r.daily.find((x) => x.day === k) ?? { day: k, visitors: 0, visits: 0, views: 0 })
    if (k >= r.to || all.length > 370) break
  }
  const peak = Math.max(1, ...all.map((d) => d.visitors))
  const diff = (a: number, b: number) => (b ? `${a >= b ? 'up' : 'down'} ${Math.abs(Math.round((a / b - 1) * 100))}%` : 'no earlier data')
  const back = r.returning.find((x) => x.k === 1)?.n ?? 0, fresh = r.returning.find((x) => x.k === 0)?.n ?? 0
  const leagues = ORDER.map((id) => ({ id, n: r.pages.filter((p) => p.k === `/${id}` || p.k.startsWith(`/${id}/`)).reduce((t, p) => t + p.n, 0) })).filter((x) => x.n).sort((a, b) => b.n - a.n)
  const hot = Math.max(1, ...r.hours.map((h) => h.n))
  const weeks = [...new Set(r.cohorts.map((c) => c.w))].sort().slice(-6)
  const weekOf = (day: string, w: string) => Math.floor((new Date(`${day}T12:00`).getTime() - new Date(`${w}T12:00`).getTime()) / 6048e5)
  const cell = (w: string, i: number) => Math.max(0, ...r.cohorts.filter((c) => c.w === w && weekOf(c.day, w) === i).map((c) => c.n))
  const shown = at == null ? null : all[at]
  const figures: [string, string, string][] = [
    ['Daily visitors', whole(r.now.visitors), diff(r.now.visitors, r.before.visitors)],
    ['Visits', whole(r.now.visits), diff(r.now.visits, r.before.visits)],
    ['Pages opened', whole(r.now.views), diff(r.now.views, r.before.views)],
    ['Time per visit', mins(r.now.perVisit), diff(r.now.perVisit, r.before.perVisit)],
    ['Left after one page', r.bounce == null ? 'none yet' : share(r.bounce, 1), 'of visits'],
    ['Came back', share(back, back + fresh), `${whole(back)} returning, ${whole(fresh)} new`],
  ]
  return (
    <>
      <section className="stat-top">
        {SAMPLE && <p className="sample">Sample numbers. Real ones appear once the site is live.</p>}
        <div className="stat-head">
          <h1>{whole(r.people)} people{r.since && ` since ${shortDay(r.since)}`}</h1>
          <p><b>{r.live}</b> on the site right now</p>
        </div>
        <div className="bar">
          {[7, 30, 90, 365].map((d) => <button key={d} className={`btn${d === days ? '' : ' line'}`} aria-pressed={d === days} onClick={() => setDays(d)}>{d === 365 ? '1 year' : `${d} days`}</button>)}
          {csv && <button className="btn line" onClick={csv}>Download CSV</button>}
        </div>
        <div className="days" onPointerLeave={() => setAt(null)} role="img" aria-label={`Visitors per day, highest ${peak}`}>
          {all.map((d, i) => <i key={d.day} onPointerEnter={() => setAt(i)} className={at === i ? 'on' : ''}><b style={{ height: `${(d.visitors / peak) * 100}%` }} /></i>)}
        </div>
        <p className="days-x"><span>{shown ? shortDay(shown.day) : shortDay(r.from)}</span><strong>{shown ? `${whole(shown.visitors)} visitors, ${whole(shown.views)} pages` : `Best day ${whole(peak)} visitors`}</strong><span>{shortDay(r.to)}</span></p>
      </section>
      <section className="band white">
        <dl className="figs">{figures.map(([k, v, s]) => <div key={k}><dt>{k}</dt><dd>{v}</dd><dd>{s}</dd></div>)}</dl>
        <p className="note">The headline counts each browser once, ever. Daily visitors counts a person once per day, so someone who comes on three days counts three times.</p>
      </section>
      {leagues.length > 0 && (
        <section className="band" style={{ background: PAPER[leagues[0].id], '--paper': PAPER[leagues[0].id] } as React.CSSProperties}>
          <h2>What they come for</h2>
          <p className="sub">Each league as tall as its share of league page visitors.</p>
          <div className="stat-poster"><Poster key={days} label="Visitors by league" height={420} field={(n, p) => `${n} more ${n === 1 ? 'league shares' : 'leagues share'} the last ${share(p, 1)}`} slabs={leagues.map((l) => ({ key: l.id, name: TAB[l.id], p: l.n / leagues.reduce((t, x) => t + x.n, 0) }))} /></div>
        </section>
      )}
      <section className="band white">
        <h2>Pages</h2>
        <table>
          <thead><tr><th scope="col" className="l">Page</th><th scope="col">Visitors</th><th scope="col">Opened</th><th scope="col">Time on it</th><th scope="col" className="mv">Scrolled</th></tr></thead>
          <tbody>{r.pages.map((p) => <tr key={p.k}><th scope="row" className="l">{pageName(p.k)}</th><td className="big">{whole(p.n)}</td><td>{whole(p.views)}</td><td>{p.secs == null ? '' : mins(p.secs)}</td><td className="mv">{p.depth == null ? '' : `${p.depth}%`}</td></tr>)}</tbody>
        </table>
      </section>
      <section className="band stat-lists">
        <List title="Where they came from" rows={r.sources} />
        <List title="What they did" rows={r.actions.map((a) => ({ k: DO[a.k] ?? a.k, n: a.people }))} />
        <List title="Country" rows={r.countries.map((c) => ({ k: country(c.k), n: c.n }))} />
        <List title="Device" rows={r.devices} />
        <List title="Browser" rows={r.browsers} />
        <List title="Campaign links" rows={r.campaigns} none="Add ?utm_campaign=name to a link you post and it shows up here." />
      </section>
      <section className="band white stat-two">
        <div>
          <h2>Do they come back?</h2>
          <p className="sub">Of the people who first came in a week, the busiest day's count from them in each week after.</p>
          <div className="scroll"><table className="cohort">
            <thead><tr><th scope="col" className="l">First came</th>{weeks.map((_, i) => <th scope="col" key={i}>{i ? `+${i} wk` : 'That week'}</th>)}</tr></thead>
            <tbody>{weeks.map((w) => { const base = cell(w, 0); return <tr key={w}><th scope="row" className="l">{shortDay(w)}</th>{weeks.map((_, i) => { const n = cell(w, i); return <td key={i}>{!base || (!n && i) ? '' : i ? share(n, base) : whole(n)}</td> })}</tr> })}</tbody>
          </table></div>
        </div>
        <div>
          <h2>When they visit</h2>
          <p className="sub">Arizona time. Darker means busier.</p>
          <div className="heat" role="img" aria-label="Visits by day of week and hour">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => <div key={d}><span>{d}</span>{Array.from({ length: 24 }, (_, h) => { const n = r.hours.find((x) => x.dow === i && x.hour === h)?.n ?? 0; return <i key={h} title={`${d} ${h}:00, ${n} visits`} style={{ background: `rgb(0 0 0 / ${n ? 0.08 + 0.92 * (n / hot) : 0.03})` }} /> })}</div>)}
            <p><span>12 am</span><span>6 am</span><span>noon</span><span>6 pm</span></p>
          </div>
        </div>
      </section>
      <section className="band stat-two">
        <div>
          <h2>Is the site fast?</h2>
          <p className="sub">Three out of four real visits did at least this well{r.speed.n ? `, from ${whole(r.speed.n)} measured` : ''}.</p>
          <ul className="plainlist">
            <li>{r.speed.lcp == null ? 'No loading times yet' : `Main content showed in ${(r.speed.lcp / 1000).toFixed(1)}s, ${r.speed.lcp <= 2500 ? 'good' : r.speed.lcp <= 4000 ? 'needs work' : 'slow'} (good is under 2.5s)`}</li>
            <li>{r.speed.inp == null ? 'No tap times yet' : `Taps answered in ${Math.round(r.speed.inp)}ms, ${r.speed.inp <= 200 ? 'good' : 'needs work'} (good is under 200ms)`}</li>
            <li>{r.speed.cls == null ? 'No layout scores yet' : `Layout jump score ${r.speed.cls.toFixed(2)}, ${r.speed.cls <= 0.1 ? 'good' : 'needs work'} (good is under 0.10)`}</li>
          </ul>
        </div>
        <div>
          <h2>Errors</h2>
          {r.errors.length ? <ul className="plainlist">{r.errors.map((e) => <li key={e.k}>{e.k} <b>{e.n} times</b>, last {shortDay(e.last)}</li>)}</ul> : <p className="sub">None in this period.</p>}
          {!SAMPLE && r.crowd.length > 0 && <><h2 style={{ marginTop: 36 }}>Most picked games</h2><ul className="plainlist">{r.crowd.map((c) => { const g = games.data?.find((x) => x.id === c.k); return <li key={c.k}>{g ? `${g.a} ${c.a}, ${g.h} ${c.h}` : `Home ${c.h}, away ${c.a}`}{c.d ? `, draw ${c.d}` : ''}</li> })}</ul></>}
        </div>
      </section>
    </>
  )
}

function List({ title, rows, none = 'Nothing yet.' }: { title: string; rows: KN[]; none?: string }) {
  const top = Math.max(1, ...rows.map((r) => r.n))
  return (
    <div>
      <h3>{title}</h3>
      {rows.length ? <ul className="blist">{rows.slice(0, 7).map((r) => <li key={r.k}><span>{r.k}</span><b>{whole(r.n)}</b><i style={{ width: `${(r.n / top) * 100}%` }} /></li>)}</ul> : <p className="sub">{none}</p>}
    </div>
  )
}
