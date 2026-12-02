'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import {
  formatPKR,
  returnDecisionSchema,
  returnReceiveSchema,
  returnRefundSchema,
  type ReturnDto,
} from '@/shared'
import { Ban, Check, PackageOpen, PackageX, Wallet } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useForm, useWatch, type Resolver } from 'react-hook-form'
import type { z } from 'zod'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { MoneyField } from '@/components/form/MoneyField'
import { SwitchField } from '@/components/form/SwitchField'
import { TextAreaField } from '@/components/form/TextAreaField'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { isApiError } from '@/lib/api'
import { useReturnAction, type ReturnAction } from './useReturns'

export interface Notice {
  tone: 'error' | 'success' | 'info'
  text: string
  /** BAD_STATUS: someone else moved the return on */
  stale?: boolean
}

const isStale = (e: unknown) => isApiError(e) && e.code === 'BAD_STATUS'

const STALE_TEXT = 'Someone else has already handled this step. Showing the return as it is now.'

const units = (ret: ReturnDto) => ret.items.reduce((s, i) => s + i.quantity, 0)

interface FormProps {
  ret: ReturnDto
  onDone(notice: Notice): void
  onCancel(): void
}

function Actions({ onCancel, submit, loading, danger }: { onCancel(): void; submit: string; loading: boolean; danger?: boolean }) {
  return (
    <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button variant="secondary" onClick={onCancel}>
        Not now
      </Button>
      <Button type="submit" variant={danger ? 'danger' : 'primary'} loading={loading}>
        {submit}
      </Button>
    </div>
  )
}

// ---------- Approve / reject ----------

type DecisionIn = z.input<typeof returnDecisionSchema>
type DecisionOut = z.output<typeof returnDecisionSchema>

function DecisionForm({ ret, onDone, onCancel, action }: FormProps & { action: 'approve' | 'reject' }) {
  const mutation = useReturnAction(ret)
  const { control, handleSubmit, setError, formState } = useForm<DecisionIn, unknown, DecisionOut>({
    resolver: zodResolver(returnDecisionSchema),
    defaultValues: { note: '' },
  })
  const approve = action === 'approve'

  const onSubmit = handleSubmit((body) =>
    mutation.mutateAsync({ action, body }).then(
      () =>
        onDone({
          tone: 'success',
          text: approve
            ? `Return approved. Mark it received when the ${units(ret) === 1 ? 'item arrives' : 'items arrive'}.`
            : 'Return rejected. The customer has been told.',
        }),
      (error: unknown) => {
        if (isStale(error)) return onDone({ tone: 'info', text: STALE_TEXT, stale: true })
        applyServerErrors(error, setError, ['note'])
      },
    ),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="text-sm leading-relaxed text-ice">
        {approve
          ? 'The customer is emailed that the return is accepted and can send the items back.'
          : 'The customer is emailed that the return was not accepted. Nothing goes back into stock and no money is refunded.'}
      </p>
      <TextAreaField
        control={control}
        name="note"
        label={approve ? 'Note (optional)' : 'Why it was rejected (optional)'}
        rows={3}
        maxLength={500}
        placeholder={approve ? 'e.g. Courier pickup booked for Thursday' : 'e.g. The laptop shows liquid damage not covered by returns'}
        hint="Saved on the order with your name."
      />
      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}
      <Actions onCancel={onCancel} submit={approve ? 'Approve return' : 'Reject return'} loading={mutation.isPending} danger={!approve} />
    </form>
  )
}

// ---------- Receive ----------

type ReceiveIn = z.input<typeof returnReceiveSchema>
type ReceiveOut = z.output<typeof returnReceiveSchema>

function ReceiveForm({ ret, onDone, onCancel }: FormProps) {
  const mutation = useReturnAction(ret)
  const { control, handleSubmit, setError, formState } = useForm<ReceiveIn, unknown, ReceiveOut>({
    resolver: zodResolver(returnReceiveSchema),
    defaultValues: { items: ret.items.map((i) => ({ returnItemId: i.id, restock: true })), note: '' },
  })
  const items = useWatch({ control, name: 'items' })
  const restocked = ret.items.reduce((s, item, i) => s + (items?.[i]?.restock ? item.quantity : 0), 0)
  const keptOut = units(ret) - restocked

  const onSubmit = handleSubmit((body) =>
    mutation.mutateAsync({ action: 'receive', body }).then(
      () =>
        onDone({
          tone: 'success',
          text:
            restocked > 0
              ? `Return received: ${restocked} ${restocked === 1 ? 'unit' : 'units'} back in stock${keptOut ? `, ${keptOut} kept out as damaged` : ''}.`
              : 'Return received. Nothing was put back in stock.',
        }),
      (error: unknown) => {
        if (isStale(error)) return onDone({ tone: 'info', text: STALE_TEXT, stale: true })
        applyServerErrors(error, setError, ['note'])
      },
    ),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="text-sm leading-relaxed text-ice">
        Check each item as it comes back. Sealed or working units go back into stock; turn the switch off for anything damaged or
        opened so it isn&apos;t sold again.
      </p>
      <ul aria-label="Returned items" className="flex flex-col gap-2">
        {ret.items.map((item, i) => {
          const on = items?.[i]?.restock ?? true
          return (
            <li key={item.id} data-testid="receive-item" className="flex flex-col gap-1.5">
              <SwitchField
                control={control}
                name={`items.${i}.restock`}
                label={`Put back in stock: ${item.productName}`}
                description={`${item.variantName} · ${item.sku} · ${item.quantity} ${item.quantity === 1 ? 'unit' : 'units'}`}
              />
              {!on ? (
                <p className="flex items-center gap-1.5 px-1 text-[12.5px] text-volt">
                  <PackageX aria-hidden className="size-3.5 shrink-0" />
                  Kept out of stock as damaged. Adjust stock later if it gets repaired.
                </p>
              ) : null}
            </li>
          )
        })}
      </ul>
      <p className="rounded-lg border border-white/[0.08] bg-coal px-3.5 py-2.5 text-[13px] text-ice" aria-live="polite" data-testid="receive-summary">
        <span className="font-semibold text-emerald-300 tabular-nums">+{restocked}</span> back in stock
        {keptOut ? (
          <>
            {' · '}
            <span className="font-semibold text-volt tabular-nums">{keptOut}</span> kept out
          </>
        ) : null}
      </p>
      <TextAreaField
        control={control}
        name="note"
        label="Note (optional)"
        rows={2}
        maxLength={500}
        placeholder="e.g. Box opened, charger missing"
        hint="Saved on the order with your name."
      />
      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}
      <Actions onCancel={onCancel} submit="Mark as received" loading={mutation.isPending} />
    </form>
  )
}

