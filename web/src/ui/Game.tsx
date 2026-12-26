import { Link } from 'react-router-dom'
import type { FlatGame, LeagueDoc } from '../lib/data'
import { pct, shortDay, split, timeOf, weekday } from '../lib/format'
import { says, TAB } from '../lib/leagues'
import { choose, modelSide, usePicks, winner, type Pick } from '../lib/picks'

/** Turn a league file's game into the self-contained shape the game row uses. */
export function flat(doc: LeagueDoc, g: LeagueDoc['games'][number] | LeagueDoc['recent'][number]): FlatGame {
  const h = doc.teams[g.h], a = doc.teams[g.a]
  return { ...g, l: doc.id, h: h.n, a: a.n, hk: h.k, ak: a.k } as FlatGame
}

/** The biggest thing this game changes, in words, or nothing if it barely matters. */
export function stake(g: FlatGame, final = 'win it all', first = 'make the playoffs'): { size: number; text: string } | null {
  const live = Math.sqrt(4 * g.p * (1 - g.p))            // a near-certain game changes little, however big the swing
  if (g.po && ['nfl', 'cfb', 'mbb', 'wbb'].includes(g.l)) return { size: 1.5 * live, text: 'Playoffs. The loser is out' }
  let best: { size: number; text: string } | null = null
  for (const [team, s] of [[g.h, g.sh], [g.a, g.sa]] as const) {
    if (!s) continue
    for (const [w, l, what, weight] of [[s[0], s[1], first, 1], [s[2], s[3], final, 2.2]] as const) {
      const size = (w - l) * weight * live
      if (w - l >= 0.03 && (!best || size > best.size)) best = { size, text: `${team} ${says(g.l, what)} ${pct(w)} of the time with a win, ${pct(l)} with a loss` }
    }
  }
  return best
}

export function GameRow({ g, league, day, words }: { g: FlatGame; league?: boolean; day?: boolean; words?: { first: string } }) {
  const picks = usePicks()
  const mine = picks[g.id]?.side
  const over = g.hs != null && g.as != null
  const started = Date.now() >= new Date(g.t).getTime()
  const soccer = g.l === 'epl', dr = g.dr ?? 0, away = 1 - g.p - dr
  const model = modelSide(g.p, dr), real = over ? winner(g.hs!, g.as!) : null
  const st = over || started ? null : stake(g, 'win it all', words?.first ?? 'make the playoffs')

  const say = split(g.p, dr)
  const side = (s: Pick['side'], name: string, score?: number) => {
    const body = <><span className="g-name">{s === 'h' && !soccer && !g.nt && <span className="g-at">at</span>}{name}</span><span className="g-num">{over ? (s === 'd' ? '' : score) : say[s]}</span></>
    const cls = `g-side g-${s}${mine === s ? ' mine' : ''}${real && real === s ? ' won' : ''}`
    if (over && s === 'd') return null
    return started || over
      ? <div key={s} className={cls}>{body}{mine === s && <span className="sr"> (your pick)</span>}</div>
      : <button key={s} type="button" className={cls} aria-pressed={mine === s} onClick={() => choose(g, s)}><span className="sr">Pick </span>{body}</button>
  }
  const A = side('a', g.a, g.as), H = side('h', g.h, g.hs), D = dr ? side('d', 'Draw') : null
  const order = soccer ? [H, D, A] : [A, H]
  const bar = soccer ? [['h', g.p], ['d', dr], ['a', away]] as const : [['a', away], ['h', g.p]] as const
  return (
    <li className={`g${over ? ' over' : ''}`}>
      <p className="g-meta">
        {league && <><Link to={`/${g.l}`}>{TAB[g.l]}</Link> </>}
        <span>{day && `${weekday(g.t)} ${shortDay(g.t)} `}{over ? 'Final' : started ? 'Started, result pending' : timeOf(g.t)}</span>
        {g.lb && <span> {g.lb}</span>}
        {!over && g.nt && <span> Neutral site</span>}
        {over && <b className="g-mark">Forecast {model === real ? 'right' : 'wrong'}: {model === 'd' ? 'a draw' : model === 'h' ? g.h : g.a} {pct(Math.max(g.p, away, dr))}</b>}
      </p>
      <div className={`g-sides${D ? ' three' : ''}`}>{order}</div>
      <div className="g-bar" aria-hidden="true">{bar.map(([s, p]) => <i key={s} className={s === model ? 'on' : ''} style={{ width: `${p * 100}%` }} />)}</div>
      {st && <p className="g-stake">{st.text}.</p>}
    </li>
  )
}
