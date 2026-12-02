'use client'

import { PRODUCT_STATUSES, type BrandDto, type CategoryNode } from '@/shared'
import { clsx } from 'clsx'
import { ChevronDown, Search, TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { STATUS_LABELS } from './StatusBadge'
import { SORT_OPTIONS, useProductListParams } from './useProductListParams'

const control =
  'h-10 w-full rounded-lg border border-white/10 bg-graphite text-sm text-bone outline-none transition-[border-color,box-shadow] hover:border-white/20 focus-visible:border-ember/70 focus-visible:shadow-[0_0_0_3px_rgba(255,122,26,0.18)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50'

function FilterSelect({
  id,
  label,
  value,
  onChange,
  disabled,
  children,
  className,
}: {
  id: string
  label: string
  value: string
  onChange(value: string): void
  disabled?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <div className={clsx('relative min-w-0', className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={clsx(control, 'appearance-none truncate pr-9 pl-3', value ? 'border-ember/40 text-bone' : 'text-ice')}
      >
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-mist" />
    </div>
  )
}

/** Search box (debounced into ?q=), filters and sort for the product list. Everything lives in the URL. */
export function ProductFilters({ categories, brands }: { categories: CategoryNode[]; brands: BrandDto[] }) {
  const { params, update, active } = useProductListParams()
  const [draft, setDraft] = useState(params.q ?? '')
  const pushed = useRef(params.q)

  // URL changed from outside (back button, "Clear filters"): show it in the box
  useEffect(() => {
    if (params.q !== pushed.current) {
      pushed.current = params.q
      setDraft(params.q ?? '')
    }
  }, [params.q])

  // Debounce typing into the URL
  useEffect(() => {
    const q = draft.trim() || undefined
    if (q === pushed.current) return
    const timer = setTimeout(() => {
      pushed.current = q
      update({ q })
    }, 300)
    return () => clearTimeout(timer)
  }, [draft, update])

  const category = categories.find((c) => c.id === params.categoryId)

  return (
    <div className="flex flex-col gap-3" role="search" aria-label="Filter products">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative w-full lg:max-w-sm">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-mist" />
          <label htmlFor="product-search" className="sr-only">
            Search products
          </label>
          <input
            id="product-search"
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Search name, brand or SKU"
            autoComplete="off"
            className={clsx(control, 'pr-10 pl-10 placeholder:text-mist/70 [&::-webkit-search-cancel-button]:hidden')}
          />
          {draft ? (
            <button
              type="button"
              onClick={() => setDraft('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-mist hover:bg-white/[0.06] hover:text-bone"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          ) : null}
        </div>
        <FilterSelect id="product-sort" label="Sort" value={params.sort ?? ''} onChange={(sort) => update({ sort })} className="lg:ml-auto lg:w-56">
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value} className="bg-graphite">
              {o.label}
            </option>
          ))}
        </FilterSelect>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center">
        <FilterSelect id="filter-status" label="Status" value={params.status ?? ''} onChange={(status) => update({ status })} className="lg:w-40">
          <option value="" className="bg-graphite">
            All statuses
          </option>
          {PRODUCT_STATUSES.map((s) => (
            <option key={s} value={s} className="bg-graphite">
              {STATUS_LABELS[s]}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          id="filter-category"
          label="Category"
          value={params.categoryId ?? ''}
          onChange={(categoryId) => update({ categoryId })}
          className="lg:w-44"
        >
          <option value="" className="bg-graphite">
            All categories
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id} className="bg-graphite">
              {c.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          id="filter-subcategory"
          label="Subcategory"
          value={params.subcategoryId ?? ''}
          onChange={(subcategoryId) => update({ subcategoryId })}
          disabled={!category}
          className="lg:w-44"
        >
          <option value="" className="bg-graphite">
            {category ? 'All subcategories' : 'Pick a category first'}
          </option>
          {category?.subcategories.map((s) => (
            <option key={s.id} value={s.id} className="bg-graphite">
              {s.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect id="filter-brand" label="Brand" value={params.brandId ?? ''} onChange={(brandId) => update({ brandId })} className="lg:w-40">
          <option value="" className="bg-graphite">
            All brands
          </option>
          {brands.map((b) => (
            <option key={b.id} value={b.id} className="bg-graphite">
              {b.name}
            </option>
          ))}
        </FilterSelect>
        <button
          type="button"
          aria-pressed={Boolean(params.lowStock)}
          onClick={() => update({ lowStock: !params.lowStock })}
          className={clsx(
            'inline-flex h-10 items-center justify-center gap-2 rounded-lg border px-3 text-sm transition-colors',
            params.lowStock ? 'border-volt/50 bg-volt/10 text-volt' : 'border-white/10 bg-graphite text-ice hover:border-white/20 hover:text-bone',
          )}
        >
          <TriangleAlert aria-hidden className="size-4" />
          Low stock
        </button>
        {active ? (
          <button
            type="button"
            onClick={() => {
              setDraft('')
              pushed.current = undefined
              update({ q: undefined, status: undefined, categoryId: undefined, subcategoryId: undefined, brandId: undefined, lowStock: undefined })
            }}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-sm text-mist transition-colors hover:bg-white/[0.05] hover:text-bone"
          >
            <X aria-hidden className="size-4" />
            Clear filters
          </button>
        ) : null}
      </div>
    </div>
  )
}
