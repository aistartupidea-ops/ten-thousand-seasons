import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useData, type FlatGame } from '../lib/data'
import { dayKey, dayName } from '../lib/format'
import { GOAL, ORDER, TAB } from '../lib/leagues'
import { settle } from '../lib/picks'
import { GameRow } from '../ui/Game'
import { Page, Trouble, Wait } from '../ui/Shell'

export function Games() {
  const { data, error } = useData<FlatGame[]>('games')
  const [q, setQ] = useSearchParams()
  const only = q.get('league') ?? ''
  const [more, setMore] = useState(false)
  useEffect(() => { if (data) settle(data) }, [data])
  const days = useMemo(() => {
    const m = new Map<string, FlatGame[]>()
    for (const g of data ?? []) { const k = dayKey(g.t); m.set(k, [...(m.get(k) ?? []), g]) }
    return m
  }, [data])
  const keys = [...days.keys()].sort(), today = dayKey(new Date().toISOString())
  const day = q.get('day') ?? keys.find((k) => k >= today) ?? keys.at(-1) ?? ''
  const at = keys.indexOf(day)
  const go = (k: string) => { q.set('day', k); setQ(q, { replace: true }); setMore(false) }
  const list = (days.get(day) ?? []).filter((g) => !only || g.l === only)
  const inDay = new Set((days.get(day) ?? []).map((g) => g.l))
  const shown = more || only ? list : list.slice(0, 40)
  const done = list.filter((g) => g.hs != null)
  const right = done.filter((g) => { const a = 1 - g.p - (g.dr ?? 0), d = g.dr ?? 0, m = g.p >= a && g.p >= d ? 1 : a >= d ? -1 : 0; return Math.sign(g.hs! - g.as!) === m }).length
  return (
    <Page title="Games" about="Win chances for every game in the next week across nine leagues, and how last week's forecasts did.">
      <main id="main" className="plain">
        <h1>{day ? dayName(day) : 'Games'}</h1>
        {error ? <Trouble what="The schedule" /> : !data ? <Wait what="the schedule" /> : (
          <>
            <div className="bar">
              <button className="btn line" disabled={at <= 0} onClick={() => go(keys[at - 1])}>Day before</button>
              <button className="btn line" disabled={at < 0 || at >= keys.length - 1} onClick={() => go(keys[at + 1])}>Day after</button>
              <label>League <select id="games-league" value={only} onChange={(e) => { if (e.target.value) q.set('league', e.target.value); else q.delete('league'); setQ(q, { replace: true }) }}>
                <option value="">All leagues</option>
                {ORDER.map((id) => <option key={id} value={id} disabled={!inDay.has(id)}>{TAB[id]}</option>)}
              </select></label>
            </div>
            <p className="sub">{done.length > 0 ? `The forecast was right on ${right} of ${done.length} finished games.` : 'Tap a team to make your pick. You can change it until the game starts.'}</p>
            {ORDER.filter((id) => shown.some((g) => g.l === id)).map((id) => (
              <section key={id} className="group"><h2>{TAB[id]}</h2><ul className="games two">{shown.filter((g) => g.l === id).map((g) => <GameRow key={g.id} g={g} words={{ first: GOAL[id][0] }} />)}</ul></section>
            ))}
            {shown.length < list.length && <button className="btn" onClick={() => setMore(true)}>Show {list.length - shown.length} more games</button>}
            {!list.length && <p className="wait">No {only ? TAB[only] : ''} games on this day.</p>}
            <p className="note">College basketball shows games with at least one top 15 team, or two top 60 teams.</p>
          </>
        )}
      </main>
    </Page>
  )
}
