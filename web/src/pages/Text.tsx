import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Page } from '../ui/Shell'

const Doc = ({ title, h1, children }: { title: string; h1: string; children: ReactNode }) => (
  <Page title={title}><main id="main" className="plain doc"><h1>{h1}</h1>{children}</main></Page>
)

export function How() {
  return (
    <Doc title="How it works" h1="How to play a season 10,000 times">
      <p>Every team has a rating. When it wins, it takes points from the team it beat: more for an upset, more for a blowout. Between seasons, ratings slide partway back to average, because rosters change.</p>
      <p>The gap between two ratings, plus an edge for playing at home, gives each team's chance in a game. That part is an old and well tested idea called Elo, first built for chess.</p>
      <h2>Then we play it out</h2>
      <p>We take every game left on the schedule and roll the dice on each one, using those chances. Ratings keep moving inside each run, so a team that gets hot stays a bit hot. Then comes the league's real playoff format: seeds, byes, home ice, best of seven. That's one season.</p>
      <p>We do it 10,000 times and count. If the Bills win it all in 2,560 of them, their chance is 26%, and their name takes up 26% of the poster.</p>
      <h2>Ratings can be wrong</h2>
      <p>Each run nudges every rating up or down a little first, because nobody knows exactly how good a team is. How big a nudge was chosen on past seasons, so the ranges we print hold about as often as they should.</p>
      <h2>How the settings were picked</h2>
      <p>Each league has its own settings: how fast ratings move, how much home matters, how much carries over. They were chosen on seasons from the mid 2010s on, then tested once on the last full season. We publish that test, good or bad, on the <Link to="/record">track record</Link> page.</p>
      <h2>Between seasons</h2>
      <p>When a league is off, you'll see an early look at next season. It uses last season's schedule as a stand-in and knows nothing about signings or trades, so read it loosely.</p>
      <h2>Where scores come from</h2>
      <p>Public data projects on GitHub: nflverse, sportsdataverse, openfootball and FPL Core Insights. Forecasts rebuild several times a day.</p>
    </Doc>
  )
}

export function Privacy() {
  return (
    <Doc title="Privacy" h1="What we count, and what we don't">
      <p>We count visits so we know if anyone uses this. There are no cookies, no ads, no accounts, and no other company's trackers.</p>
      <h2>What gets saved</h2>
      <ul className="plainlist">
        <li>Which pages are opened, for how long, and how far down they're scrolled.</li>
        <li>Which site or link sent you, your country, and your type of device, browser and screen size.</li>
        <li>Which buttons get used, like playing a season or picking a team.</li>
        <li>How fast pages load, and any errors.</li>
      </ul>
      <h2>What doesn't</h2>
      <p>Your IP address is never stored. It's mixed with a secret that changes every day to make a code that counts you once, and the secret is deleted within two days. After that nobody, including us, can connect one day's visits to another's.</p>
      <p>Your browser remembers the date of your first visit, so we can tell new visitors from returning ones. We receive only the week, not who you are. Your picks also stay in your browser. We count how many people picked each team, without a name attached.</p>
      <h2>Opting out</h2>
      <p>Turn on Do Not Track or Global Privacy Control in your browser and nothing is sent at all. Clearing this site's data in your browser removes your picks and first visit date.</p>
      <p>Raw visit records are deleted after 13 months. The host, Cloudflare, may keep its own short technical logs to run the service.</p>
    </Doc>
  )
}

export function Terms() {
  return (
    <Doc title="Terms" h1="The short terms">
      <p>This site is free, and it's for fans.</p>
      <h2>Not betting advice</h2>
      <p>The numbers are estimates from a simple model, and they're often wrong. Don't use them to bet or to make any decision about money. We don't show betting lines, sell picks or link to sportsbooks.</p>
      <h2>No promises</h2>
      <p>Scores come from public sources that can be late or wrong. The site can change or go offline at any time.</p>
      <h2>Not connected to any league</h2>
      <p>This is an independent project. It isn't run or approved by any league, school or team. Names are used only to say who's playing.</p>
    </Doc>
  )
}

export function Lost() {
  return <Page title="Not found" paper="#ff7461"><main id="main" className="plain"><h1>No such page</h1><p className="sub">That address doesn't match a league or a team.</p><Link className="btn" to="/">Go to the forecasts</Link></main></Page>
}
