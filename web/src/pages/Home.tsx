import { Link } from 'react-router-dom'
import { useData, type FlatGame, type Index, type LeagueDoc } from '../lib/data'
import { Hero } from '../ui/Hero'
import { GameRow, stake } from '../ui/Game'
import { Poster } from '../ui/Poster'
import { ORDER, Page, PAPER, TAB, Trouble, Wait } from '../ui/Shell'
import { pct, whole } from '../lib/format'
import { GOAL } from '../lib/leagues'

export function Home() {
  const index = useData<Index>('index')
  const lines = index.data?.leagues ?? []
  // Lead with the first league in the list that is well into its season.
  const lead = lines.find((l) => l.status !== 'early' && l.status !== 'over' && l.played / l.total > 0.3)?.id ?? (lines[0]?.id || null)
  const doc = useData<LeagueDoc>(lead)
  const games = useData<FlatGame[]>('games')
  const now = Date.now()
  const next = (games.data ?? []).filter((g) => g.hs == null && new Date(g.t).getTime() > now && new Date(g.t).getTime() < now + 3 * 864e5)
    .map((g) => ({ g, v: (stake(g)?.size ?? 0) * 100 + (g.q ?? 0) / 12 })).sort((a, b) => b.v - a.v)
  const seen: Record<string, number> = {}
  const picks = next.filter(({ g }) => (seen[g.l] = (seen[g.l] ?? 0) + 1) <= 2).slice(0, 8).map((x) => x.g).sort((a, b) => a.t.localeCompare(b.t))

  return (
    <Page paper={lead ? PAPER[lead] : PAPER.nfl}>
      <main id="main">
        {doc.data ? (
          <Hero doc={doc.data} title="We played every season 10,000 times."
            lead={<>This is who won {doc.data.prize}. Each name is as tall as that team's chance, so the whole stack adds up to 100%.</>} />
        ) : index.error || doc.error ? <Trouble what="The forecast" /> : <Wait what="the forecast" />}

        {picks.length > 0 && (
          <section className="band white">
            <h2>Games to watch</h2>
            <p className="sub">The next three days, picked by how much they change a season. Tap a team to make your own pick.</p>
            <ul className="games two">{picks.map((g) => <GameRow key={g.id} g={g} league day words={{ first: GOAL[g.l][0] }} />)}</ul>
            <Link className="btn line" to="/games">All games</Link>
          </section>
        )}

        <section className="wall" aria-label="Every league">
          {ORDER.filter((id) => id !== lead).map((id) => {
            const l = lines.find((x) => x.id === id)
            return l && (
              <Link key={id} to={`/${id}`} className="sheet" style={{ background: PAPER[id] }}>
                <h2>{TAB[id]}</h2>
                <p>{l.top[0].n} {pct(l.top[0].p)} to win {l.prize}{l.status === 'early' && ` in ${l.season}`}</p>
                <Poster small label={`${l.name} chances`} height={190} min={9}
                  slabs={[...l.top.map((t) => ({ key: t.k, name: t.n, p: t.p })), ...l.tail.map((p, i) => ({ key: `x${i}`, name: 'Other team', p }))]} most={6} />
              </Link>
            )
          })}
        </section>

        {lines.length > 0 && <Truth lines={lines} />}
      </main>
    </Page>
  )
}

export function Truth({ lines, more = true }: { lines: Index['leagues']; more?: boolean }) {
  const rows = lines.map((l) => ({ l, us: l.test.right / l.test.games, home: l.test.home / l.test.games })).sort((a, b) => b.us - a.us)
  const n = lines.reduce((t, l) => t + l.test.games, 0)
  return (
    <section className="band black">
      <h2>How often it's right</h2>
      <p className="sub">
        Settings were fixed, then tested once on a full season the model had never seen: {whole(n)} games. The notch is what you'd get by always picking the home team. Hockey is close to a coin flip, and we'd rather say so.
      </p>
      <ul className="truth">
        {rows.map(({ l, us, home }) => (
          <li key={l.id}>
            <span>{TAB[l.id]} <i>{l.test.season}</i></span>
            <span className="truth-bar"><b style={{ width: `${us * 100}%`, background: PAPER[l.id] }} /><em style={{ left: `${home * 100}%` }} /></span>
            <strong>{pct(us)}</strong>
          </li>
        ))}
      </ul>
      {more && <Link className="btn line" to="/record">See the full record</Link>}
    </section>
  )
}