// ---------- Refund ----------

type RefundIn = z.input<typeof returnRefundSchema>
type RefundOut = z.output<typeof returnRefundSchema>

/** An emptied amount counts as 0, so the schema's "Enter the amount refunded" message shows. */
const baseRefundResolver = zodResolver(returnRefundSchema)
const refundResolver: Resolver<RefundIn, unknown, RefundOut> = (values, context, options) =>
  baseRefundResolver(
    { ...values, amount: typeof values.amount === 'number' && Number.isFinite(values.amount) ? values.amount : 0 },
    context,
    options,
  )

function RefundForm({ ret, onDone, onCancel }: FormProps) {
  const mutation = useReturnAction(ret)
  const { control, handleSubmit, setError, formState } = useForm<RefundIn, unknown, RefundOut>({
    resolver: refundResolver,
    defaultValues: { amount: ret.suggestedRefund, note: '' },
  })

  const onSubmit = handleSubmit((body) =>
    mutation.mutateAsync({ action: 'refund', body }).then(
      (next) => onDone({ tone: 'success', text: `Refund of ${formatPKR(next?.refundAmount || body.amount)} recorded. The return is closed.` }),
      (error: unknown) => {
        if (isStale(error)) return onDone({ tone: 'info', text: STALE_TEXT, stale: true })
        applyServerErrors(error, setError, ['amount', 'note'], { REFUND_TOO_HIGH: 'amount' })
      },
    ),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="text-sm leading-relaxed text-ice">
        Pay the customer back first (bank transfer or cash), then record it here. Suggested:{' '}
        <span className="font-semibold text-bone tabular-nums">{formatPKR(ret.suggestedRefund)}</span> for the returned items.
      </p>
      {ret.suggestedRefund === 0 ? (
        <Alert>
          Nothing can be refunded yet: the cash for order {ret.order.number} hasn&apos;t been recorded. Open the order and use
          &ldquo;Payment received&rdquo; once the rider&apos;s cash is in, then come back here.
        </Alert>
      ) : null}
      <MoneyField control={control} name="amount" label="Amount refunded" hint="Can't be more than the customer paid minus earlier refunds." />
      <TextAreaField
        control={control}
        name="note"
        label="How it was refunded"
        rows={2}
        maxLength={500}
        placeholder="e.g. Refunded by bank transfer, Meezan ref 004512"
        hint="Bank transfer or cash, with a reference if there is one."
      />
      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}
      <Actions onCancel={onCancel} submit="Record refund" loading={mutation.isPending} />
    </form>
  )
}

// ---------- Buttons ----------

const COPY: Record<ReturnAction, { button: string; title: string; icon: ReactNode; variant: 'primary' | 'secondary' | 'danger' }> = {
  approve: { button: 'Approve', title: 'Approve this return?', icon: <Check aria-hidden className="size-4" />, variant: 'primary' },
  reject: { button: 'Reject', title: 'Reject this return?', icon: <Ban aria-hidden className="size-4" />, variant: 'danger' },
  receive: { button: 'Mark as received', title: 'Receive the returned items', icon: <PackageOpen aria-hidden className="size-4" />, variant: 'primary' },
  refund: { button: 'Record refund', title: 'Record the refund', icon: <Wallet aria-hidden className="size-4" />, variant: 'primary' },
}

/** One step button with its dialog. Results and status conflicts go to `onNotice`. */
export function ReturnActionButton({ ret, action, onNotice }: { ret: ReturnDto; action: ReturnAction; onNotice(n: Notice | null): void }) {
  const [open, setOpen] = useState(false)
  const copy = COPY[action]
  const close = () => setOpen(false)
  const done = (n: Notice) => {
    setOpen(false)
    onNotice(n)
  }
  const props = { ret, onDone: done, onCancel: close }

  return (
    <>
      <Button
        variant={copy.variant}
        icon={copy.icon}
        onClick={() => {
          onNotice(null)
          setOpen(true)
        }}
      >
        {copy.button}
      </Button>
      <Dialog open={open} onClose={close} title={copy.title} description={`${ret.order.number} · ${ret.customer.name}`}>
        {open ? (
          action === 'approve' || action === 'reject' ? (
            <DecisionForm {...props} action={action} />
          ) : action === 'receive' ? (
            <ReceiveForm {...props} />
          ) : (
            <RefundForm {...props} />
          )
        ) : null}
      </Dialog>
    </>
  )
}

/** Which steps a return in this status offers. */
export function actionsFor(status: ReturnDto['status']): ReturnAction[] {
  switch (status) {
    case 'REQUESTED':
      return ['reject', 'approve']
    case 'APPROVED':
      return ['reject', 'receive']
    case 'RECEIVED':
      return ['refund']
    default:
      return []
  }
}
