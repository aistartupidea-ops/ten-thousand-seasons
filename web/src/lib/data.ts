import { useEffect, useState } from 'react'

export type Team = {
  k: string; n: string; f: string; c: string; d: string; rec: string; rt: number; rk: number
  w: [number, number, number]; s: number[]; h: number[]
  pts?: number; down?: number; ch?: [number, number]; tt?: number[]; tm?: number[]
}
export type Upcoming = {
  id: string; t: string; h: number; a: number; p: number; dr?: number; nt?: 1; lb?: string; po?: 1; q: number
  sh?: [number, number, number, number]; sa?: [number, number, number, number]
}
export type Recent = { id: string; t: string; h: number; a: number; p: number; dr?: number; hs: number; as: number }
export type Graded = { games: number; right: number; home: number; brier?: number; bins?: [number, number, number][] }
export type LeagueDoc = {
  id: string; name: string; short: string; prize: string; season: string; status: 'season' | 'playoffs' | 'early' | 'over'
  updated: string; data_to: string; played: number; total: number; runs: number; stages: string[]; split: string[]; divs: string[]
  college?: boolean; unit: "wins" | "points"; champion: { season: string; team: string } | null; teams: Team[]; trend: string[]
  games: Upcoming[]; recent: Recent[]; samples: [number, number, string, number][]
  test: Graded & { season: string }; live: Graded | null; ranges: [number, number]; home_edge: number; draw: number
}
export type LeagueLine = Pick<LeagueDoc, 'id' | 'name' | 'short' | 'prize' | 'season' | 'status' | 'played' | 'total' | 'data_to' | 'champion' | 'test' | 'live' | 'ranges' | 'stages'>
  & { top: { k: string; n: string; p: number }[]; n_teams: number; tail: number[] }
export type Index = { updated: string; runs: number; leagues: LeagueLine[]; published: Record<string, { games: number; right: number }> }
export type FlatGame = {
  id: string; t: string; l: string; h: string; a: string; hk: string; ak: string; p: number; dr?: number; nt?: 1; lb?: string; po?: 1
  q?: number; sh?: number[]; sa?: number[]; hs?: number; as?: number
}
/** date, home, away, neutral, then either the home chance or the two scores */
export type SchedRow = [string, number, number, number, number] | [string, number, number, number, number, number]

const BASE = (import.meta.env.VITE_DATA_BASE as string | undefined) ?? `${import.meta.env.BASE_URL}data`
const cache = new Map<string, Promise<unknown>>()
const ready = new Map<string, unknown>()

export function load<T>(name: string): Promise<T> {
  let p = cache.get(name)
  if (!p) {
    p = fetch(`${BASE}/${name}.json`).then((r) => {
      if (!r.ok) throw new Error(`${name} isn't available`)
      return r.json()
    })
    p.then((v) => ready.set(name, v), () => cache.delete(name))
    cache.set(name, p)
  }
  return p as Promise<T>
}

export function useData<T>(name: string | null): { data?: T; error?: Error } {
  const [state, set] = useState<{ name: string | null; data?: T; error?: Error }>({ name: null })
  useEffect(() => {
    if (!name) return
    let live = true
    load<T>(name).then((data) => live && set({ name, data }), (error: Error) => live && set({ name, error }))
    return () => { live = false }
  }, [name])
  if (name && ready.has(name)) return { data: ready.get(name) as T }
  return state.name === name ? state : {}
}
