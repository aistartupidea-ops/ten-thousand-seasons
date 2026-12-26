import { Link } from 'react-router-dom'
import { useData, type Index } from '../lib/data'
import { pct, whole } from '../lib/format'
import { TAB } from '../lib/leagues'
import { Page, Trouble, Wait } from '../ui/Shell'
import { Truth } from './Home'

export function Record() {
  const { data, error } = useData<Index>('index')
  const ls = data?.leagues ?? []
  const bins = Array.from({ length: 10 }, (_, k) => ls.flatMap((l) => [l.test.bins?.[k], l.live?.bins?.[k]]).reduce<[number, number, number]>((t, b) => (b ? [t[0] + b[0], t[1] + b[1], t[2] + b[2]] : t), [0, 0, 0])).filter((b) => b[0] >= 50)
  const pub = Object.entries(data?.published ?? {}), pg = pub.reduce((t, [, v]) => t + v.games, 0), pr = pub.reduce((t, [, v]) => t + v.right, 0)
  const live = ls.filter((l) => l.live), lg = live.reduce((t, l) => t + l.live!.games, 0), lr = live.reduce((t, l) => t + l.live!.right, 0)
  const hold = ls.length ? ls.reduce((t, l) => t + l.ranges[1], 0) / ls.length : 0
  return (
    <Page title="Track record" about="How often the forecasts are right, league by league, and whether 70% really means 70%.">
      <main id="main">
        {error ? <Trouble what="The record" /> : !data ? <Wait what="the record" /> : (
          <>
            <section className="plain">
              <h1>When we say 70%, does it happen 70% of the time?</h1>
              <p className="sub">Close to it. Every favorite from the test season and this season, grouped by how confident the forecast was. If the black bar ends at the notch, the percentages are honest.</p>
              <ul className="calib">
                {bins.map((b) => (
                  <li key={b[2]}><span>Said {pct(b[2] / b[0])}</span><span className="calib-bar"><i style={{ width: `${(b[1] / b[0]) * 100}%` }} /><em style={{ left: `${(b[2] / b[0]) * 100}%` }} /></span><b>won {pct(b[1] / b[0])}</b><span className="when">{whole(b[0])} games</span></li>
                ))}
              </ul>
              <p className="note">Soccer isn't in this chart because it can end in a draw.</p>
            </section>
            <Truth lines={ls} more={false} />
            <section className="plain">
              <h2>This season so far</h2>
              <p className="sub">The same settings run forward through this season's {whole(lg)} finished games, each forecast using only earlier results. Right on {whole(lr)}, or {pct(lr / lg)}.</p>
              <table className="rec">
                <thead><tr><th scope="col" className="l">League</th><th scope="col">Games</th><th scope="col">Right</th><th scope="col">Home team</th></tr></thead>
                <tbody>{live.map((l) => <tr key={l.id}><th scope="row" className="l"><Link to={`/${l.id}`}>{TAB[l.id]}</Link></th><td>{whole(l.live!.games)}</td><td className="big">{pct(l.live!.right / l.live!.games)}</td><td>{pct(l.live!.home / l.live!.games)}</td></tr>)}</tbody>
              </table>
              <h2>Published forecasts</h2>
              <p className="sub">{pg ? `Since launch, ${whole(pr)} of ${whole(pg)} published forecasts were right (${pct(pr / pg)}).` : 'The site just launched, so nothing published here has been graded yet.'} From now on every forecast is saved with a timestamp before the game starts, in a file that only ever gets longer.</p>
              <h2>Season totals</h2>
              <p className="sub">Halfway through the test season, we gave every team a range that should hold 8 times in 10. It held {pct(hold)} of the time on average across leagues.</p>
              <h2>Where it falls short</h2>
              <ul className="plainlist">
                <li>It only knows schedules and scores. Injuries, trades, coaching changes and weather are invisible to it.</li>
                <li>Hockey and baseball games are close to coin flips. Expect a lot of misses there.</li>
                <li>Playoff ties are broken by win percentage and conference record, then at random. The real rules are longer.</li>
                <li>College fields are picked by a stand-in for the committees until the real bracket comes out.</li>
              </ul>
            </section>
          </>
        )}
      </main>
    </Page>
  )
}
