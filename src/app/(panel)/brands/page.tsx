'use client'

import type { BrandDto } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { Plus, RefreshCw, Search, Tags, X } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { VirtualTable } from '@/components/table/VirtualTable'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { BrandDialog, type BrandDialogState } from '@/features/catalog/BrandDialog'
import { ConfirmDelete, Thumb } from '@/features/catalog/ui'
import { useBrands, useDeleteBrand } from '@/features/catalog/useBrands'
import { useCatalogPermissions } from '@/features/catalog/usePermissions'
import { isApiError } from '@/lib/api'

const col = createColumnHelper<BrandDto>()

const columns = [
  col.display({
    id: 'logo',
    header: 'Logo',
    meta: { width: '76px', label: 'Logo' },
    cell: (info) => <Thumb url={info.row.original.logo?.url} alt={`${info.row.original.name} logo`} size={40} />,
  }),
  col.accessor('name', {
    header: 'Name',
    meta: { width: 'minmax(160px, 1.4fr)' },
    cell: (info) => <span className="font-medium text-bone">{info.getValue()}</span>,
  }),
  col.accessor('slug', {
    header: 'Slug',
    meta: { width: 'minmax(140px, 1fr)' },
    cell: (info) => <span className="font-mono text-[13px] text-mist">{info.getValue()}</span>,
  }),
  col.accessor('productCount', {
    header: 'Products',
    meta: { width: '120px', align: 'right' },
    enableGlobalFilter: false,
    cell: (info) => <span className="tabular-nums text-ice">{info.getValue()}</span>,
  }),
]

export default function BrandsPage() {
  const { me, canView, canEdit } = useCatalogPermissions()
  const brands = useBrands(canView)
  const remove = useDeleteBrand()
  const [search, setSearch] = useState('')
  const query = useDeferredValue(search.trim())
  const [dialog, setDialog] = useState<BrandDialogState>({ mode: 'closed' })
  const [deleting, setDeleting] = useState<BrandDto | null>(null)

  if (!me) return null
  if (!canView || (isApiError(brands.error) && brands.error.status === 403)) return <ForbiddenView />
  const items = brands.data?.items ?? []

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <PageHeader
        eyebrow="Catalog"
        title="Brands"
        description={brands.data ? `${items.length} ${items.length === 1 ? 'brand' : 'brands'}` : 'Makers and their logos.'}
        actions={
          canEdit ? (
            <Button icon={<Plus aria-hidden className="size-4" />} onClick={() => setDialog({ mode: 'create' })}>
              New brand
            </Button>
          ) : null
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-sm">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-mist" />
          <label htmlFor="brand-search" className="sr-only">
            Search brands
          </label>
          <input
            id="brand-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search brands"
            autoComplete="off"
            className="h-10 w-full rounded-lg border border-white/10 bg-graphite pr-10 pl-10 text-sm text-bone outline-none placeholder:text-mist/70 hover:border-white/20 focus-visible:border-ember/70 focus-visible:shadow-[0_0_0_3px_rgba(255,122,26,0.18)] focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-mist hover:bg-white/[0.06] hover:text-bone"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          ) : null}
        </div>
        {brands.isError && !brands.data ? (
          <div role="alert" className="flex items-center gap-3 text-sm text-ember-soft">
            <span>{brands.error.message}</span>
            <Button size="sm" variant="secondary" icon={<RefreshCw aria-hidden className="size-3.5" />} onClick={() => void brands.refetch()}>
              Retry
            </Button>
          </div>
        ) : null}
      </div>

      <VirtualTable
        caption="Brands"
        columns={columns}
        data={items}
        loading={brands.isPending}
        fetching={brands.isFetching}
        globalFilter={query}
        getRowId={(b) => b.id}
        onRowClick={canEdit ? (brand) => setDialog({ mode: 'edit', brand }) : undefined}
        rowLabel={(b) => `Edit ${b.name}`}
        initialSorting={[{ id: 'name', desc: false }]}
        rowHeight={60}
        minWidth={520}
        height="calc(100dvh - 300px)"
        emptyState={
          <>
            <Tags aria-hidden className="size-7 text-mist" />
            <p className="mt-3 text-sm font-medium">No brands yet</p>
            <p className="mt-1 text-[13px] text-mist">{canEdit ? 'Add Apple, Lenovo, ASUS…' : 'A manager or the owner adds them.'}</p>
          </>
        }
      />

      {canEdit ? (
        <>
          <BrandDialog
            state={dialog}
            onClose={() => setDialog({ mode: 'closed' })}
            onDelete={(brand) => {
              setDialog({ mode: 'closed' })
              setDeleting(brand)
            }}
          />
          <ConfirmDelete
            open={deleting != null}
            title={`Delete ${deleting?.name ?? 'brand'}?`}
            body="The brand and its logo are removed. This can’t be undone."
            inUseMessage={`${deleting?.name ?? 'This brand'} still has products. Move them to another brand first.`}
            onConfirm={() => remove.mutateAsync(deleting!.id)}
            onClose={() => setDeleting(null)}
          />
        </>
      ) : null}
    </div>
  )
}
