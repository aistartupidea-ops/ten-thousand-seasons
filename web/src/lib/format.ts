/** Chances from simulations are never shown as certain unless every run agreed. */
export function pct(p: number, sure = false): string {
  if (p <= 0) return sure ? '0%' : '<1%'
  if (p < 0.01) return '<1%'
  if (p >= 0.995 && p < 1) return '>99%'
  return `${Math.round(p * 100)}%`
}
/** Rounded chances for one game that always add up to 100%. */
export function split(home: number, draw: number): { h: string; d: string; a: string } {
  const h = Math.round(home * 100), d = Math.round(draw * 100), a = 100 - h - d
  const say = (whole: number, exact: number) => (exact < 0.01 ? '<1%' : exact > 0.99 ? '>99%' : `${whole}%`)
  return { h: say(h, home), d: say(d, draw), a: say(a, 1 - home - draw) }
}
export const whole = (n: number) => n.toLocaleString('en-US')
const D = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', o)
const dDay = D({ weekday: 'long', month: 'long', day: 'numeric' }), dShort = D({ month: 'short', day: 'numeric' })
const dTime = D({ hour: 'numeric', minute: '2-digit' }), dWeek = D({ weekday: 'short' })
export const timeOf = (t: string) => dTime.format(new Date(t))
export const shortDay = (t: string) => dShort.format(new Date(t.length === 10 ? `${t}T12:00` : t))
export const weekday = (t: string) => dWeek.format(new Date(t))
export const dayKey = (t: string) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export function dayName(key: string): string {
  const now = new Date(), diff = Math.round((new Date(`${key}T12:00`).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime()) / 864e5)
  return diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : dDay.format(new Date(`${key}T12:00`))
}
export function ago(t: string): string {
  const m = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 6e4))
  return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : m < 2880 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`
}
