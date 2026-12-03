'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { describeDiscount, discountCodeSchema, formatPKR, type DiscountCodeDto, type DiscountCodeInput } from '@/shared'
import { clsx } from 'clsx'
import { Percent, Shuffle, Wallet } from 'lucide-react'
import { useId } from 'react'
import { Controller, useForm, useWatch, type Control, type Resolver } from 'react-hook-form'
import type { z } from 'zod'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { DateTimeField } from '@/components/form/DateTimeField'
import { describedBy, FieldShell, inputClass } from '@/components/form/Field'
import { MoneyField } from '@/components/form/MoneyField'
import { NumberField } from '@/components/form/NumberField'
import { SwitchField } from '@/components/form/SwitchField'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { isApiError } from '@/lib/api'
import { toDiscountBody, useCreateDiscount, useDeleteDiscount, useUpdateDiscount } from './useDiscounts'

type Parsed = z.output<typeof discountCodeSchema>
const FIELDS = ['code', 'type', 'value', 'minSubtotal', 'maxUses', 'startsAt', 'endsAt', 'active'] as const

export type DiscountDialogState = { mode: 'closed' } | { mode: 'create' } | { mode: 'edit'; discount: DiscountCodeDto }

const baseResolver = zodResolver(discountCodeSchema)

/** zod's own "expected number" message for an empty value reads badly; name what is missing instead. */
const resolver: Resolver<DiscountCodeInput, unknown, Parsed> = async (values, context, options) => {
  const result = await baseResolver(values, context, options)
  if (values.value == null && result.errors.value) {
    result.errors.value = { ...result.errors.value, message: values.type === 'FIXED' ? 'Enter an amount' : 'Enter a percent' }
  }
  return result
}

const toValues = (d?: DiscountCodeDto): DiscountCodeInput =>
  d
    ? toDiscountBody(d)
    : { code: '', type: 'PERCENT', value: undefined as unknown as number, minSubtotal: 0, maxUses: null, startsAt: null, endsAt: null, active: true }

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return `NOCTIS-${Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')}`
}

/** Code input: upper-cases as you type (the API stores codes upper-case) and can make up a random code. */
function CodeField({ control, locked, onGenerate }: { control: Control<DiscountCodeInput, unknown, Parsed>; locked: string | null; onGenerate(): void }) {
  const id = useId()
  return (
    <Controller
      control={control}
      name="code"
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message
        const hint = locked ?? 'Letters, numbers, - and _. Shoppers type it at checkout.'
        return (
          <FieldShell id={id} label="Code" hint={hint} error={error}>
            <div className="flex gap-2">
              <input
                id={id}
                ref={field.ref}
                name={field.name}
                value={field.value ?? ''}
                onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                onBlur={field.onBlur}
                disabled={Boolean(locked)}
                autoComplete="off"
                spellCheck={false}
                data-autofocus={locked ? undefined : true}
                placeholder="NIGHTSALE"
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy(id, error, hint)}
                className={`${inputClass(Boolean(error))} font-mono tracking-wider uppercase`}
              />
              {!locked ? (
                <Button variant="secondary" onClick={onGenerate} icon={<Shuffle aria-hidden className="size-4" />} className="h-11">
                  Generate
                </Button>
              ) : null}
            </div>
          </FieldShell>
        )
      }}
    />
  )
}

/** Percent / fixed amount switch (radio group). */
function TypeSwitch({ control, locked, onSwitch }: { control: Control<DiscountCodeInput, unknown, Parsed>; locked: boolean; onSwitch(): void }) {
  return (
    <Controller
      control={control}
      name="type"
      render={({ field }) => (
        <div role="radiogroup" aria-label="Discount type" className="grid grid-cols-2 gap-2">
          {(
            [
              { value: 'PERCENT', label: 'Percent off', icon: Percent },
              { value: 'FIXED', label: 'Fixed amount', icon: Wallet },
            ] as const
          ).map((o) => {
            const checked = field.value === o.value
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={checked}
                disabled={locked}
                onClick={() => {
                  if (checked) return
                  field.onChange(o.value)
                  onSwitch()
                }}
                className={clsx(
                  'flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                  checked ? 'border-ember/60 bg-ember/10 text-bone' : 'border-white/10 bg-coal text-mist hover:border-white/20 hover:text-bone',
                )}
              >
                <o.icon aria-hidden className="size-4" />
                {o.label}
              </button>
            )
          })}
        </div>
      )}
    />
  )
}

