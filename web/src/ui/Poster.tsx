// The signature: each name is exactly as tall as its chance, so the stack always adds up to 100%.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import bearings from '../lib/bearings.json'
import { pct } from '../lib/format'

export type Slab = { key: string; name: string; p: number; to?: string; note?: string }

// Anybody's own measurements, in ems.
const CAP = 0.675, CAP_TOP = 0.1025, WIDTHS = [50, 100, 150]
const memo = new Map<string, number[]>()

function measure(name: string): number[] {
  const hit = memo.get(name)
  if (hit) return hit
  const el = document.createElement('span')
  el.className = 'slab-probe'
  el.textContent = name
  document.body.appendChild(el)
  const out = WIDTHS.map((w) => { el.style.fontVariationSettings = `"wdth" ${w}, "wght" 900`; return el.getBoundingClientRect().width / 200 })
  el.remove()
  if (document.fonts.check('900 20px "Anybody Variable"')) memo.set(name, out)
  return out
}

// Blank space the font leaves left and right of each capital at the three widths.
const side = (ch: string, w: number, right: 0 | 1) => {
  const b = (bearings as Record<string, number[]>)[ch.toUpperCase()]
  if (!b) return 0
  const i = w <= 100 ? 0 : 2, t = w <= 100 ? (w - 50) / 50 : (w - 100) / 50
  return b[i + right] + (b[i + 2 + right] - b[i + right]) * t
}

/** Pick a font size, a letter width and a stretch so capitals fill exactly h by (up to) w pixels. */
function fit(name: string, w: number, h: number) {
  const ems = measure(name), first = name[0], last = name[name.length - 1]
  const ink = WIDTHS.map((x, i) => ems[i] - side(first, x, 0) - side(last, x, 1))
  const size = h / CAP
  const done = (sz: number, wdth: number, sy: number) => ({ size: sz, wdth, sy, dx: -side(first, wdth, 0) * sz })
  if (ink[0] * size > w) return done(w / ink[0], 50, h / (CAP * (w / ink[0])))
  const want = w / size
  const wdth = want >= ink[2] ? 150 : want >= ink[1] ? 100 + (50 * (want - ink[1])) / (ink[2] - ink[1]) : 50 + (50 * (want - ink[0])) / (ink[1] - ink[0])
  return done(size, wdth, 1)
}

/** Height at which a single name fills the whole width at its widest letters. */
export function nameHeight(name: string, w: number, lo: number, hi: number) {
  const e = measure(name)[2] - side(name[0], 150, 0) - side(name[name.length - 1], 150, 1)
  return Math.min(Math.max((w / e) * CAP, lo), hi)
}

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    if (!ref.current) return
    setW(ref.current.clientWidth)
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

export function useFonts() {
  const [ok, set] = useState(() => document.fonts.check('900 20px "Anybody Variable"'))
  useEffect(() => {
    if (!ok) document.fonts.load('900 20px "Anybody Variable"', 'A').then(() => { memo.clear(); set(true) })
  }, [ok])
  return ok
}

/** Teams too unlikely to print: one line each, still as thick as their chance. */
function Rules({ ps, scale, room, width }: { ps: number[]; scale: number; room: number; width: number }) {
  const sum = ps.reduce((a, b) => a + b, 0)
  if (room < 4 || !sum) return null
  let y = 0
  const k = room / (sum * scale)
  const lines = ps.filter((p) => p > 0).map((p) => { const h = p * scale * k, top = y; y += h; return [top, Math.max(h * 0.62, 0.35)] })
  return (
    <svg width={width} height={room} viewBox={`0 0 ${width} ${room}`} aria-hidden="true">
      {lines.slice(0, 120).map(([t, h], i) => <rect key={i} x="0" y={t} width={width} height={h} />)}
    </svg>
  )
}

type Props = {
  slabs: Slab[]; height: number; label: string; min?: number; field?: (n: number, p: number) => string
  tally?: Record<string, number>; hit?: string | null; small?: boolean; most?: number; onOpen?: (key: string) => void
}

export function Poster({ slabs, height, label, min = 15, field, tally, hit, small, most = 99, onOpen }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const fonts = useFonts()
  const [grown, grow] = useState(false)
  useEffect(() => { const t = requestAnimationFrame(() => requestAnimationFrame(() => grow(true))); return () => cancelAnimationFrame(t) }, [])

  const gap = small ? 3 : width < 600 ? 4 : 6
  const total = slabs.reduce((t, s) => t + s.p, 0) || 1
  const show = slabs.filter((s, i) => i < most && (s.p / total) * height - gap >= min)
  const rest = slabs.length - show.length
  const restP = 1 - show.reduce((t, s) => t + s.p / total, 0)
  const col = small ? 0 : width < 600 ? 58 : 104
  const nameW = Math.max(width - col, 60)

  let y = 0
  const rows = show.map((s, i) => {
    const h = (s.p / total) * height, top = y
    y += h
    return { ...s, i, top, h: h - gap }
  })
  return (
    <div ref={ref} className={`poster${small ? ' small' : ''}`} style={{ height }} role="list" aria-label={label}>
      {width > 0 && rows.map((r) => {
        const f = fit(r.name, nameW, r.h)
        const start = grown ? 1 : (height / rows.length - gap) / r.h
        const inner = (
          <>
            <span className="slab-name" aria-hidden="true" style={{
              fontSize: f.size, fontVariationSettings: `"wdth" ${f.wdth.toFixed(1)}, "wght" 900`,
              transform: `translate(${f.dx.toFixed(2)}px, ${(-CAP_TOP * f.size * f.sy).toFixed(2)}px) scaleY(${f.sy.toFixed(4)})`, opacity: fonts ? 1 : 0,
            }}>{r.name}</span>
            {!small && (
              <span className="slab-pct" aria-hidden="true">
                <b>{pct(r.p)}</b>
                {tally?.[r.key] ? <i>{tally[r.key]}</i> : null}
              </span>
            )}
            <span className="sr">{r.name}, {pct(r.p)}{r.note ? `, ${r.note}` : ''}</span>
          </>
        )
        const style = { height: r.h, transform: `translateY(${grown ? r.top : (height / rows.length) * r.i}px) scaleY(${start})` }
        const cls = `slab${hit === r.key ? ' hit' : ''}`
        return (
          <div role="listitem" key={r.key} className={cls} style={style}>
            {r.to ? <Link to={r.to} onClick={() => onOpen?.(r.key)}>{inner}</Link> : <div className="slab-in">{inner}</div>}
          </div>
        )
      })}
      {rest > 0 && width > 0 && (
        <div role="listitem" className={`slab-field${hit === '*' ? ' hit' : ''}`} style={{ top: y, height: Math.max(height - y, 0) }}>
          {!small && <p>{field ? field(rest, restP) : `${rest} more teams share the last ${pct(restP)}`}</p>}
          <Rules ps={slabs.slice(show.length).map((s) => s.p / total)} scale={height} room={Math.max(height - y - (small ? 0 : 34), 0)} width={width} />
        </div>
      )}
    </div>
  )
}
