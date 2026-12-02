'use client'

import { can, type SupplierDto } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { Factory, Pencil, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useMemo, useRef, useState } from 'react'
import { VirtualTable } from '@/components/table/VirtualTable'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { useMe } from '@/features/auth/useMe'
import { flattenPages, pagesTotal } from '@/features/inventory/cache'
import { ListError, SearchInput } from '@/features/inventory/ui'
import { useEndReached } from '@/features/inventory/useEndReached'
import { isApiError } from '@/lib/api'
import { formatDate, formatDateTime } from '@/lib/format'
import { DeleteSupplierDialog, SupplierDialog, type SupplierDialogState } from './SupplierDialogs'
import { useSupplierList } from './useSuppliers'

const col = createColumnHelper<SupplierDto>()

export function SuppliersPage() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'purchasing.manage') : false
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const q = params.get('q')?.trim() ?? ''
  const list = useSupplierList(q, allowed)
  const rows = useMemo(() => flattenPages(list.data), [list.data])
  const total = pagesTotal(list.data)
  const [dialog, setDialog] = useState<SupplierDialogState>({ mode: 'closed' })
  const [deleting, setDeleting] = useState<SupplierDto | null>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEndReached(wrapperRef, () => void list.fetchNextPage(), Boolean(list.hasNextPage) && !list.isFetchingNextPage && !list.isError, rows.length)

  const columns = useMemo(
    () => [
      col.accessor('name', {
        header: 'Supplier',
        meta: { width: 'minmax(200px, 1.4fr)' },
        cell: (info) => <span className="font-medium text-bone">{info.getValue()}</span>,
      }),
      col.accessor('contactName', {
        header: 'Contact',
        meta: { width: 'minmax(140px, 1fr)' },
        cell: (info) => <span className="text-ice">{info.getValue() ?? <span className="text-mist">—</span>}</span>,
      }),
      col.accessor('phone', {
        header: 'Phone',
        enableSorting: false,
        meta: { width: '150px' },
        cell: (info) => {
          const v = info.getValue()
          return v ? (
            <a href={`tel:${v}`} className="text-ice tabular-nums hover:text-ember">
              {v}
            </a>
          ) : (
            <span className="text-mist">—</span>
          )
        },
      }),
      col.accessor('email', {
        header: 'Email',
        enableSorting: false,
        meta: { width: 'minmax(180px, 1.2fr)' },
        cell: (info) => {
          const v = info.getValue()
          return v ? (
            <a href={`mailto:${v}`} className="text-ice hover:text-ember">
              {v}
            </a>
          ) : (
            <span className="text-mist">—</span>
          )
        },
      }),
      col.accessor('purchaseCount', {
        header: 'Orders',
        meta: { width: '96px', align: 'right' },
        cell: (info) => {
          const n = info.getValue()
          return n ? (
            <Link
              href={`/purchase-orders?supplier=${encodeURIComponent(info.row.original.id)}`}
              className="text-ice tabular-nums hover:text-ember"
              aria-label={`${n} purchase ${n === 1 ? 'order' : 'orders'} from ${info.row.original.name}`}
            >
              {n}
            </Link>
          ) : (
            <span className="text-mist tabular-nums">0</span>
          )
        },
      }),
      col.accessor('createdAt', {
        header: 'Added',
        meta: { width: '120px' },
        cell: (info) => (
          <time dateTime={info.getValue()} title={formatDateTime(info.getValue())} className="text-[13px] text-mist">
            {formatDate(info.getValue())}
          </time>
        ),
      }),
      col.display({
        id: 'actions',
        header: 'Actions',
        meta: { width: '96px', align: 'right', label: 'Actions' },
        cell: (info) => {
          const s = info.row.original
          return (
            <span className="flex justify-end gap-1">
              <button
                type="button"
                aria-label={`Edit ${s.name}`}
                onClick={() => setDialog({ mode: 'edit', supplier: s })}
                className="grid size-8 place-items-center rounded-lg text-mist transition-colors hover:bg-white/[0.06] hover:text-bone"
              >
                <Pencil aria-hidden className="size-4" />
              </button>
              <button
                type="button"
                aria-label={`Delete ${s.name}`}
                onClick={() => setDeleting(s)}
                className="grid size-8 place-items-center rounded-lg text-mist transition-colors hover:bg-plasma/10 hover:text-plasma"
              >
                <Trash2 aria-hidden className="size-4" />
              </button>
            </span>
          )
        },
      }),
    ],
    [],
  )

  if (!me) return null
  if (!allowed || (isApiError(list.error) && list.error.status === 403)) return <ForbiddenView />

  const setQ = (next: string) => {
    const search = new URLSearchParams(params.toString())
    if (next) search.set('q', next)
    else search.delete('q')
    const text = search.toString()
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false })
  }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Purchasing"
        title="Suppliers"
        description={
          total !== undefined ? `${total} ${total === 1 ? 'supplier' : 'suppliers'}${q ? ` match “${q}”` : ''}` : 'Who you buy stock from.'
        }
        actions={
          <Button icon={<Plus aria-hidden className="size-4" />} onClick={() => setDialog({ mode: 'create' })}>
            Add supplier
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput
          id="supplier-search"
          label="Search suppliers"
          value={q}
          onChange={setQ}
          placeholder="Search name, contact, phone or email"
          className="sm:max-w-sm"
        />
        {list.isError && !rows.length ? <ListError message={list.error.message} onRetry={() => void list.refetch()} /> : null}
      </div>

      <div ref={wrapperRef}>
        <VirtualTable
          caption="Suppliers"
          columns={columns}
          data={rows}
          loading={list.isPending}
          fetching={list.isFetching}
          getRowId={(s) => s.id}
          rowHeight={56}
          minWidth={900}
          height="calc(100dvh - 300px)"
          emptyState={
            <>
              <Factory aria-hidden className="size-7 text-mist" />
              <p className="mt-3 text-sm font-medium">{q ? 'No suppliers match' : 'No suppliers yet'}</p>
              <p className="mt-1 text-[13px] text-mist">
                {q ? 'Try another search.' : 'Add the companies you buy laptops and parts from.'}
              </p>
            </>
          }
        />
      </div>

      <SupplierDialog state={dialog} onClose={() => setDialog({ mode: 'closed' })} />
      <DeleteSupplierDialog supplier={deleting} onClose={() => setDeleting(null)} />
    </div>
  )
}
