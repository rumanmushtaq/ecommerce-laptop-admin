'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import {
  canMoveOrder,
  COURIERS,
  formatPKR,
  orderNoteSchema,
  orderStatusUpdateSchema,
  type OrderDetail,
  type OrderStatus,
} from '@/shared'
import { Ban, Banknote, Bike, ChevronDown, CircleCheck, House, PackageCheck, Truck, type LucideIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { Controller, useForm, type Control } from 'react-hook-form'
import { z } from 'zod'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { describedBy, FieldShell, inputClass } from '@/components/form/Field'
import { SwitchField } from '@/components/form/SwitchField'
import { TextAreaField } from '@/components/form/TextAreaField'
import { TextField } from '@/components/form/TextField'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { STATUS_LABELS } from './ui'
import {
  isConflict,
  useOrderNote,
  useOrderPayment,
  useOrderStatus,
  type OrderNoteBody,
  type OrderStatusBody,
  type OrderStatusUpdateInput,
} from './useOrders'

export interface Notice {
  tone: 'error' | 'success' | 'info'
  text: string
}

export const CONFLICT_TEXT = 'Someone else changed this order a moment ago, so that step no longer applies. Showing its current state.'

/** Statuses the admin moves to by hand, in the order the buttons appear. */
const ACTION_ORDER: OrderStatus[] = ['CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']

interface ActionCopy {
  button: string
  icon: LucideIcon
  title: (number: string) => string
  confirm: string
  intro: string
}

const COPY: Partial<Record<OrderStatus, ActionCopy>> = {
  CONFIRMED: {
    button: 'Confirm order',
    icon: CircleCheck,
    title: (n) => `Confirm ${n}?`,
    confirm: 'Confirm order',
    intro: 'Call or message the customer first if the order looks unusual. They get an email that it is confirmed.',
  },
  PACKED: {
    button: 'Mark packed',
    icon: PackageCheck,
    title: (n) => `Mark ${n} as packed?`,
    confirm: 'Mark packed',
    intro: 'Check every item, serial number and charger is in the box.',
  },
  SHIPPED: {
    button: 'Ship…',
    icon: Truck,
    title: (n) => `Ship ${n}`,
    confirm: 'Mark shipped',
    intro: 'The customer gets an email with the courier and tracking number.',
  },
  OUT_FOR_DELIVERY: {
    button: 'Out for delivery',
    icon: Bike,
    title: (n) => `Mark ${n} as out for delivery?`,
    confirm: 'Out for delivery',
    intro: 'The courier has the parcel on its way to the customer today. They get an email.',
  },
  DELIVERED: {
    button: 'Mark delivered',
    icon: House,
    title: (n) => `Mark ${n} as delivered?`,
    confirm: 'Mark delivered',
    intro: 'The customer has the parcel. If the courier collected the cash, also use "Payment received".',
  },
  CANCELLED: {
    button: 'Cancel order',
    icon: Ban,
    title: (n) => `Cancel ${n}?`,
    confirm: 'Cancel order',
    intro: '',
  },
}

/** Next steps offered for this order: what the API allows (`allowedNext`) that the status rules also allow. */
export function nextActions(order: OrderDetail): OrderStatus[] {
  return ACTION_ORDER.filter((s) => order.allowedNext.includes(s) && canMoveOrder(order.status, s) && COPY[s])
}

/** COD: payment is recorded once the parcel has left with the courier. */
export const PAYABLE: OrderStatus[] = ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']
export const canReceivePayment = (order: OrderDetail) => order.paymentStatus === 'UNPAID' && PAYABLE.includes(order.status)

/**
 * The shared status schema's fields with clearer per-field messages: "Choose the courier" under the courier,
 * "Enter the tracking number" under the tracking number, and a reason required when cancelling.
 */
const statusFormSchema = z.object(orderStatusUpdateSchema.shape).superRefine((v, ctx) => {
  if (v.status === 'SHIPPED') {
    if (!v.courier) ctx.addIssue({ code: 'custom', path: ['courier'], message: 'Choose the courier' })
    if (!v.trackingNumber) ctx.addIssue({ code: 'custom', path: ['trackingNumber'], message: 'Enter the tracking number' })
  }
  if (v.status === 'CANCELLED' && !v.note) {
    ctx.addIssue({ code: 'custom', path: ['note'], message: 'Say why the order is cancelled (at least a few words)' })
  }
})

const OTHER = '__other'

/** Courier select (COURIERS + "Other…" with a text box), both bound to the one `courier` field. */
function CourierField({ control }: { control: Control<OrderStatusUpdateInput, unknown, OrderStatusBody> }) {
  const id = useId()
  const [other, setOther] = useState(false)
  return (
    <Controller
      control={control}
      name="courier"
      render={({ field, fieldState }) => {
        const value = (field.value as string | undefined) ?? ''
        const known = (COURIERS as readonly string[]).includes(value)
        const error = fieldState.error?.message
        return (
          <div className="flex flex-col gap-3">
            <FieldShell id={id} label="Courier" error={other ? undefined : error}>
              <div className="relative">
                <select
                  id={id}
                  ref={other ? undefined : field.ref}
                  data-autofocus
                  value={other ? OTHER : known ? value : ''}
                  onChange={(e) => {
                    const v = e.target.value
                    setOther(v === OTHER)
                    field.onChange(v === OTHER ? '' : v)
                  }}
                  onBlur={field.onBlur}
                  aria-invalid={!other && error ? true : undefined}
                  aria-describedby={describedBy(id, other ? undefined : error)}
                  className={`${inputClass(Boolean(!other && error))} appearance-none pr-10`}
                >
                  <option value="" className="bg-graphite">
                    Choose a courier
                  </option>
                  {COURIERS.map((c) => (
                    <option key={c} value={c} className="bg-graphite">
                      {c}
                    </option>
                  ))}
                  <option value={OTHER} className="bg-graphite">
                    Other…
                  </option>
                </select>
                <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-mist" />
              </div>
            </FieldShell>
            {other ? (
              <FieldShell id={`${id}-other`} label="Courier name" error={error}>
                <input
                  id={`${id}-other`}
                  ref={field.ref}
                  value={value}
                  onChange={(e) => field.onChange(e.target.value)}
                  onBlur={field.onBlur}
                  maxLength={60}
                  autoFocus
                  placeholder="e.g. Rider Express"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={describedBy(`${id}-other`, error)}
                  className={inputClass(Boolean(error))}
                />
              </FieldShell>
            ) : null}
          </div>
        )
      }}
    />
  )
}

function StatusForm({
  order,
  to,
  onDone,
  onCancel,
  onConflict,
}: {
  order: OrderDetail
  to: OrderStatus
  onDone(order: OrderDetail): void
  onCancel(): void
  onConflict(): void
}) {
  const copy = COPY[to]!
  const mutation = useOrderStatus(order.id)
  const { control, handleSubmit, setError, formState } = useForm<OrderStatusUpdateInput, unknown, OrderStatusBody>({
    resolver: zodResolver(statusFormSchema),
    defaultValues: { status: to, note: '', visibleToCustomer: true, courier: '', trackingNumber: '' },
  })
  const units = order.items.reduce((s, i) => s + i.quantity, 0)

  const onSubmit = handleSubmit((values) => {
    const body: OrderStatusBody =
      to === 'SHIPPED' ? values : { status: values.status, note: values.note, visibleToCustomer: values.visibleToCustomer }
    return mutation.mutateAsync(body).then(onDone, (error: unknown) => {
      if (isConflict(error)) onConflict()
      else applyServerErrors(error, setError, ['courier', 'trackingNumber', 'note'])
    })
  })

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {to === 'CANCELLED' ? (
        <div role="note" className="rounded-xl border border-plasma/30 bg-plasma/[0.07] px-4 py-3 text-sm leading-relaxed text-ember-soft">
          <p className="font-medium text-bone">This can&apos;t be undone.</p>
          <p className="mt-1">
            {units} {units === 1 ? 'unit goes' : 'units go'} back into stock
            {order.discountCode ? ` and the ${order.discountCode} promo use is given back` : ''}. The customer gets a
            cancellation email.
          </p>
        </div>
      ) : (
        <p className="text-sm leading-relaxed text-ice">{copy.intro}</p>
      )}

      {to === 'SHIPPED' ? (
        <>
          <CourierField control={control} />
          <TextField control={control} name="trackingNumber" label="Tracking number" placeholder="e.g. 7731 2290 4410" />
        </>
      ) : null}

      <TextAreaField
        control={control}
        name="note"
        label={to === 'CANCELLED' ? 'Reason' : 'Note (optional)'}
        rows={2}
        maxLength={500}
        placeholder={to === 'CANCELLED' ? 'e.g. Customer asked to cancel on the phone' : undefined}
      />
      <SwitchField
        control={control}
        name="visibleToCustomer"
        label="Customer can see the note"
        description="Shown on their tracking page. Turn off for internal notes."
      />

      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel}>
          {to === 'CANCELLED' ? 'Keep order' : 'Not yet'}
        </Button>
        <Button type="submit" variant={to === 'CANCELLED' ? 'danger' : 'primary'} loading={mutation.isPending}>
          {copy.confirm}
        </Button>
      </div>
    </form>
  )
}

