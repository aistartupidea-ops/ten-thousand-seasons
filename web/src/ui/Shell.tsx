import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { NavLink, Link, useLocation } from 'react-router-dom'
import { ORDER, PAPER, TAB } from '../lib/leagues'
import { view } from '../lib/track'

const SITE = 'Ten Thousand Seasons'

/** Sets the paper colour, the tab title and the description for a page, and counts the view. */
export function Page({ paper = '#fff', title, about, children }: { paper?: string; title?: string; about?: string; children: ReactNode }) {
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = title ? `${title} | ${SITE}` : SITE
    if (about) document.querySelector('meta[name=description]')?.setAttribute('content', about)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', paper)
  }, [title, about, paper])
  useEffect(() => { view(pathname) }, [pathname])
  return <div className="page" style={{ '--paper': paper } as CSSProperties}><Header />{children}<Footer /></div>
}

function Header() {
  const strip = useRef<HTMLUListElement>(null)
  const { pathname } = useLocation()
  useEffect(() => {
    const on = strip.current?.querySelector<HTMLElement>('.active')
    if (on && strip.current) strip.current.scrollLeft = on.offsetLeft - 16
  }, [pathname])
  return (
    <header className="head">
      <a className="skip" href="#main">Skip to content</a>
      <div className="head-top">
        <Link to="/" className="mark">Ten Thousand Seasons</Link>
        <nav aria-label="Site">
          <NavLink to="/games">Games</NavLink>
          <NavLink to="/matchup">Matchup</NavLink>
          <NavLink to="/picks">Your picks</NavLink>
          <NavLink to="/record">Record</NavLink>
        </nav>
      </div>
      <nav aria-label="Leagues" className="tabs-wrap">
        <ul className="tabs" ref={strip}>
          {ORDER.map((id) => <li key={id}><NavLink to={`/${id}`}>{TAB[id]}</NavLink></li>)}
        </ul>
      </nav>
    </header>
  )
}

function Footer() {
  return (
    <footer className="foot">
      <p>Forecasts for fans. They are estimates and often wrong. Not betting advice.</p>
      <ul>
        <li><Link to="/how">How it works</Link></li>
        <li><Link to="/record">Track record</Link></li>
        <li><Link to="/privacy">Privacy</Link></li>
        <li><Link to="/terms">Terms</Link></li>
        {import.meta.env.VITE_STATS_SAMPLE === '1' && <li><Link to="/stats">Visitor stats (sample)</Link></li>}
      </ul>
    </footer>
  )
}

export const Wait = ({ what }: { what: string }) => <p className="wait" role="status">Loading {what}</p>
export const Trouble = ({ what }: { what: string }) => (
  <p className="wait" role="alert">{what} didn't load. Check your connection, then <button className="textlink" onClick={() => location.reload()}>try again</button>.</p>
)
export { ORDER, PAPER, TAB }
