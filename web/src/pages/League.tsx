import { useParams } from 'react-router-dom'
import { useData, type LeagueDoc } from '../lib/data'
import { Area } from '../ui/Area'
import { flat, GameRow, stake } from '../ui/Game'
import { Hero } from '../ui/Hero'
import { ORDER, Page, PAPER, Trouble, Wait } from '../ui/Shell'
import { Standings } from '../ui/Table'
import { Share } from '../ui/Share'
import { Lost } from './Text'
import { pct } from '../lib/format'
import { GOAL, says } from '../lib/leagues'

const ASK: Record<string, string> = {
  nfl: 'Who wins the Super Bowl?', nba: 'Who wins the NBA title?', nhl: 'Who wins the Stanley Cup?', epl: 'Who wins the Premier League?',
  cfb: 'Who wins the college football title?', mbb: "Who wins the men's NCAA title?", wbb: "Who wins the women's NCAA title?",
  mlb: 'Who wins the next World Series?', wnba: 'Who wins the next WNBA title?',
}

export function League() {
  const { league = '' } = useParams()
  const known = ORDER.includes(league)
  const { data: doc, error } = useData<LeagueDoc>(known ? league : null)
  if (!known) return <Lost />
  const top = doc?.teams[0]
  const games = doc ? doc.games.map((g) => flat(doc, g)) : []
  const live = games.filter((g) => new Date(g.t).getTime() > Date.now())
  const heavy = [...live].map((g) => ({ g, s: stake(g)?.size ?? 0, q: g.q ?? 0 })).sort((a, b) => b.s - a.s || b.q - a.q).slice(0, 8).map((x) => x.g).sort((a, b) => a.t.localeCompare(b.t))
  const movers = doc?.trend.length ? doc.teams.filter((t) => t.tt).slice(0, 6) : []
  const peak = Math.max(0.05, ...movers.flatMap((t) => t.tt!))
  return (
    <Page paper={PAPER[league]} title={doc ? `${doc.name} ${doc.season} forecast` : undefined}
      about={doc && top ? `${top.f} ${says(league, 'win')} ${doc.prize} in ${pct(top.s.at(-1)!)} of 10,000 simulated ${doc.season} seasons. Chances for all ${doc.teams.length} teams.` : undefined}>
      <main id="main">
        {error ? <Trouble what="This forecast" /> : !doc ? <Wait what="the forecast" /> : (
          <>
            <Hero doc={doc} title={ASK[league]}
              lead={<>{top!.f} {says(league, 'do')}, in {pct(top!.s.at(-1)!)} of our {doc.season} seasons. Taller name, better chance.{doc.status === 'early' && doc.champion && ` ${doc.champion.team} won it in ${doc.champion.season}.`}</>} />
            <section className="band white">
              <h2>{doc.status === 'playoffs' ? 'The playoff field' : 'How the season ends'}</h2>
              <p className="sub">
                {doc.status === 'playoffs' ? 'How often each team gets to the last rounds.' : `Projected ${doc.unit} with the range that held 8 times in 10. Tap a heading to sort, or a team for its whole season.`}
              </p>
              <Standings key={doc.id} doc={{ ...doc, teams: doc.status === 'playoffs' ? doc.teams.filter((t) => t.s[0] > 0) : doc.teams }} />
            </section>
            {movers.length > 0 && (
              <section className="band">
                <h2>How the race has moved</h2>
                <p className="sub">Chance to {GOAL[league][1]}, week by week, using only what was known at the time.</p>
                <div className="multi">
                  {movers.map((t) => (
                    <div key={t.k}><h3>{t.n} <span>{pct(t.s.at(-1)!)}</span></h3><Area values={t.tt!} dates={doc.trend} top={peak} label={t.n} /></div>
                  ))}
                </div>
              </section>
            )}
            {heavy.length > 0 && (
              <section className="band white">
                <h2>What's on the line next</h2>
                <p className="sub">Upcoming games that change the most. Tap a team to pick it.</p>
                <ul className="games two">{heavy.map((g) => <GameRow key={g.id} g={g} day words={{ first: GOAL[league][0] }} />)}</ul>
              </section>
            )}
            <section className="band last"><Share text={`${top!.f} ${says(league, 'win')} ${doc.prize} in ${pct(top!.s.at(-1)!)} of 10,000 simulated seasons.`} what={league} /></section>
          </>
        )}
      </main>
    </Page>
  )
}
