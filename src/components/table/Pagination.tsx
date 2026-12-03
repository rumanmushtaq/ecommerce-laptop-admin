'use client'

import { clsx } from 'clsx'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export interface PaginationProps {
  page: number
  pageSize: number
  total: number
  onPageChange(page: number): void
  /** Shown before the numbers, e.g. "products" in "Showing 1–20 of 62 products". */
  noun?: string
  disabled?: boolean
}

/** Page numbers to show: always the first and last, the current page with one on each side, gaps as null. */
export function pageItems(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  const wanted = new Set([1, pages, page - 1, page, page + 1])
  if (page <= 3) [2, 3, 4].forEach((p) => wanted.add(p))
  if (page >= pages - 2) [pages - 3, pages - 2, pages - 1].forEach((p) => wanted.add(p))
  const sorted = [...wanted].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b)
  const out: (number | null)[] = []
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1]! > 1) out.push(null)
    out.push(p)
  })
  return out
}

/** Server-side paging controls: "Showing 21–40 of 62", previous / numbers / next. */
export function Pagination({ page, pageSize, total, onPageChange, noun, disabled = false }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  const button =
    'inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-2.5 text-sm tabular-nums transition-colors disabled:pointer-events-none disabled:opacity-40'

  return (
    <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
      <p className="text-[13px] text-mist" aria-live="polite">
        Showing {from}–{to} of {total}
        {noun ? ` ${noun}` : ''}
      </p>
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className={clsx(button, 'border-white/[0.08] bg-graphite text-ice hover:text-bone')}
            disabled={disabled || page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label="Previous page"
          >
            <ChevronLeft aria-hidden className="size-4" />
          </button>
          {pageItems(page, pages).map((p, i) =>
            p === null ? (
              <span key={`gap-${i}`} aria-hidden className="px-1 text-mist">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                className={clsx(
                  button,
                  p === page
                    ? 'border-ember/50 bg-ember/15 font-medium text-ember'
                    : 'border-white/[0.08] bg-graphite text-ice hover:text-bone',
                )}
                disabled={disabled && p !== page}
                aria-current={p === page ? 'page' : undefined}
                aria-label={`Page ${p}`}
                onClick={() => p !== page && onPageChange(p)}
              >
                {p}
              </button>
            ),
          )}
          <button
            type="button"
            className={clsx(button, 'border-white/[0.08] bg-graphite text-ice hover:text-bone')}
            disabled={disabled || page >= pages}
            onClick={() => onPageChange(page + 1)}
            aria-label="Next page"
          >
            <ChevronRight aria-hidden className="size-4" />
          </button>
        </nav>
      ) : null}
    </div>
  )
}
