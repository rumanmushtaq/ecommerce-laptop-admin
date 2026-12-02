'use client'

import type { InventoryRow, Page } from '@/shared'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { clsx } from 'clsx'
import { Check, ChevronsUpDown, LoaderCircle, Search, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from 'react'
import { apiFetch } from '@/lib/api'

/** What the picker needs to show a chosen variant (an InventoryRow, or a purchase order item). */
export interface VariantSummary {
  variantId: string
  sku: string
  productName: string
  variantName: string
  stock?: number
  lowStockAt?: number
}

export interface VariantPickerProps {
  /** id of the input, so a <label htmlFor> can point at it */
  id?: string
  value: string
  /** Display data for `value` (needed when the value didn't come from this picker, e.g. a saved order) */
  selected?: VariantSummary | null
  onChange(row: InventoryRow | null): void
  onBlur?(): void
  inputRef?: Ref<HTMLInputElement>
  name?: string
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
  placeholder?: string
  /** Variants already used elsewhere (other rows of the same order): marked "Already added" */
  takenIds?: readonly string[]
  autoFocus?: boolean
}

const PAGE_SIZE = 20

const label = (v: VariantSummary) => `${v.sku} · ${v.productName} › ${v.variantName}`

function useDebounced<T>(value: T, ms: number) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), ms)
    return () => window.clearTimeout(t)
  }, [value, ms])
  return debounced
}

function StockPill({ stock, lowStockAt }: { stock: number; lowStockAt: number }) {
  const state = stock <= 0 ? 'out' : stock <= lowStockAt ? 'low' : 'ok'
  return (
    <span
      className={clsx(
        'inline-flex h-5 shrink-0 items-center rounded-full border px-2 text-[11px] font-medium tabular-nums',
        state === 'out' && 'border-plasma/30 bg-plasma/10 text-plasma',
        state === 'low' && 'border-volt/30 bg-volt/10 text-volt',
        state === 'ok' && 'border-white/10 bg-white/[0.04] text-ice',
      )}
    >
      {stock} in stock
    </span>
  )
}

/**
 * Searchable combobox over GET /inventory?q= (SKU, product, variant, stock).
 * Keyboard: type to search, ↑/↓ to move, Enter to choose, Escape to close, Home/End to jump.
 * ARIA 1.2 combobox pattern: the input owns a listbox through aria-controls / aria-activedescendant.
 */