/** One status step: a button and its dialog. */
export function StatusActionButton({
  order,
  to,
  primary,
  onNotice,
}: {
  order: OrderDetail
  to: OrderStatus
  primary?: boolean
  onNotice(notice: Notice | null): void
}) {
  const [open, setOpen] = useState(false)
  const copy = COPY[to]!
  const Icon = copy.icon
  return (
    <>
      <Button
        variant={to === 'CANCELLED' ? 'danger' : primary ? 'primary' : 'secondary'}
        icon={<Icon aria-hidden className="size-4" />}
        onClick={() => {
          onNotice(null)
          setOpen(true)
        }}
      >
        {copy.button}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={copy.title(order.number)}
        description={`${order.customer.name} · ${formatPKR(order.total)}`}
      >
        {open ? (
          <StatusForm
            order={order}
            to={to}
            onDone={() => {
              setOpen(false)
              onNotice({ tone: 'success', text: `${order.number} is now ${STATUS_LABELS[to].toLowerCase()}.` })
            }}
            onCancel={() => setOpen(false)}
            onConflict={() => {
              setOpen(false)
              onNotice({ tone: 'info', text: CONFLICT_TEXT })
            }}
          />
        ) : null}
      </Dialog>
    </>
  )
}

/** "Payment received": the courier or rider handed over the COD cash. */
export function PaymentButton({ order, onNotice }: { order: OrderDetail; onNotice(notice: Notice | null): void }) {
  const [open, setOpen] = useState(false)
  const mutation = useOrderPayment(order.id)
  const close = () => {
    setOpen(false)
    mutation.reset()
  }
  const confirm = () =>
    mutation.mutateAsync({ status: 'PAID' }).then(
      () => {
        setOpen(false)
        onNotice({ tone: 'success', text: `${formatPKR(order.total)} recorded as received for ${order.number}.` })
      },
      (error: unknown) => {
        if (isConflict(error)) {
          setOpen(false)
          onNotice({ tone: 'info', text: CONFLICT_TEXT })
        }
      },
    )
  return (
    <>
      <Button
        variant="secondary"
        icon={<Banknote aria-hidden className="size-4" />}
        onClick={() => {
          onNotice(null)
          setOpen(true)
        }}
      >
        Payment received
      </Button>
      <Dialog open={open} onClose={close} title={`Payment received for ${order.number}?`} description="Cash on delivery">
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-ice">
            Record that <span className="font-semibold text-bone tabular-nums">{formatPKR(order.total)}</span> was collected
            from {order.customer.name}
            {order.courier ? ` by ${order.courier}` : ''}. The order is marked paid.
          </p>
          {mutation.error && !isConflict(mutation.error) ? <Alert>{mutation.error.message}</Alert> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={close}>
              Not yet
            </Button>
            <Button loading={mutation.isPending} onClick={() => void confirm()}>
              Mark as paid
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  )
}

/** Adds a note to the timeline: internal by default, or shown to the customer. */
export function NoteForm({ order }: { order: OrderDetail }) {
  const mutation = useOrderNote(order.id)
  const { control, handleSubmit, setError, reset, formState } = useForm<z.input<typeof orderNoteSchema>, unknown, OrderNoteBody>({
    resolver: zodResolver(orderNoteSchema, { error: (iss) => (iss.code === 'too_small' ? 'Write the note first' : undefined) }),
    defaultValues: { note: '', visibleToCustomer: false },
  })
  const onSubmit = handleSubmit((values) =>
    mutation.mutateAsync(values).then(
      () => reset({ note: '', visibleToCustomer: false }),
      (error: unknown) => applyServerErrors(error, setError, ['note']),
    ),
  )
  return (
    <form onSubmit={onSubmit} noValidate aria-label="Add a note" className="flex flex-col gap-3">
      <TextAreaField control={control} name="note" label="Add a note" rows={2} maxLength={500} placeholder="e.g. Customer asked for evening delivery" />
      <SwitchField control={control} name="visibleToCustomer" label="Customer can see this note" description="Off: only the team sees it." />
      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}
      <Button type="submit" variant="secondary" className="self-end" loading={mutation.isPending}>
        Add note
      </Button>
    </form>
  )
}
