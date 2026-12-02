'use client'

import type { STOCK_MOVEMENT_TYPES } from '@/shared'
import { clsx } from 'clsx'
import { ChevronDown, Search, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

export type StockState = 'out' | 'low' | 'ok'

export const stockState = (stock: number, lowStockAt: number): StockState =>
  stock <= 0 ? 'out' : stock <= lowStockAt ? 'low' : 'ok'

const STOCK_TONES: Record<StockState, { dot: string; text: string; label: string }> = {
  out: { dot: 'bg-plasma shadow-[0_0_0_3px_rgba(255,77,31,0.18)]', text: 'text-plasma', label: 'Out of stock' },
  low: { dot: 'bg-volt shadow-[0_0_0_3px_rgba(245,158,11,0.18)]', text: 'text-volt', label: 'Low stock' },
  ok: { dot: 'bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.15)]', text: 'text-bone', label: 'In stock' },
}

/** Stock count with a coloured dot: red = out, amber = at or below the alert level, green = fine. */
export function StockLevel({ stock, lowStockAt, className }: { stock: number; lowStockAt: number; className?: string }) {
  const state = stockState(stock, lowStockAt)
  const tone = STOCK_TONES[state]
  return (
    <span className={clsx('inline-flex items-center gap-2', className)} data-stock-state={state}>
      <span aria-hidden className={clsx('size-2 shrink-0 rounded-full', tone.dot)} />
      <span className={clsx('font-semibold tabular-nums', tone.text)}>{stock}</span>
      <span className="sr-only">({tone.label})</span>
      {state !== 'ok' ? (
        <span
          aria-hidden
          className={clsx(
            'hidden rounded-full border px-1.5 py-px text-[10px] font-medium tracking-wide uppercase lg:inline',
            state === 'out' ? 'border-plasma/30 bg-plasma/10 text-plasma' : 'border-volt/30 bg-volt/10 text-volt',
          )}
        >
          {state === 'out' ? 'Out' : 'Low'}
        </span>
      ) : null}
    </span>
  )
}

type MovementType = (typeof STOCK_MOVEMENT_TYPES)[number]

const MOVEMENT_LABELS: Record<MovementType, { label: string; tone: string }> = {
  PURCHASE: { label: 'Purchase', tone: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300' },
  SALE: { label: 'Sale', tone: 'border-ember/30 bg-ember/10 text-ember' },
  ADJUSTMENT: { label: 'Adjustment', tone: 'border-white/15 bg-white/[0.05] text-ice' },
  RETURN: { label: 'Return', tone: 'border-peach/25 bg-peach/10 text-peach' },
  CANCEL_RESTOCK: { label: 'Cancel restock', tone: 'border-volt/25 bg-volt/10 text-volt' },
}

export function MovementBadge({ type }: { type: MovementType }) {
  const m = MOVEMENT_LABELS[type] ?? { label: type, tone: 'border-white/15 text-ice' }
  return (
    <span className={clsx('inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-medium', m.tone)}>
      {m.label}
    </span>
  )
}

/** Signed quantity: "+5" green, "−2" red. */
export function SignedQty({ value, className }: { value: number; className?: string }) {
  return (
    <span
      className={clsx(
        'font-semibold tabular-nums',
        value > 0 ? 'text-emerald-300' : value < 0 ? 'text-plasma' : 'text-mist',
        className,
      )}
    >
      {value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0'}
    </span>
  )
}

export function SummaryCard({
  label,
  value,
  hint,
  icon,
  tone = 'neutral',
  loading,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon: ReactNode
  tone?: 'neutral' | 'warn' | 'danger'
  loading?: boolean
}) {
  return (
    <div className="relative min-w-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-graphite px-3.5 py-3 sm:px-5 sm:py-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[10.5px] leading-tight font-medium tracking-wide text-mist uppercase sm:text-[12px]">{label}</p>
        <span
          aria-hidden
          className={clsx(
            'hidden size-8 shrink-0 place-items-center rounded-lg border sm:grid',
            tone === 'danger' && 'border-plasma/30 bg-plasma/10 text-plasma',
            tone === 'warn' && 'border-volt/30 bg-volt/10 text-volt',
            tone === 'neutral' && 'border-ember/30 bg-ember/10 text-ember',
          )}
        >
          {icon}
        </span>
      </div>
      <p className="mt-2 text-[22px] leading-none font-semibold tracking-tight tabular-nums sm:text-[28px]">
        {loading ? <span className="inline-block h-7 w-16 animate-shimmer rounded-md bg-white/[0.07] align-middle" /> : value}
      </p>
      {hint ? <p className="mt-2 hidden text-[12px] text-mist sm:block">{hint}</p> : null}
    </div>
  )
}

/**
 * Search box for server-searched tables. Keeps its own text while typing and reports it
 * (trimmed) after a short pause, so each keystroke doesn't hit the API.
 */
export function SearchInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  className,
}: {
  id: string
  label: string
  value: string
  onChange(value: string): void
  placeholder?: string
  className?: string
}) {
  const [text, setText] = useState(value)
  // The URL changed from elsewhere (back button, filter reset): show it
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setLastValue(value)
    if (value !== text.trim()) setText(value)
  }

  useEffect(() => {
    const next = text.trim()
    if (next === value) return
    const t = window.setTimeout(() => onChange(next), 300)
    return () => window.clearTimeout(t)
  }, [text, value, onChange])

  return (
    <div className={clsx('relative w-full', className)}>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-mist" />
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onChange(text.trim())
        }}
        placeholder={placeholder}
        autoComplete="off"
        className="h-10 w-full rounded-lg border border-white/10 bg-graphite pr-10 pl-10 text-sm text-bone placeholder:text-mist/70 outline-none transition-[border-color,box-shadow] hover:border-white/20 focus-visible:border-ember/70 focus-visible:shadow-[0_0_0_3px_rgba(255,122,26,0.18)] focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {text ? (
        <button
          type="button"
          onClick={() => {
            setText('')
            onChange('')
          }}
          aria-label="Clear search"
          className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-mist hover:bg-white/[0.06] hover:text-bone"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      ) : null}
    </div>
  )
}

/** Native select styled like the filter bar (not a form field: filters live in the URL). */
export function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
  allLabel,
  className,
}: {
  id: string
  label: string
  value: string
  onChange(value: string): void
  options: readonly { value: string; label: string }[]
  allLabel: string
  className?: string
}) {
  return (
    <div className={clsx('relative', className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full appearance-none rounded-lg border border-white/10 bg-graphite pr-9 pl-3.5 text-sm text-bone outline-none transition-[border-color,box-shadow] hover:border-white/20 focus-visible:border-ember/70 focus-visible:shadow-[0_0_0_3px_rgba(255,122,26,0.18)] focus-visible:outline-none"
      >
        <option value="" className="bg-graphite">
          {allLabel}
        </option>
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-graphite">
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-mist" />
    </div>
  )
}

/** Small "Load more" / retry row under lists and drawers. */
export function ListError({ message, onRetry }: { message: string; onRetry(): void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-ember-soft">
      <span>{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex h-8 items-center rounded-lg border border-white/10 bg-white/[0.04] px-3 text-[13px] font-medium text-bone hover:bg-white/[0.08]"
      >
        Retry
      </button>
    </div>
  )
}