export function VariantPicker({
  id: idProp,
  value,
  selected,
  onChange,
  onBlur,
  inputRef,
  name,
  invalid,
  describedBy,
  disabled,
  placeholder = 'Search SKU or product…',
  takenIds = [],
  autoFocus,
}: VariantPickerProps) {
  const autoId = useId()
  const id = idProp ?? autoId
  const listId = `${id}-listbox`
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)
  const term = useDebounced(text.trim(), 200)

  const results = useQuery({
    queryKey: ['inventory', 'search', term],
    queryFn: ({ signal }) =>
      apiFetch<Page<InventoryRow>>(
        `/inventory?${new URLSearchParams({ page: '1', pageSize: String(PAGE_SIZE), ...(term ? { q: term } : {}) })}`,
        { signal },
      ),
    enabled: open,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
  const items = results.data?.items ?? []
  const shownLabel = selected && selected.variantId === value ? label(selected) : ''

  // Keep the highlighted option in view while moving with the keyboard
  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const openList = () => {
    if (disabled) return
    setOpen(true)
    setActive(0)
  }

  const close = () => {
    setOpen(false)
    setText('')
  }

  const choose = (row: InventoryRow) => {
    onChange(row)
    close()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) return openList()
      setActive((i) => Math.min(i + 1, Math.max(items.length - 1, 0)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return openList()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Home' && open) {
      e.preventDefault()
      setActive(0)
    } else if (e.key === 'End' && open) {
      e.preventDefault()
      setActive(Math.max(items.length - 1, 0))
    } else if (e.key === 'Enter') {
      if (!open) return
      e.preventDefault()
      const row = items[active]
      if (row) choose(row)
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault()
        e.stopPropagation()
        close()
      }
    } else if (e.key === 'Tab') {
      if (open) close()
    }
  }

  const activeId = open && items[active] ? `${id}-opt-${items[active].variantId}` : undefined

  return (
    <div className="relative">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-mist" />
      <input
        id={id}
        ref={inputRef}
        name={name}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        data-autofocus={autoFocus || undefined}
        disabled={disabled}
        placeholder={shownLabel || placeholder}
        value={open ? text : shownLabel}
        onClick={() => (open ? undefined : openList())}
        onChange={(e) => {
          setText(e.target.value)
          setActive(0)
          if (!open) setOpen(true)
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          close()
          onBlur?.()
        }}
        className={clsx(
          'h-11 w-full truncate rounded-lg border bg-coal pr-16 pl-10 text-[15px] text-bone transition-[border-color,box-shadow] duration-150 outline-none',
          'placeholder:text-mist/60 focus-visible:border-ember/70 focus-visible:shadow-[0_0_0_3px_rgba(255,122,26,0.18)] focus-visible:outline-none',
          'disabled:cursor-not-allowed disabled:opacity-60',
          open && shownLabel && 'placeholder:text-ice/70',
          invalid ? 'border-plasma/60' : 'border-white/10 hover:border-white/20',
        )}
      />
      <span className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
        {results.isFetching && open ? <LoaderCircle aria-hidden className="size-4 animate-spin text-mist" /> : null}
        {value && !disabled ? (
          <button
            type="button"
            aria-label="Clear product"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChange(null)}
            className="grid size-7 place-items-center rounded-md text-mist hover:bg-white/[0.06] hover:text-bone"
          >
            <X aria-hidden className="size-3.5" />
          </button>
        ) : (
          <ChevronsUpDown aria-hidden className="mr-1.5 size-4 text-mist" />
        )}
      </span>

      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Product variants"
        hidden={!open}
        className="nx-scroll absolute inset-x-0 top-[calc(100%+6px)] z-40 max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-graphite p-1 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.85)]"
      >
        {open && results.isPending ? (
          <li role="presentation" className="px-3 py-3 text-sm text-mist">
            Searching…
          </li>
        ) : null}
        {open && results.isError ? (
          <li role="presentation" className="px-3 py-3 text-sm text-ember-soft">
            {results.error.message}
          </li>
        ) : null}
        {open && results.isSuccess && !items.length ? (
          <li role="presentation" className="px-3 py-3 text-sm text-mist">
            No variants match “{term}”.
          </li>
        ) : null}
        {open
          ? items.map((row, i) => {
              const taken = takenIds.includes(row.variantId) && row.variantId !== value
              const isSelected = row.variantId === value
              return (
                <li
                  key={row.variantId}
                  id={`${id}-opt-${row.variantId}`}
                  role="option"
                  aria-selected={isSelected}
                  data-index={i}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(row)}
                  className={clsx(
                    'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2',
                    i === active ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="font-mono text-[12px] text-ice">{row.sku}</span>
                      {taken ? (
                        <span className="rounded-full border border-volt/30 bg-volt/10 px-1.5 text-[10px] font-medium text-volt uppercase">
                          Already added
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block truncate text-sm">
                      <span className="text-bone">{row.productName}</span>
                      <span className="text-mist"> › </span>
                      <span className="text-ice">{row.variantName}</span>
                    </span>
                  </span>
                  <StockPill stock={row.stock} lowStockAt={row.lowStockAt} />
                  {isSelected ? <Check aria-hidden className="size-4 shrink-0 text-ember" /> : null}
                </li>
              )
            })
          : null}
        {open && results.data && results.data.total > items.length ? (
          <li role="presentation" className="px-3 pt-2 pb-1.5 text-[12px] text-mist">
            Showing {items.length} of {results.data.total}. Type more to narrow it down.
          </li>
        ) : null}
      </ul>
    </div>
  )
}
