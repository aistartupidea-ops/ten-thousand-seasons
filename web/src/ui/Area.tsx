// A solid area chart: chance over the season, on the same black-on-paper terms as the poster.
import { useState } from 'react'
import { useWidth } from './Poster'
import { pct, shortDay } from '../lib/format'

export function Area({ values, dates, top, height = 120, label }: { values: number[]; dates: string[]; top: number; height?: number; label: string }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [at, setAt] = useState<number | null>(null)
  const x = (i: number) => (i / Math.max(values.length - 1, 1)) * w
  const y = (v: number) => height - (v / top) * (height - 6)
  const d = `M0,${height} ${values.map((v, i) => `L${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} L${w},${height}Z`
  const move = (cx: number, left: number) => setAt(Math.round(Math.min(Math.max((cx - left) / w, 0), 1) * (values.length - 1)))
  return (
    <figure className="area">
      <div ref={ref} style={{ height }} onPointerMove={(e) => move(e.clientX, e.currentTarget.getBoundingClientRect().left)} onPointerLeave={() => setAt(null)}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={`${label}: ${pct(values[0])} on ${shortDay(dates[0])}, ${pct(values.at(-1)!)} now`}>
            <path d={d} />
            <rect x="0" y={height - 2} width={w} height="2" />
            {at != null && <rect x={Math.min(x(at), w - 2)} y="0" width="2" height={height} className="area-cut" />}
          </svg>
        )}
      </div>
      <figcaption><span>{shortDay(dates[at ?? 0])}{at != null && ` ${pct(values[at])}`}</span>{at == null && <span>Now</span>}</figcaption>
    </figure>
  )
}
