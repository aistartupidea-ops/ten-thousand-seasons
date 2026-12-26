// "Play one season" pulls real simulated seasons out of the 10,000, one at a time.
import { useRef, useState } from 'react'
import type { LeagueDoc } from '../lib/data'
import { pct, whole } from '../lib/format'
import { says } from '../lib/leagues'
import { act } from '../lib/track'

export function usePlay(doc: LeagueDoc | undefined) {
  const [tally, setTally] = useState<Record<string, number>>({})
  const [last, setLast] = useState<{ champ: number; line: string } | null>(null)
  const [n, setN] = useState(0)
  const bag = useRef<LeagueDoc['samples']>([])
  const draw = () => {
    if (!bag.current.length) bag.current = [...doc!.samples].sort(() => Math.random() - 0.5)
    return bag.current.pop()!
  }
  const play = (times: number) => {
    if (!doc) return
    const next = { ...tally }
    let s = draw()
    for (let i = 0; i < times; i++) {
      if (i) s = draw()
      const k = doc.teams[s[0]].k
      next[k] = (next[k] ?? 0) + 1
    }
    const [c, ru, rec, id] = s
    setTally(next); setN(n + times)
    setLast({ champ: c, line: `Season ${whole(id)}. ${doc.teams[c].f} (${rec}) ${says(doc.id, 'win')} ${doc.prize}${ru >= 0 ? `, ${doc.id === 'epl' ? 'ahead of' : 'over'} ${doc.teams[ru].n}` : ''}.` })
    act('play', `${doc.id}|${times}`)
  }
  const reset = () => { setTally({}); setLast(null); setN(0) }
  return { tally, last, n, play, reset }
}

export function PlayBox({ doc, game }: { doc: LeagueDoc; game: ReturnType<typeof usePlay> }) {
  const lead = Object.entries(game.tally).sort((a, b) => b[1] - a[1])[0]
  const name = lead && doc.teams.find((t) => t.k === lead[0])
  return (
    <div className="play">
      <p className="play-line" aria-live="polite">
        {game.last ? game.last.line : 'A 20% chance sounds small until you watch it happen. Pull a season out of the pile and see who wins.'}
      </p>
      <div className="play-go">
        <button className="btn" onClick={() => game.play(1)}>Play one season</button>
        <button className="btn line" onClick={() => game.play(100)}>Play 100</button>
      </div>
      {game.n > 1 && name && (
        <p className="play-sum">
          {whole(game.n)} seasons played. {name.n} {says(doc.id, 'lead')} with {whole(lead[1])}, which is {pct(lead[1] / game.n)}. The forecast says {pct(name.s.at(-1)!)}.{' '}
          <button className="textlink" onClick={game.reset}>Start over</button>
        </p>
      )}
    </div>
  )
}
