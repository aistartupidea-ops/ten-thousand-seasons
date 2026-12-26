import { Link, useParams } from 'react-router-dom'
import { useData, type LeagueDoc, type SchedRow } from '../lib/data'
import { Area } from '../ui/Area'
import { flat, GameRow } from '../ui/Game'
import { nameHeight, Poster, useFonts, useWidth } from '../ui/Poster'
import { Share } from '../ui/Share'
import { ORDER, Page, PAPER, TAB, Trouble, Wait } from '../ui/Shell'
import { Lost } from './Text'
import { pct, shortDay, whole } from '../lib/format'
import { GOAL, says } from '../lib/leagues'

export function Team() {
  const { league = '', team = '' } = useParams()
  const known = ORDER.includes(league)
  const { data: doc, error } = useData<LeagueDoc>(known ? league : null)
  const early = doc?.status === 'early'
  const sched = useData<SchedRow[]>(known && doc && !early ? `${league}-games` : null)
  if (!known) return <Lost />
  const i = doc ? doc.teams.findIndex((t) => t.k === team) : -1
  if (doc && i < 0) return <Lost />
  const t = doc?.teams[i]
  const title = t ? t.s.at(-1)! : 0
  const rows = (sched.data ?? []).filter((r) => r[1] === i || r[2] === i)
  const left = rows.filter((r) => r.length === 5), done = rows.filter((r) => r.length === 6)
  const nextGame = doc?.games.find((g) => (g.h === i || g.a === i) && new Date(g.t).getTime() > Date.now())
  const bars = t ? t.h.slice(2) : [], tallest = Math.max(...bars, 0.001)
  const reach = t && doc ? t.s.map((p, k) => ({ p, name: doc.stages[k] })) : []
  const out = t && t.s[0] === 0
  return (
    <Page paper={PAPER[league]} title={t ? `${t.f} ${doc!.season}` : undefined}
      about={t && doc ? `${t.f} ${says(league, 'win')} ${doc.prize} in ${whole(Math.round(title * doc.runs))} of ${whole(doc.runs)} simulated seasons. Projected ${doc.unit}, playoff chances and every remaining game.` : undefined}>
      <main id="main">
        {error ? <Trouble what="This team" /> : !doc || !t ? <Wait what="the team" /> : (
          <>
            <section className="team-top">
              <p className="crumb"><Link to={`/${league}`}>{TAB[league]}</Link> {t.d || t.c} {t.rec && <b>{t.rec}</b>}</p>
              <h1 className="sr">{t.f}</h1>
              <BigName key={t.k} name={t.n} full={t.f} />
              <p className="team-say">
                {out ? `${t.f} ${doc.college ? 'is' : 'are'} out of the running this season.` : `${t.f} ${says(league, GOAL[league][1])} in ${title < 0.0005 ? 'fewer than 5' : whole(Math.round(title * doc.runs))} of ${whole(doc.runs)} seasons.`}
              </p>
            </section>
            <section className="band team-grid">
              <div>
                <h2>How far they get</h2>
                <ul className="steps">
                  {reach.map((r) => <li key={r.name}><span>{r.name}</span><i style={{ width: `${Math.max(r.p * 100, 0.4)}%` }} /><b>{pct(r.p, true)}</b></li>)}
                  {t.down != null && <li><span>Relegated</span><i style={{ width: `${Math.max(t.down * 100, 0.4)}%` }} /><b>{pct(t.down, true)}</b></li>}
                </ul>
              </div>
              {doc.status !== 'playoffs' && (
                <div>
                  <h2>Final {doc.unit}</h2>
                  <p className="sub">{Math.round(t.w[0])} on average. Between {t.w[1]} and {t.w[2]} in 8 seasons out of 10.</p>
                  <div className="hist" role="img" aria-label={`Final ${doc.unit}: most often ${t.h[0] + bars.indexOf(tallest) * t.h[1]}`}>
                    {bars.map((b, k) => <i key={k} style={{ height: `${(b / tallest) * 100}%` }} title={`${t.h[0] + k * t.h[1]}${t.h[1] > 1 ? ` to ${t.h[0] + (k + 1) * t.h[1] - 1}` : ''} ${doc.unit}: ${pct(b)}`} />)}
                  </div>
                  <div className="hist-x"><span>{t.h[0]}</span><span>{t.h[0] + bars.length * t.h[1] - 1}</span></div>
                </div>
              )}
            </section>
            {nextGame && (
              <section className="band white">
                <h2>Next game</h2>
                <ul className="games"><GameRow g={flat(doc, nextGame)} day words={{ first: GOAL[league][0] }} /></ul>
              </section>
            )}
            {t.tt && (
              <section className="band">
                <h2>Their season so far</h2>
                <div className="multi pair">
                  <div><h3>To {GOAL[league][1]} <span>{pct(title)}</span></h3><Area values={t.tt} dates={doc.trend} top={Math.max(...t.tt, 0.05)} label={`Chance to ${GOAL[league][1]}`} /></div>
                  <div><h3>To {GOAL[league][0]} <span>{pct(t.s[0], true)}</span></h3><Area values={t.tm!} dates={doc.trend} top={1} label={`Chance to ${GOAL[league][0]}`} /></div>
                </div>
              </section>
            )}
            {rows.length > 0 && (
              <section className="band white">
                <h2>{left.length ? `${left.length} left to play` : 'The schedule'}</h2>
                <div className="sched">
                  {left.length > 0 && <Rows title="Coming up" rows={left} me={i} doc={doc} league={league} />}
                  {done.length > 0 && <Rows title="Played" rows={[...done].reverse()} me={i} doc={doc} league={league} />}
                </div>
              </section>
            )}
            <section className="band last"><Share text={`${t.f} ${says(league, GOAL[league][1])} in ${pct(title)} of 10,000 simulated seasons.`} what={`${league}/${team}`} /></section>
          </>
        )}
      </main>
    </Page>
  )
}

