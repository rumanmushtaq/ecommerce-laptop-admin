'use client'

import { clsx } from 'clsx'
import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Chart series colours, checked for colour-blind separation and contrast on the graphite card (dark). */
export const SERIES = {
  revenue: '#e8650c',
  profit: '#2f97d6',
} as const

/** Axis money: 123456700 paisa → "Rs 1.2M", 4500000 → "Rs 45k". */
export function formatCompactPKR(paisa: number): string {
  const rs = paisa / 100
  const abs = Math.abs(rs)
  const sign = rs < 0 ? '-' : ''
  if (abs >= 10_000_000) return `${sign}Rs ${(abs / 1_000_000).toFixed(0)}M`
  if (abs >= 1_000_000) return `${sign}Rs ${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (abs >= 1_000) return `${sign}Rs ${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1).replace(/\.0$/, '')}k`
  return `${sign}Rs ${Math.round(abs)}`
}

/** Round step for about `count` gridlines between min and max. */
function niceTicks(min: number, max: number, count = 4): number[] {
  const lo = Math.min(0, min)
  const hi = Math.max(0, max)
  if (hi === lo) return [0, 1]
  const raw = (hi - lo) / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag
  const ticks: number[] = []
  for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.001; v += step) ticks.push(Math.round(v))
  if (ticks[ticks.length - 1]! < hi) ticks.push(ticks[ticks.length - 1]! + step)
  return ticks
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry!.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

export interface BarDatum {
  key: string
  /** Short axis label */
  label: string
  values: number[]
  /** Tooltip body */
  tooltip: ReactNode
}

interface BarChartProps {
  data: BarDatum[]
  /** One colour per value in BarDatum.values */
  colors: readonly string[]
  height?: number
  /** Accessible summary of what the chart shows */
  label: string
  /** How many x labels to show at most */
  maxLabels?: number
}

const PAD = { top: 12, right: 8, bottom: 26, left: 64 }

/**
 * Bars per category (one or more series side by side), hand-drawn SVG: recessive grid, zero baseline,
 * rounded data ends, a hover/focus tooltip per category with a hit area the full column wide and tall.
 */
export function BarChart({ data, colors, height = 240, label, maxLabels = 12 }: BarChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const all = data.flatMap((d) => d.values)
  const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all))
  const lo = ticks[0]!
  const hi = ticks[ticks.length - 1]!
  const plotW = Math.max(0, width - PAD.left - PAD.right)
  const plotH = height - PAD.top - PAD.bottom
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo || 1)) * plotH
  const band = data.length ? plotW / data.length : 0
  const series = colors.length
  const groupW = Math.max(2, band * (data.length > 40 ? 0.8 : 0.66))
  const gap = series > 1 ? 2 : 0
  const barW = Math.max(1, (groupW - gap * (series - 1)) / series)
  const labelEvery = Math.max(1, Math.ceil(data.length / maxLabels))
  const radius = Math.min(4, barW / 2)

  const bar = (x: number, v: number, color: string, key: string) => {
    const top = y(Math.max(0, v))
    const bottom = y(Math.min(0, v))
    const h = Math.max(v === 0 ? 0 : 1, bottom - top)
    if (h === 0) return null
    const r = Math.min(radius, h)
    // Rounded at the data end only (top for positive bars, bottom for negative)
    const d =
      v >= 0
        ? `M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${top + h} Z`
        : `M${x},${top} V${top + h - r} Q${x},${top + h} ${x + r},${top + h} H${x + barW - r} Q${x + barW},${top + h} ${x + barW},${top + h - r} V${top} Z`
    return <path key={key} d={d} fill={color} />
  }

  const tip = active != null ? data[active] : undefined
  const tipX = active != null ? PAD.left + band * active + band / 2 : 0

  return (
    <div ref={ref} className="relative w-full" style={{ height }} onMouseLeave={() => setActive(null)}>
      {width > 0 ? (
        <svg width={width} height={height} role="img" aria-label={label} className="block overflow-visible">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.06)'} />
              <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-mist text-[11px] tabular-nums">
                {formatCompactPKR(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const x0 = PAD.left + band * i + (band - groupW) / 2
            return (
              <g key={d.key} opacity={active == null || active === i ? 1 : 0.45}>
                {d.values.map((v, s) => bar(x0 + s * (barW + gap), v, colors[s]!, `${d.key}-${s}`))}
                {i % labelEvery === 0 ? (
                  <text x={PAD.left + band * i + band / 2} y={height - 8} textAnchor="middle" className="fill-mist text-[11px]">
                    {d.label}
                  </text>
                ) : null}
              </g>
            )
          })}
          {/* Hit areas: the whole column, so thin bars are easy to hover */}
          {data.map((d, i) => (
            <rect
              key={`hit-${d.key}`}
              data-testid="chart-hit"
              x={PAD.left + band * i}
              y={PAD.top}
              width={band}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setActive(i)}
            />
          ))}
        </svg>
      ) : null}
      {tip ? (
        <div
          role="tooltip"
          className={clsx(
            'pointer-events-none absolute top-0 z-10 min-w-40 rounded-xl border border-white/10 bg-coal/95 px-3 py-2.5 text-[12.5px] shadow-[0_20px_40px_-12px_rgba(0,0,0,0.8)] backdrop-blur',
            tipX > width / 2 ? '-translate-x-[calc(100%+12px)]' : 'translate-x-3',
          )}
          style={{ left: tipX }}
        >
          {tip.tooltip}
        </div>
      ) : null}
    </div>
  )
}

/** Legend row: colour key + name (identity is never colour alone). */
export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul aria-label="Legend" className="flex flex-wrap items-center gap-4 text-[12.5px] text-ice">
      {items.map((i) => (
        <li key={i.label} className="inline-flex items-center gap-2">
          <span aria-hidden className="size-2.5 rounded-sm" style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  )
}
