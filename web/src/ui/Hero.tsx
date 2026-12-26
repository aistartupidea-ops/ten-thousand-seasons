import type { ReactNode } from 'react'
import type { LeagueDoc } from '../lib/data'
import { Poster, useWidth } from './Poster'
import { PlayBox, usePlay } from './Play'
import { ago, pct, whole } from '../lib/format'

export function Hero({ doc, title, lead }: { doc: LeagueDoc; title: ReactNode; lead: ReactNode }) {
  const game = usePlay(doc)
  const [ref, w] = useWidth<HTMLDivElement>()
  const height = w < 600 ? 520 : Math.min(Math.max(w * 0.86, 560), 760)
  const champ = game.last ? doc.teams[game.last.champ] : null
  const total = height
  const shown = champ ? champ.s.at(-1)! * total - 6 >= 15 : false
  return (
    <section className="hero">
      <div className="hero-text">
        <h1>{title}</h1>
        <p className="hero-lead">{lead}</p>
      </div>
      <div className="hero-poster" ref={ref}>
        <Poster key={doc.id} label={`Chance of winning ${doc.prize}`} height={height} tally={game.tally}
          field={(n, p) => (champ && !shown ? `${champ.n}, one of ${n} long shots` : p < 0.0005 ? `The other ${n} teams are out of it` : `${n} more teams share the last ${pct(p)}`)}
          hit={champ ? (shown ? champ.k : '*') : null}
          slabs={doc.teams.map((t) => ({ key: t.k, name: t.n, p: t.s.at(-1)!, to: `/${doc.id}/${t.k}` }))} />
      </div>
      <div className="hero-side">
        <PlayBox doc={doc} game={game} />
        <p className="fresh">
          {doc.status === 'early'
            ? `An early look. The ${doc.season} schedule isn't out, so this replays last season's schedule. It doesn't know about trades or signings.`
            : `Based on ${whole(doc.played)} of ${whole(doc.total)} ${doc.status === 'playoffs' ? 'regular season games plus the postseason so far' : 'games played'}. Updated ${ago(doc.updated)}.`}
        </p>
      </div>
    </section>
  )
}
