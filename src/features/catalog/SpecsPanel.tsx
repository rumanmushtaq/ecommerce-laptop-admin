'use client'

import type { AttributeDto, CategoryNode } from '@/shared'
import { Check, Pencil, Plus, RefreshCw, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { AttributeDialog, TYPE_LABELS, type AttributeDialogState } from './AttributeDialog'
import { ConfirmDelete, Pill } from './ui'
import { useAttributes, useDeleteAttribute } from './useAttributes'

const MAX_CHIPS = 6

function OptionChips({ options }: { options: string[] }) {
  if (!options.length) return <span className="text-mist">—</span>
  const shown = options.slice(0, MAX_CHIPS)
  return (
    <span className="flex flex-wrap gap-1">
      {shown.map((o) => (
        <span key={o} className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-px text-[12px] text-ice">
          {o}
        </span>
      ))}
      {options.length > MAX_CHIPS ? <span className="px-1 text-[12px] text-mist">+{options.length - MAX_CHIPS} more</span> : null}
    </span>
  )
}

/** The specs (attributes) of one category: list, add, edit and delete. */
export function SpecsPanel({ category, canEdit }: { category: CategoryNode; canEdit: boolean }) {
  const attributes = useAttributes(category.id)
  const remove = useDeleteAttribute()
  const [dialog, setDialog] = useState<AttributeDialogState>({ mode: 'closed' })
  const [deleting, setDeleting] = useState<AttributeDto | null>(null)
  const items = attributes.data?.items ?? []

  return (
    <div
      id={`specs-${category.id}`}
      role="region"
      aria-label={`${category.name} specs`}
      className="border-t border-white/[0.06] bg-coal/40 px-4 py-4 sm:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[13px] font-medium text-ice">
          <SlidersHorizontal aria-hidden className="size-4 text-ember" />
          Specs for {category.name}
          <span className="text-mist">· {attributes.isPending ? '…' : items.length}</span>
        </p>
        {canEdit ? (
          <Button
            size="sm"
            variant="secondary"
            icon={<Plus aria-hidden className="size-3.5" />}
            onClick={() =>
              setDialog({
                mode: 'create',
                categoryId: category.id,
                categoryName: category.name,
                nextSortOrder: items.length ? Math.max(...items.map((a) => a.sortOrder)) + 1 : 0,
              })
            }
          >
            Add spec
          </Button>
        ) : null}
      </div>

      {attributes.isError && !attributes.data ? (
        <div role="alert" className="mt-3 flex items-center gap-3 text-sm text-ember-soft">
          {attributes.error.message}
          <Button size="sm" variant="secondary" icon={<RefreshCw aria-hidden className="size-3.5" />} onClick={() => void attributes.refetch()}>
            Retry
          </Button>
        </div>
      ) : attributes.isPending ? (
        <div aria-hidden className="mt-3 flex flex-col gap-2">
          {[0, 1].map((i) => (
            <span key={i} className="block h-9 animate-shimmer rounded-lg bg-white/[0.05]" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="mt-3 text-[13px] text-mist">
          No specs yet. {canEdit ? 'Add memory, storage, screen size… and products in this category get a field for each.' : null}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col divide-y divide-white/[0.05] overflow-hidden rounded-xl border border-white/[0.07] bg-graphite">
          {items.map((a) => (
            <li
              key={a.id}
              aria-label={`Spec ${a.name}`}
              className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-2 px-3.5 py-3 text-sm md:grid-cols-[minmax(140px,1.2fr)_110px_70px_minmax(160px,2fr)_90px_auto] md:items-center"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium text-bone">{a.name}</span>
                <span className="block truncate font-mono text-[12px] text-mist">{a.key}</span>
              </span>
              <span className="order-last col-span-2 flex flex-wrap items-center gap-2 md:order-none md:col-span-1">
                <Pill tone="grey">{TYPE_LABELS[a.type]}</Pill>
              </span>
              <span className="hidden text-[13px] text-ice md:block">{a.unit ?? <span className="text-mist">—</span>}</span>
              <span className="col-span-2 min-w-0 md:col-span-1">
                {a.type === 'SELECT' ? <OptionChips options={a.options} /> : <span className="hidden text-mist md:inline">—</span>}
              </span>
              <span className="hidden text-[13px] md:block">
                {a.filterable ? (
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <Check aria-hidden className="size-3.5" /> Filter
                  </span>
                ) : (
                  <span className="text-mist">No filter</span>
                )}
              </span>
              {canEdit ? (
                <span className="col-start-2 row-start-1 flex gap-1 md:col-start-auto md:row-start-auto">
                  <button
                    type="button"
                    onClick={() => setDialog({ mode: 'edit', attribute: a })}
                    aria-label={`Edit spec ${a.name}`}
                    className="grid size-8 place-items-center rounded-lg text-mist hover:bg-white/[0.06] hover:text-bone"
                  >
                    <Pencil aria-hidden className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(a)}
                    aria-label={`Delete spec ${a.name}`}
                    className="grid size-8 place-items-center rounded-lg text-mist hover:bg-plasma/10 hover:text-plasma"
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </button>
                </span>
              ) : (
                <span className="hidden md:block" />
              )}
            </li>
          ))}
        </ul>
      )}

      <AttributeDialog state={dialog} onClose={() => setDialog({ mode: 'closed' })} />
      <ConfirmDelete
        open={deleting != null}
        title={`Delete spec ${deleting?.name ?? ''}?`}
        body={
          deleting?.usedBy
            ? `${deleting.usedBy} ${deleting.usedBy === 1 ? 'product loses its' : 'products lose their'} “${deleting.name}” value. This can’t be undone.`
            : 'No product uses it yet.'
        }
        inUseMessage="This spec is still in use."
        onConfirm={() => remove.mutateAsync({ attribute: deleting! })}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}
