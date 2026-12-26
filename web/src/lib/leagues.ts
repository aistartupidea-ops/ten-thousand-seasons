/** Each league is printed on its own paper. Ink is always black. */
export const PAPER: Record<string, string> = {
  nfl: '#ff9eb5', nba: '#ff8f3f', nhl: '#a3dcff', epl: '#8be28a', cfb: '#ffd52e',
  mbb: '#ff7461', wbb: '#6be0d0', mlb: '#74b1ff', wnba: '#d9f04c',
}
export const ORDER = ['nfl', 'nba', 'nhl', 'epl', 'cfb', 'mbb', 'wbb', 'mlb', 'wnba']
export const TAB: Record<string, string> = {
  nfl: 'NFL', nba: 'NBA', nhl: 'NHL', epl: 'Premier League', cfb: 'College football', mbb: "Men's college hoops",
  wbb: "Women's college hoops", mlb: 'MLB', wnba: 'WNBA',
}
/** How to say the first goal of a season, and the final one. */
export const GOAL: Record<string, [string, string]> = {
  nfl: ['make the playoffs', 'win the Super Bowl'], nba: ['make the playoffs', 'win the title'], nhl: ['make the playoffs', 'win the Stanley Cup'],
  epl: ['finish in the top four', 'win the league'], cfb: ['make the playoff', 'win the title'], mbb: ['make the tournament', 'win the title'],
  wbb: ['make the tournament', 'win the title'], mlb: ['make the playoffs', 'win the World Series'], wnba: ['make the playoffs', 'win the title'],
}

/** Teams with plural names win; schools win-s. Turns "win the title" into "wins the title" for college leagues. */
export const says = (league: string, phrase: string) => (['cfb', 'mbb', 'wbb'].includes(league) ? phrase.replace(/^\w+/, (v) => (v === 'finish' || v === 'do' ? `${v}es` : `${v}s`)) : phrase)
