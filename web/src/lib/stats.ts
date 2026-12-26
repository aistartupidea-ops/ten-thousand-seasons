export type KN = { k: string; n: number }
export type Totals = { visitors: number; visits: number; views: number; actions: number; errors: number; perVisit: number }
export type Report = {
  from: string; to: string; days: number; now: Totals; before: Totals; daily: { day: string; visitors: number; visits: number; views: number }[]
  live: number; people: number; since: string | null; bounce: number | null
  pages: (KN & { views: number; secs: number | null; depth: number | null })[]; sources: KN[]; campaigns: KN[]; countries: KN[]; devices: KN[]; browsers: KN[]; systems: KN[]
  returning: { k: number; n: number }[]; actions: (KN & { people: number })[]; hours: { dow: number; hour: number; n: number }[]
  cohorts: { w: string; day: string; n: number }[]; errors: (KN & { last: string })[]; crowd: { k: string; h: number; a: number; d: number; n: number }[]
  speed: { n: number; lcp: number | null; cls: number | null; inp: number | null }
}
const API = (import.meta.env.VITE_STATS_URL as string | undefined) ?? `${import.meta.env.BASE_URL}api`
export async function getReport(key: string, days: number): Promise<Report> {
  const r = await fetch(`${API}/stats?days=${days}`, { headers: { authorization: `Bearer ${key}` } })
  if (r.status === 401) throw new Error('That key is wrong.')
  if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw new Error("Stats aren't set up on this copy of the site yet. SETUP.md has the steps.")
  return r.json() as Promise<Report>
}
export async function getCsv(key: string, days: number) {
  const r = await fetch(`${API}/export?days=${days}`, { headers: { authorization: `Bearer ${key}` } })
  const url = URL.createObjectURL(await r.blob())
  Object.assign(document.createElement('a'), { href: url, download: `visits-${days}-days.csv` }).click()
  URL.revokeObjectURL(url)
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
/** Made-up numbers with a believable shape, for previewing the page before launch. */
export function sampleReport(days: number): Report {
  let s = 41
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const back = (n: number) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n); return d }
  const daily = Array.from({ length: days }, (_, i) => {
    const d = back(days - 1 - i), w = d.getDay(), v = Math.round((60 + (120 * (90 - days + i)) / 90) * (w === 0 ? 1.7 : w === 6 ? 1.35 : 1) * (0.8 + rnd() * 0.4))
    return { day: iso(d), visitors: v, visits: Math.round(v * 1.24), views: Math.round(v * 3.6) }
  })
  const v = daily.reduce((t, d) => t + d.visitors, 0), part = (xs: [string, number][]) => xs.map(([k, p]) => ({ k, n: Math.round(v * p) }))
  const tot = (f: number): Totals => ({ visitors: Math.round(v * f), visits: Math.round(v * 1.24 * f), views: Math.round(v * 3.6 * f), actions: Math.round(v * 1.9 * f), errors: 2, perVisit: 104 * (0.9 + f / 10) })
  const monday = (n: number) => { const d = back(n * 7); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d }
  return {
    from: daily[0].day, to: daily.at(-1)!.day, days, now: tot(1), before: tot(0.71), daily, live: 7, people: Math.round(v * 0.62), since: daily[0].day, bounce: 0.38,
    pages: part([['/', 0.71], ['/nfl', 0.42], ['/games', 0.33], ['/nba', 0.24], ['/cfb', 0.17], ['/epl', 0.13], ['/matchup', 0.12], ['/nfl/bills', 0.1], ['/nhl', 0.08], ['/record', 0.07], ['/mbb', 0.06], ['/picks', 0.06], ['/wnba', 0.03], ['/mlb', 0.03], ['/wbb', 0.02]])
      .map((p, i) => ({ ...p, views: Math.round(p.n * 1.3), secs: 74 - i * 3, depth: 71 - i * 2 })),
    sources: part([['Direct', 0.34], ['reddit.com', 0.27], ['google.com', 0.16], ['instagram.com', 0.11], ['t.co', 0.07], ['discord', 0.05]]), campaigns: part([['launch', 0.12], ['bills-fans', 0.06]]),
    countries: part([['US', 0.71], ['IN', 0.1], ['GB', 0.08], ['CA', 0.06], ['AU', 0.02], ['DE', 0.01]]), devices: part([['Phone', 0.68], ['Computer', 0.29], ['Tablet', 0.03]]),
    browsers: part([['Safari', 0.46], ['Chrome', 0.39], ['In-app', 0.08], ['Edge', 0.04], ['Firefox', 0.03]]), systems: part([['iOS', 0.52], ['Windows', 0.18], ['Android', 0.17], ['macOS', 0.12], ['Linux', 0.01]]),
    returning: [{ k: 0, n: Math.round(v * 0.62) }, { k: 1, n: Math.round(v * 0.38) }],
    actions: [{ k: 'play', n: v * 4, people: Math.round(v * 0.44) }, { k: 'pick', n: v, people: Math.round(v * 0.21) }, { k: 'sort', n: Math.round(v / 3), people: Math.round(v * 0.13) }, { k: 'matchup', n: Math.round(v / 4), people: Math.round(v * 0.11) }, { k: 'share', n: Math.round(v / 20), people: Math.round(v * 0.04) }],
    hours: Array.from({ length: 168 }, (_, i) => ({ dow: Math.floor(i / 24), hour: i % 24, n: Math.round((i % 24 < 7 ? 2 : i % 24 > 16 ? 30 : 13) * (i < 24 ? 2 : 1) * (0.6 + rnd() * 0.8)) })),
    cohorts: [5, 4, 3, 2, 1, 0].flatMap((w) => Array.from({ length: w + 1 }, (_, a) => { const d = monday(w); const day = new Date(d); day.setDate(d.getDate() + a * 7); return { w: iso(d), day: iso(day), n: Math.round(420 * [1, 0.31, 0.22, 0.18, 0.16, 0.15][a] * (0.9 + rnd() * 0.2)) } })),
    errors: [], crowd: [{ k: 'nfl-sample', h: 61, a: 29, d: 0, n: 90 }], speed: { n: Math.round(v / 2), lcp: 1640, cls: 0.02, inp: 96 },
  }
}
