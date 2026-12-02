'use client'

import { formatPKR, type InventoryRow, type StockMovementDto } from '@/shared'
import { History, LoaderCircle } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { formatDateTime, timeAgo } from '@/lib/format'
import { flattenPages, pagesTotal } from './cache'
import { Drawer } from './Drawer'
import { ListError, MovementBadge, SignedQty, StockLevel } from './ui'
import { useMovements } from './useInventory'

function Reference({ movement, canOpenPurchases }: { movement: StockMovementDto; canOpenPurchases: boolean }) {
  const ref = movement.reference
  if (!ref) return null
  const label = ref.number ?? (ref.kind === 'purchase' ? 'Purchase order' : ref.kind === 'order' ? 'Order' : 'Return')
  if (ref.kind === 'purchase' && canOpenPurchases) {
    return (
      <Link
        href={`/purchase-orders/${encodeURIComponent(ref.id)}`}
        className="font-mono text-[12px] text-ember underline-offset-2 hover:underline"
      >
        {label}
      </Link>
    )
  }
  return <span className="font-mono text-[12px] text-ice">{label}</span>
}

function MovementItem({ m, canOpenPurchases }: { m: StockMovementDto; canOpenPurchases: boolean }) {
  return (
    <li className="relative pl-6" data-testid="movement">
      <span aria-hidden className="absolute top-2 left-0 size-2.5 rounded-full border-2 border-graphite bg-steel ring-1 ring-white/20" />
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <MovementBadge type={m.type} />
        <SignedQty value={m.quantity} className="text-[15px]" />
        <span className="text-[13px] text-mist">
          → balance <span className="font-medium text-bone tabular-nums">{m.balance}</span>
        </span>
        <Reference movement={m} canOpenPurchases={canOpenPurchases} />
      </div>
      {m.note ? <p className="mt-1.5 text-sm leading-relaxed break-words text-ice">{m.note}</p> : null}
      <p className="mt-1 flex flex-wrap gap-x-1.5 text-[12px] text-mist">
        <span>{m.by ? m.by.name : 'System'}</span>
        <span aria-hidden>·</span>
        <time dateTime={m.createdAt} title={formatDateTime(m.createdAt)}>
          {timeAgo(m.createdAt)}
        </time>
        {m.unitCost != null ? (
          <>
            <span aria-hidden>·</span>
            <span>{formatPKR(m.unitCost)} each</span>
          </>
        ) : null}
      </p>
    </li>
  )
}

function HistoryList({ row, canOpenPurchases }: { row: InventoryRow; canOpenPurchases: boolean }) {
  const q = useMovements(row.variantId)
  const items = flattenPages(q.data)
  const total = pagesTotal(q.data)

  if (q.isPending) {
    return (
      <ul aria-hidden className="flex flex-col gap-5">
        {Array.from({ length: 5 }, (_, i) => (
          <li key={i} className="pl-6">
            <span className="block h-5 w-2/3 animate-shimmer rounded-full bg-white/[0.07]" />
            <span className="mt-2 block h-3 w-1/3 animate-shimmer rounded-full bg-white/[0.05]" />
          </li>
        ))}
      </ul>
    )
  }
  if (q.isError && !items.length) return <ListError message={q.error.message} onRetry={() => void q.refetch()} />
  if (!items.length) {
    return (
      <div className="flex flex-col items-center px-4 py-14 text-center">
        <History aria-hidden className="size-7 text-mist" />
        <p className="mt-3 text-sm font-medium">No stock movements yet</p>
        <p className="mt-1 text-[13px] text-mist">Purchases, sales and adjustments will show here.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[12px] text-mist" aria-live="polite">
        Showing {items.length} of {total ?? items.length} movements
        {q.isFetching && !q.isFetchingNextPage ? (
          <LoaderCircle aria-hidden className="ml-2 inline size-3 animate-spin align-[-2px]" />
        ) : null}
      </p>
      <ol aria-label="Stock movements" className="relative flex flex-col gap-5 before:absolute before:top-2 before:bottom-2 before:left-[4px] before:w-px before:bg-white/[0.08]">
        {items.map((m) => (
          <MovementItem key={m.id} m={m} canOpenPurchases={canOpenPurchases} />
        ))}
      </ol>
      {q.isError ? <ListError message={q.error.message} onRetry={() => void q.fetchNextPage()} /> : null}
      {q.hasNextPage ? (
        <Button variant="secondary" size="sm" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()} className="self-center">
          Load older movements
        </Button>
      ) : null}
    </div>
  )
}

export function HistoryDrawer({
  row,
  canOpenPurchases,
  onClose,
}: {
  row: InventoryRow | null
  canOpenPurchases: boolean
  onClose(): void
}) {
  return (
    <Drawer
      open={Boolean(row)}
      onClose={onClose}
      title="Stock history"
      description={
        row ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-ice">
              {row.productName} <span className="text-mist">›</span> {row.variantName}
            </span>
            <span className="flex items-center gap-3">
              <span className="font-mono text-[12px]">{row.sku}</span>
              <span className="text-[13px]">
                In stock: <StockLevel stock={row.stock} lowStockAt={row.lowStockAt} />
              </span>
            </span>
          </div>
        ) : undefined
      }
    >
      {row ? <HistoryList key={row.variantId} row={row} canOpenPurchases={canOpenPurchases} /> : null}
    </Drawer>
  )
}
