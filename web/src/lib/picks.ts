// A visitor's own picks. Kept in their browser only; the crowd count gets the team, not who chose it.
import { useSyncExternalStore } from 'react'
import { act } from './track'
import type { FlatGame } from './data'

export type Pick = { side: 'h' | 'a' | 'd'; l: string; h: string; a: string; t: string; p: number; dr?: number; hs?: number; as?: number }
type Book = Record<string, Pick>
const KEY = 'tts.picks'
let book: Book = {}
try { book = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Book } catch { /* storage blocked: picks last for this visit */ }
const subs = new Set<() => void>()
function save(next: Book) {
  book = next
  try { localStorage.setItem(KEY, JSON.stringify(book)) } catch { /* same */ }
  subs.forEach((f) => f())
}
export const usePicks = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => book)

export function choose(g: FlatGame, side: Pick['side']) {
  if (Date.now() >= new Date(g.t).getTime()) return
  const next = { ...book }
  if (next[g.id]?.side === side) delete next[g.id]
  else {
    next[g.id] = { side, l: g.l, h: g.h, a: g.a, t: g.t, p: g.p, dr: g.dr }
    act('pick', `${g.id}|${side}`)
  }
  save(next)
}
/** Write final scores into picks as they come in, so they stay graded after the game leaves the feed. */
export function settle(games: FlatGame[]) {
  let changed = false
  const next = { ...book }
  for (const g of games) {
    const mine = next[g.id]
    if (mine && mine.hs == null && g.hs != null && g.as != null) { next[g.id] = { ...mine, hs: g.hs, as: g.as }; changed = true }
  }
  if (changed) save(next)
}
export const forget = () => save({})
export const winner = (hs: number, as: number): Pick['side'] => (hs > as ? 'h' : hs < as ? 'a' : 'd')
export function modelSide(p: number, dr = 0): Pick['side'] {
  const a = 1 - p - dr
  return p >= a && p >= dr ? 'h' : a >= dr ? 'a' : 'd'
}