function BigName({ name, full }: { name: string; full: string }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  useFonts()
  return <div ref={ref}>{w > 0 && <Poster label={full} height={nameHeight(name, w, 90, 250) + 3} slabs={[{ key: 'n', name, p: 1 }]} small />}</div>
}

function Rows({ title, rows, me, doc, league }: { title: string; rows: SchedRow[]; me: number; doc: LeagueDoc; league: string }) {
  return (
    <div>
      <h3>{title}</h3>
      <ul>
        {rows.map((r, k) => {
          const home = r[1] === me, foe = doc.teams[home ? r[2] : r[1]]
          let end
          if (r.length === 6) {
            const [us, them] = home ? [r[4], r[5]] : [r[5], r[4]]
            end = <b>{us > them ? 'W' : us < them ? 'L' : 'D'} {us} to {them}</b>
          } else {
            const p = home ? r[4] : 1 - r[4] - (league === 'epl' ? drawAt(r[4], doc.draw) : 0)
            end = <span className="mini"><i style={{ width: `${p * 100}%` }} /><b>{pct(p)}</b></span>
          }
          return <li key={k}><span className="when">{shortDay(r[0])}</span><span>{r[3] ? 'vs' : home ? 'vs' : 'at'} {foe ? <Link to={`/${league}/${foe.k}`}>{foe.n}</Link> : 'a lower division team'}</span>{end}</li>
        })}
      </ul>
    </div>
  )
}
/** Recover the draw chance from a home win chance (win + draw / 2 is the expected score). */
function drawAt(win: number, d0: number) {
  let e = win
  for (let i = 0; i < 40; i++) e = win + Math.min(d0 * 4 * e * (1 - e), 2 * Math.min(e, 1 - e)) / 2
  return Math.max(0, 2 * (e - win))
}
