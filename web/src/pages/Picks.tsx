import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useData, type FlatGame } from '../lib/data'
import { pct, shortDay } from '../lib/format'
import { TAB } from '../lib/leagues'
import { forget, modelSide, settle, usePicks, winner } from '../lib/picks'
import { GameRow } from '../ui/Game'
import { Poster } from '../ui/Poster'
import { Page } from '../ui/Shell'

export function Picks() {
  const { data } = useData<FlatGame[]>('games')
  const picks = usePicks()
  const [sure, setSure] = useState(false)
  useEffect(() => { if (data) settle(data) }, [data])
  const all = Object.entries(picks).sort((a, b) => b[1].t.localeCompare(a[1].t))
  const done = all.filter(([, p]) => p.hs != null && p.as != null)
  const open = all.filter(([, p]) => p.hs == null).reverse()
  const you = done.filter(([, p]) => p.side === winner(p.hs!, p.as!)).length
  const us = done.filter(([, p]) => modelSide(p.p, p.dr) === winner(p.hs!, p.as!)).length
  const live = (id: string) => data?.find((g) => g.id === id)
  const name = (p: (typeof all)[number][1]) => (p.side === 'h' ? p.h : p.side === 'a' ? p.a : 'Draw')
  return (
    <Page title="Your picks" paper="#ffd52e" about="Pick winners against the forecast. No account needed.">
      <main id="main" className="plain">
        <h1>You against the forecast</h1>
        {!all.length ? (
          <>
            <p className="sub">Pick winners before games start, and this page keeps score against the forecast. No account needed. Your picks stay in this browser.</p>
            <Link className="btn" to="/games">Pick some games</Link>
          </>
        ) : (
          <>
            {done.length > 0 ? (
              <div className="duel">
                <Poster label="Games right" height={300} slabs={[{ key: 'you', name: 'You', p: you + 0.0001 }, { key: 'us', name: 'Forecast', p: us + 0.0001 }]} small />
                <p className="team-say">{you > us ? `You're ahead, ${you} right to ${us}` : you < us ? `The forecast leads, ${us} right to ${you}` : `All square at ${you} each`}, from {done.length} finished {done.length === 1 ? 'game' : 'games'}.</p>
              </div>
            ) : <p className="sub">Your score starts once your first game finishes. Come back within a week of each game so its result can be added.</p>}
            {open.length > 0 && <section className="group"><h2>Still to come</h2><ul className="games two">{open.map(([id, p]) => {
              const g = live(id)
              return g ? <GameRow key={id} g={g} league day /> : <li key={id} className="g"><p className="g-meta">{TAB[p.l]} {shortDay(p.t)}</p><p>{name(p)}, waiting on the result of {p.a} at {p.h}</p></li>
            })}</ul></section>}
            {done.length > 0 && (
              <section className="group"><h2>Finished</h2>
                <ul className="past">{done.map(([id, p]) => {
                  const ok = p.side === winner(p.hs!, p.as!)
                  return <li key={id}><b>{ok ? 'Right' : 'Wrong'}</b><span>You took {name(p)}. {p.a} {p.as}, {p.h} {p.hs}.</span><span className="when">{TAB[p.l]} {shortDay(p.t)}, forecast had {p.h} at {pct(p.p)}</span></li>
                })}</ul>
              </section>
            )}
            {sure ? <p>Clear every pick in this browser? <button className="textlink" onClick={() => { forget(); setSure(false) }}>Yes, clear them</button> or <button className="textlink" onClick={() => setSure(false)}>keep them</button></p>
              : <button className="textlink" onClick={() => setSure(true)}>Clear my picks</button>}
          </>
        )}
      </main>
    </Page>
  )
}
