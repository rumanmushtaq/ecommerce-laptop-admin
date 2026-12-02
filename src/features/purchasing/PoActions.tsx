'use client'

import type { InventoryRow, Page, PurchaseOrderDto } from '@/shared'
import { useQueries } from '@tanstack/react-query'
import { ArrowRight, Ban, PackageCheck, Send } from 'lucide-react'
import { useState } from 'react'
import { StockLevel } from '@/features/inventory/ui'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { apiFetch, isApiError } from '@/lib/api'
import { usePurchaseOrderAction, type PoAction } from './usePurchaseOrders'

export interface Notice {
  tone: 'error' | 'success'
  text: string
}

/** Current stock of each item's variant, looked up by SKU (same cache entries as the variant picker). */
function ReceivePreview({ po }: { po: PurchaseOrderDto }) {
  const lookups = useQueries({
    queries: po.items.map((item) => ({
      queryKey: ['inventory', 'search', item.sku],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        apiFetch<Page<InventoryRow>>(`/inventory?${new URLSearchParams({ page: '1', pageSize: '10', q: item.sku })}`, { signal }),
      staleTime: 0,
    })),
  })
  const units = po.items.reduce((s, i) => s + i.quantity, 0)

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ice">
        Adds <span className="font-semibold text-bone">{units}</span> units across {po.items.length}{' '}
        {po.items.length === 1 ? 'variant' : 'variants'}. This can&apos;t be undone.
      </p>
      <ul aria-label="Stock changes" className="nx-scroll flex max-h-72 flex-col divide-y divide-white/[0.06] overflow-y-auto rounded-xl border border-white/[0.08] bg-coal">
        {po.items.map((item, i) => {
          const q = lookups[i]
          const row = q?.data?.items.find((r) => r.variantId === item.variantId)
          return (
            <li key={item.id} data-testid="receive-line" className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <span className="min-w-0">
                <span className="block font-mono text-[11.5px] text-mist">{item.sku}</span>
                <span className="block truncate text-sm text-bone">
                  {item.productName} <span className="text-mist">›</span> {item.variantName}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-sm tabular-nums">
                {row ? (
                  <>
                    <StockLevel stock={row.stock} lowStockAt={row.lowStockAt} />
                    <ArrowRight aria-hidden className="size-3.5 text-mist" />
                    <StockLevel stock={row.stock + item.quantity} lowStockAt={row.lowStockAt} />
                    <span className="sr-only">
                      {row.stock} to {row.stock + item.quantity}
                    </span>
                  </>
                ) : q?.isPending ? (
                  <span className="h-4 w-14 animate-shimmer rounded-full bg-white/[0.07]" aria-label="Loading stock" />
                ) : null}
                <span className="font-semibold text-emerald-300">+{item.quantity}</span>
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const COPY: Record<
  PoAction,
  { button: string; title: (po: PurchaseOrderDto) => string; confirm: string; keep: string; done: (po: PurchaseOrderDto) => string }
> = {
  order: {
    button: 'Mark as ordered',
    title: (po) => `Mark ${po.number} as ordered?`,
    confirm: 'Mark as ordered',
    keep: 'Not yet',
    done: (po) => `${po.number} is marked as ordered. Receive it when the stock arrives.`,
  },
  receive: {
    button: 'Receive into stock',
    title: (po) => `Receive ${po.number} into stock?`,
    confirm: 'Receive into stock',
    keep: 'Not yet',
    done: (po) =>
      `${po.number} received: ${po.items.reduce((s, i) => s + i.quantity, 0)} units added to inventory.`,
  },
  cancel: {
    button: 'Cancel order',
    title: (po) => `Cancel ${po.number}?`,
    confirm: 'Cancel order',
    keep: 'Keep order',
    done: (po) => `${po.number} was cancelled.`,
  },
}

const ICONS: Record<PoAction, React.ReactNode> = {
  order: <Send aria-hidden className="size-4" />,
  receive: <PackageCheck aria-hidden className="size-4" />,
  cancel: <Ban aria-hidden className="size-4" />,
}

/** A status change button with its confirm dialog. Status conflicts (BAD_STATUS, NOT_DRAFT) go to `onNotice`. */
export function PoActionButton({
  po,
  action,
  disabled,
  title,
  onNotice,
}: {
  po: PurchaseOrderDto
  action: PoAction
  disabled?: boolean
  /** Tooltip, e.g. why the button is disabled */
  title?: string
  onNotice(notice: Notice | null): void
}) {
  const [open, setOpen] = useState(false)
  const mutation = usePurchaseOrderAction(po.id)
  const copy = COPY[action]
  const close = () => {
    setOpen(false)
    mutation.reset()
  }

  // mutateAsync, not mutate callbacks: a status change swaps the buttons, unmounting this one before they'd run
  const confirm = () =>
    mutation.mutateAsync(action).then(
      (next) => {
        setOpen(false)
        onNotice({ tone: 'success', text: copy.done(next?.id ? next : po) })
      },
      (error: unknown) => {
        if (isApiError(error) && (error.code === 'BAD_STATUS' || error.code === 'NOT_DRAFT')) {
          setOpen(false)
          onNotice({ tone: 'error', text: error.message || 'This order has already moved on. Showing its current state.' })
        }
      },
    )

  const otherError = mutation.error && !(isApiError(mutation.error) && ['BAD_STATUS', 'NOT_DRAFT'].includes(mutation.error.code))

  return (
    <>
      <Button
        variant={action === 'cancel' ? 'danger' : action === 'order' ? 'secondary' : 'primary'}
        icon={ICONS[action]}
        disabled={disabled}
        title={title}
        onClick={() => {
          onNotice(null)
          setOpen(true)
        }}
      >
        {copy.button}
      </Button>
      <Dialog open={open} onClose={close} title={copy.title(po)} description={po.supplier.name}>
        <div className="flex flex-col gap-4">
          {action === 'receive' ? <ReceivePreview po={po} /> : null}
          {action === 'order' ? (
            <p className="text-sm leading-relaxed text-ice">
              After this the items and costs are locked. You can still receive or cancel the order.
            </p>
          ) : null}
          {action === 'cancel' ? (
            <p className="text-sm leading-relaxed text-ice">
              A cancelled order can&apos;t be reopened or received. Stock doesn&apos;t change.
            </p>
          ) : null}
          {otherError ? <Alert>{mutation.error.message}</Alert> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={close}>
              {copy.keep}
            </Button>
            <Button variant={action === 'cancel' ? 'danger' : 'primary'} loading={mutation.isPending} onClick={confirm}>
              {copy.confirm}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  )
}