function DiscountForm({ discount, onDone }: { discount?: DiscountCodeDto; onDone(saved?: DiscountCodeDto): void }) {
  const create = useCreateDiscount()
  const update = useUpdateDiscount()
  const { control, handleSubmit, setError, setValue, formState } = useForm<DiscountCodeInput, unknown, Parsed>({
    resolver,
    defaultValues: toValues(discount),
  })
  const [type, value, minSubtotal] = useWatch({ control, name: ['type', 'value', 'minSubtotal'] })
  const used = discount?.usedCount ?? 0
  const locked = used > 0 ? `Used ${used} ${used === 1 ? 'time' : 'times'}, so the code and type can't change.` : null

  const onSubmit = handleSubmit((values) => {
    const fail = (error: unknown) => applyServerErrors(error, setError, FIELDS, { CODE_TAKEN: 'code', CODE_LOCKED: 'code' })
    if (!discount) return create.mutateAsync(values).then(onDone, fail)
    return update.mutateAsync({ id: discount.id, input: values, previous: discount }).then(onDone, fail)
  })

  const preview =
    typeof value === 'number' && value > 0 && !(type === 'PERCENT' && value > 100)
      ? describeDiscount({ type, value, minSubtotal: minSubtotal ?? 0 })
      : null

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {/* The fields scroll on short screens; the buttons stay in view */}
      <div className="nx-scroll -mx-1 flex max-h-[calc(100dvh-15rem)] flex-col gap-4 overflow-y-auto px-1 pb-1">
        <CodeField
          control={control}
          locked={locked}
          onGenerate={() => setValue('code', randomCode(), { shouldDirty: true, shouldValidate: true })}
        />
        <TypeSwitch
          control={control}
          locked={Boolean(locked)}
          onSwitch={() => setValue('value', undefined as unknown as number, { shouldDirty: true })}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          {type === 'FIXED' ? (
            <MoneyField key="fixed" control={control} name="value" label="Amount off" />
          ) : (
            <NumberField key="percent" control={control} name="value" label="Percent off" hint="1 to 100" placeholder="10" />
          )}
          <MoneyField control={control} name="minSubtotal" label="Minimum order" hint="0 = any order" />
        </div>
        <NumberField
          control={control}
          name="maxUses"
          label="Maximum uses (optional)"
          hint={discount ? `Empty = no limit. Used ${used} so far.` : 'Empty = no limit.'}
          emptyAs={null}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <DateTimeField control={control} name="startsAt" label="Starts" hint="Empty = right away (Pakistan time)" />
          <DateTimeField control={control} name="endsAt" label="Ends" hint="Empty = never ends" />
        </div>
        <SwitchField control={control} name="active" label="Active" description="Switch off to stop the code working without deleting it." />
        {preview ? (
          <p className="rounded-lg border border-white/[0.08] bg-coal px-3.5 py-2.5 text-[13px] text-mist" data-testid="discount-preview">
            Shoppers see: <span className="font-medium text-bone">{preview}</span>
          </p>
        ) : null}
        {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}
      </div>
      <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={() => onDone()}>
          Cancel
        </Button>
        <Button type="submit" loading={create.isPending || update.isPending} disabled={Boolean(discount) && !formState.isDirty}>
          {discount ? 'Save changes' : 'Create code'}
        </Button>
      </div>
    </form>
  )
}

export function DiscountDialog({ state, onClose, onSaved }: { state: DiscountDialogState; onClose(): void; onSaved(d: DiscountCodeDto, created: boolean): void }) {
  const edit = state.mode === 'edit' ? state.discount : undefined
  return (
    <Dialog
      open={state.mode !== 'closed'}
      onClose={onClose}
      title={edit ? `Edit ${edit.code}` : 'New discount code'}
      description={edit ? describeDiscount(edit) : 'A code shoppers type at checkout.'}
    >
      {state.mode !== 'closed' ? (
        <DiscountForm
          key={edit?.id ?? 'new'}
          discount={edit}
          onDone={(saved) => {
            if (saved) onSaved(saved, !edit)
            onClose()
          }}
        />
      ) : null}
    </Dialog>
  )
}

export function DeleteDiscountDialog({
  discount,
  onClose,
  onDone,
}: {
  discount: DiscountCodeDto | null
  onClose(): void
  onDone(text: string): void
}) {
  const remove = useDeleteDiscount()
  const update = useUpdateDiscount()
  const inUse = (isApiError(remove.error) && remove.error.code === 'IN_USE') || (discount?.orderCount ?? 0) > 0
  const close = () => {
    remove.reset()
    update.reset()
    onClose()
  }
  const deactivate = (d: DiscountCodeDto) =>
    update.mutate(
      { id: d.id, input: { ...toDiscountBody(d), active: false }, previous: d },
      {
        onSuccess: () => {
          onDone(`${d.code} deactivated. Shoppers can no longer use it.`)
          close()
        },
      },
    )
  return (
    <Dialog open={Boolean(discount)} onClose={close} title={`Delete ${discount?.code ?? 'code'}?`} description={discount ? describeDiscount(discount) : undefined}>
      {discount ? (
        <div className="flex flex-col gap-4">
          {inUse ? (
            <Alert tone={remove.error ? 'error' : 'info'}>
              {discount.code} was used on {discount.orderCount > 0 ? `${discount.orderCount} ${discount.orderCount === 1 ? 'order' : 'orders'}` : 'orders'}
              {discount.totalDiscounted > 0 ? ` (${formatPKR(discount.totalDiscounted)} off in total)` : ''}, so it can&apos;t be deleted: those
              orders keep it on record. {discount.active ? 'Deactivate it instead to stop shoppers using it.' : 'It is already inactive.'}
            </Alert>
          ) : remove.error ? (
            <Alert>{remove.error.message}</Alert>
          ) : (
            <p className="text-sm leading-relaxed text-ice">
              This removes {discount.code} for good. No orders have used it yet. To pause it instead, deactivate it.
            </p>
          )}
          {update.error ? <Alert>{update.error.message}</Alert> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={close}>
              {inUse ? 'Close' : 'Cancel'}
            </Button>
            {inUse ? (
              discount.active ? (
                <Button loading={update.isPending} onClick={() => deactivate(discount)}>
                  Deactivate instead
                </Button>
              ) : null
            ) : (
              <Button
                variant="danger"
                loading={remove.isPending}
                onClick={() =>
                  remove.mutate(discount, {
                    onSuccess: () => {
                      onDone(`${discount.code} deleted.`)
                      close()
                    },
                  })
                }
              >
                Delete code
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </Dialog>
  )
}
