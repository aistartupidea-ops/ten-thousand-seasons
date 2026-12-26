// Any two teams, any venue, one game or a series.
import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useData, type LeagueDoc } from '../lib/data'
import { pct } from '../lib/format'
import { ORDER, PAPER, says, TAB } from '../lib/leagues'
import { act } from '../lib/track'
import { Poster } from '../ui/Poster'
import { Page, Trouble, Wait } from '../ui/Shell'

const SERIES: Record<string, number[]> = { nba: [1, 7], nhl: [1, 7], mlb: [1, 5, 7], wnba: [1, 3, 5, 7] }
const PLAN: Record<number, number[]> = { 3: [1, 0, 1], 5: [1, 1, 0, 0, 1], 7: [1, 1, 0, 0, 1, 0, 1] }

function series(home: number, away: number, best: number) {
  const need = (best + 1) / 2, plan = PLAN[best]
  const go = (a: number, b: number): number => a === need ? 1 : b === need ? 0 : ((p) => p * go(a + 1, b) + (1 - p) * go(a, b + 1))(plan[a + b] ? home : away)
  return go(0, 0)
}

export function Matchup() {
  const [q, setQ] = useSearchParams()
  const league = ORDER.includes(q.get('league') ?? '') ? q.get('league')! : 'nfl'
  const { data: doc, error } = useData<LeagueDoc>(league)
  const teams = doc ? [...doc.teams].sort((a, b) => a.n.localeCompare(b.n)) : []
  const pickT = (k: string | null, other: number) => doc?.teams.find((t) => t.k === k) ?? doc?.teams[other]
  const a = pickT(q.get('a'), 0), b = pickT(q.get('b'), a === doc?.teams[1] ? 0 : 1)
  const where = q.get('at') ?? 'n', best = SERIES[league]?.includes(Number(q.get('best'))) ? Number(q.get('best')) : 1
  const set = (k: string, v: string) => { const n = new URLSearchParams(q); n.set(k, v); if (k === 'league') { n.delete('a'); n.delete('b'); n.delete('best') } setQ(n, { replace: true }) }
  const key = a && b ? `${league}|${a.k}|${b.k}` : ''
  useEffect(() => { if (key && q.get('a') && q.get('b')) act('matchup', key) }, [key]) // eslint-disable-line

  let pa = 0.5, draw = 0
  if (doc && a && b) {
    const one = (edge: number) => 1 / (1 + 10 ** (-(a.rt - b.rt + edge) / 400))
    const e = one(where === 'a' ? doc.home_edge : where === 'b' ? -doc.home_edge : 0)
    pa = e
    if (league === 'epl') { draw = Math.min(doc.draw * 4 * e * (1 - e), 2 * Math.min(e, 1 - e)); pa = e - draw / 2 }
    else if (best > 1) pa = where === 'n' ? series(one(0), one(0), best) : where === 'a' ? series(one(doc.home_edge), one(-doc.home_edge), best) : 1 - series(1 - one(-doc.home_edge), 1 - one(doc.home_edge), best)
  }
  const pb = 1 - pa - draw
  const slabs = a && b ? [{ key: 'a', name: a.n, p: pa }, ...(draw ? [{ key: 'd', name: 'Draw', p: draw }] : []), { key: 'b', name: b.n, p: pb }] : []
  return (
    <Page paper={PAPER[league]} title="Matchup" about="Pick any two teams and see who wins, at home, away or on neutral ground, in one game or a series.">
      <main id="main" className="match">
        <div className="match-form">
          <h1>Any two teams</h1>
          <label>League<select id="m-league" value={league} onChange={(e) => set('league', e.target.value)}>{ORDER.map((id) => <option key={id} value={id}>{TAB[id]}</option>)}</select></label>
          <label>First team<select id="m-a" value={a?.k ?? ''} onChange={(e) => set('a', e.target.value)}>{teams.map((t) => <option key={t.k} value={t.k} disabled={t === b}>{t.n}</option>)}</select></label>
          <label>Second team<select id="m-b" value={b?.k ?? ''} onChange={(e) => set('b', e.target.value)}>{teams.map((t) => <option key={t.k} value={t.k} disabled={t === a}>{t.n}</option>)}</select></label>
          <label>{best > 1 ? 'Home advantage' : 'Played at'}<select id="m-at" value={where} onChange={(e) => set('at', e.target.value)}><option value="n">Neutral site</option><option value="a">{a?.n ?? 'First team'}</option><option value="b">{b?.n ?? 'Second team'}</option></select></label>
          {SERIES[league] && <label>Length<select id="m-best" value={best} onChange={(e) => set('best', e.target.value)}>{SERIES[league].map((n) => <option key={n} value={n}>{n === 1 ? 'One game' : `Best of ${n}`}</option>)}</select></label>}
        </div>
        <div className="match-out">
          {error ? <Trouble what="This league" /> : !a || !b ? <Wait what="the teams" /> : (
            <>
              <Poster key={league} label="Chance to win" height={440} slabs={slabs} />
              <p className="match-say">{pa >= pb ? a.f : b.f} {says(league, 'win')}{best > 1 ? ' the series' : ''} {pct(Math.max(pa, pb))} of the time{draw ? `, with a draw ${pct(draw)} of the time` : ''}. Based on today's ratings, not on who is injured.</p>
            </>
          )}
        </div>
      </main>
    </Page>
  )
}
