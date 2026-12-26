import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { LeagueDoc, Team } from '../lib/data'
import { pct } from '../lib/format'
import { act } from '../lib/track'

type Key = 'title' | 'make' | 'wins' | 'rating' | 'move' | 'down'
const get: Record<Key, (t: Team) => number> = {
  title: (t) => t.s.at(-1)! * 1e6 + t.s[0] * 1e3 + t.rt / 1e4, make: (t) => t.s[0] * 1e6 + t.w[0], wins: (t) => t.w[0],
  rating: (t) => t.rt, move: (t) => t.ch?.[0] ?? 0, down: (t) => t.down ?? 0,
}

export function Standings({ doc }: { doc: LeagueDoc }) {
  const [by, setBy] = useState<Key>('title')
  const [group, setGroup] = useState('')
  const [find, setFind] = useState('')
  const [all, setAll] = useState(false)
  const groups = useMemo(() => (doc.split.length ? doc.split : [...new Set(doc.teams.map((t) => t.c))].filter(Boolean).sort()), [doc])
  const lo = Math.min(...doc.teams.map((t) => t.w[1])), hi = Math.max(...doc.teams.map((t) => t.w[2])), span = Math.max(hi - lo, 1)
  const rows = doc.teams.filter((t) => (!group || t.c === group) && (!find || `${t.f} ${t.n}`.toLowerCase().includes(find.toLowerCase())))
    .sort((a, b) => get[by](b) - get[by](a))
  const cut = all || find || group ? rows : rows.slice(0, 40)
  const soccer = doc.id === 'epl', move = doc.teams.some((t) => t.ch)
  const late = doc.status === 'playoffs'
  const head = (k: Key, text: string, cls = '') => (
    <th scope="col" className={cls} aria-sort={by === k ? 'descending' : 'none'}>
      <button onClick={() => { setBy(k); act('sort', k) }}>{text}</button>
    </th>
  )
  return (
    <div className="stand">
      {doc.teams.length > 16 && (
        <div className="stand-tools">
          {groups.length > 1 && (
            <label>{doc.college ? 'Conference' : 'Show'}{' '}
              <select id="stand-group" value={group} onChange={(e) => setGroup(e.target.value)}>
                <option value="">All {doc.teams.length} teams</option>
                {groups.map((g) => <option key={g}>{g}</option>)}
              </select>
            </label>
          )}
          {doc.teams.length > 40 && <label>Find a team <input id="stand-find" type="search" value={find} onChange={(e) => setFind(e.target.value)} /></label>}
        </div>
      )}
      <table className={soccer ? 'six' : ''}>
        <caption className="sr">{doc.name} {doc.season} projections</caption>
        <thead>
          <tr>
            <th scope="col" className="l">Team</th>
            {late ? doc.stages.slice(-3, -1).map((s) => <th scope="col" key={s}>{s}</th>) : <>
              {head('wins', doc.unit === 'points' ? 'Points' : 'Wins', 'wins')}
              {head('make', soccer ? 'Top four' : doc.college ? 'Gets in' : 'Playoffs')}
            </>}
            {soccer && head('down', 'Down')}
            {head('title', 'Wins it all')}
            {move && head('move', '7 days', 'mv')}
          </tr>
        </thead>
        <tbody>
          {cut.map((t) => (
            <tr key={t.k}>
              <th scope="row" className="l">
                <Link to={`/${doc.id}/${t.k}`}>{t.n}</Link> <span className="rec">{t.rec}{t.pts != null && ` ${t.pts} pts`}</span>
              </th>
              {late ? t.s.slice(-3, -1).map((p, i) => <td key={i}>{pct(p, true)}</td>) : <><td className="wins">
                <span className="range" title={`8 times in 10, ${t.w[1]} to ${t.w[2]} ${doc.unit}`}>
                  <i style={{ left: `${((t.w[1] - lo) / span) * 100}%`, width: `${Math.max(((t.w[2] - t.w[1]) / span) * 100, 1.2)}%` }} />
                </span>
                <b>{Math.round(t.w[0])}</b><span className="sr"> likely {t.w[1]} to {t.w[2]}</span>
              </td>
              <td>{pct(t.s[0])}</td></>}
              {soccer && <td>{pct(t.down ?? 0)}</td>}
              <td className="big">{pct(t.s.at(-1)!, late)}</td>
              {move && <td className="mv">{Math.abs(t.ch?.[0] ?? 0) < 0.005 ? '' : `${t.ch![0] > 0 ? '+' : '-'}${Math.round(Math.abs(t.ch![0]) * 100)}`}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {cut.length < rows.length && <button className="btn line" onClick={() => setAll(true)}>Show all {rows.length} teams</button>}
      {!rows.length && <p>No team matches that.</p>}
    </div>
  )
}
