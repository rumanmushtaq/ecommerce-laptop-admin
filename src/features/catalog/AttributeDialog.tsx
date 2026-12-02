'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import {
  ATTRIBUTE_TYPES,
  attributeSchema,
  attributeUpdateSchema,
  type AttributeDto,
  type AttributeInput,
  type AttributeUpdateInput,
} from '@/shared'
import { Lock, Plus, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { Controller, useForm, useWatch, type Control, type FieldValues, type Path } from 'react-hook-form'
import type { z } from 'zod'
import { describedBy, inputClass } from '@/components/form/Field'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { NumberField } from '@/components/form/NumberField'
import { SelectField } from '@/components/form/SelectField'
import { SwitchField } from '@/components/form/SwitchField'
import { TextField } from '@/components/form/TextField'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { keyify } from './slug'
import { FormError } from './ui'
import { useCreateAttribute, useUpdateAttribute, type AttributeOutput } from './useAttributes'

export const TYPE_LABELS: Record<AttributeDto['type'], string> = {
  TEXT: 'Text',
  NUMBER: 'Number',
  SELECT: 'Choice list',
  BOOLEAN: 'Yes / no',
}
const TYPE_OPTIONS = ATTRIBUTE_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))

export type AttributeDialogState =
  | { mode: 'closed' }
  | { mode: 'create'; categoryId: string; categoryName: string; nextSortOrder: number }
  | { mode: 'edit'; attribute: AttributeDto }

/** Editable list of choices for a SELECT spec: type and press Enter (or Add), remove with the chip's ×. */
function OptionsField<T extends FieldValues>({
  control,
  name,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches react-hook-form's own Control default
  control: Control<T, any, any>
  name: Path<T>
}) {
  const id = useId()
  const [draft, setDraft] = useState('')
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const options = (field.value as string[] | undefined) ?? []
        const error = fieldState.error?.message ?? (fieldState.error as { root?: { message?: string } } | undefined)?.root?.message
        const add = () => {
          const value = draft.trim().replace(/\s+/g, ' ')
          if (!value) return
          if (!options.some((o) => o.toLowerCase() === value.toLowerCase())) field.onChange([...options, value.slice(0, 60)])
          setDraft('')
        }
        return (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-[13px] font-medium text-ice">
              Options
            </label>
            {options.length ? (
              <ul aria-label="Option list" className="flex flex-wrap gap-1.5">
                {options.map((option) => (
                  <li
                    key={option}
                    className="inline-flex h-7 items-center gap-1 rounded-full border border-white/12 bg-white/[0.05] pr-1 pl-2.5 text-[13px] text-bone"
                  >
                    {option}
                    <button
                      type="button"
                      onClick={() => field.onChange(options.filter((o) => o !== option))}
                      aria-label={`Remove option ${option}`}
                      className="grid size-5 place-items-center rounded-full text-mist hover:bg-white/10 hover:text-bone"
                    >
                      <X aria-hidden className="size-3" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex gap-2">
              <input
                id={id}
                ref={field.ref}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault()
                    add()
                  }
                }}
                onBlur={field.onBlur}
                placeholder="e.g. 16 GB"
                maxLength={60}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy(id, error, 'Press Enter to add each option.')}
                className={inputClass(Boolean(error))}
              />
              <Button variant="secondary" onClick={add} icon={<Plus aria-hidden className="size-4" />} className="h-11">
                Add
              </Button>
            </div>
            {error ? (
              <p id={`${id}-error`} role="alert" className="text-[13px] text-plasma">
                {error}
              </p>
            ) : (
              <p id={`${id}-hint`} className="text-[13px] text-mist">
                Press Enter to add each option.
              </p>
            )}
          </div>
        )
      }}
    />
  )
}

function CreateAttributeForm({
  categoryId,
  nextSortOrder,
  onDone,
}: {
  categoryId: string
  nextSortOrder: number
  onDone(): void
}) {
  const create = useCreateAttribute()
  const { control, handleSubmit, setError, setValue, getFieldState, formState } = useForm<AttributeInput, unknown, AttributeOutput>({
    resolver: zodResolver(attributeSchema),
    defaultValues: { categoryId, name: '', key: '', type: 'TEXT', unit: '', options: [], filterable: true, sortOrder: nextSortOrder },
  })
  const [name, type] = useWatch({ control, name: ['name', 'type'] })

  // Suggest the key from the name until the key is typed by hand
  useEffect(() => {
    if (!getFieldState('key').isDirty) setValue('key', keyify(name ?? ''))
  }, [name, getFieldState, setValue])

  const onSubmit = handleSubmit((values) =>
    create
      .mutateAsync(values.type === 'SELECT' ? values : { ...values, options: [] })
      .then(onDone, (error: unknown) =>
        applyServerErrors(error, setError, ['name', 'key', 'type', 'unit', 'options', 'filterable', 'sortOrder'], {
          KEY_TAKEN: 'key',
        }),
      ),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField control={control} name="name" label="Name" placeholder="e.g. Memory" autoComplete="off" autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField control={control} name="key" label="Key" hint="Used in filters and the API. Can’t change later." />
        <SelectField control={control} name="type" label="Type" options={TYPE_OPTIONS} hint="Can’t change later." />
      </div>
      {type === 'SELECT' ? <OptionsField control={control} name="options" /> : null}
      <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
        <TextField control={control} name="unit" label="Unit (optional)" placeholder="e.g. GB, inch, Hz" />
        <NumberField control={control} name="sortOrder" label="Sort order" min={0} max={10000} />
      </div>
      <SwitchField control={control} name="filterable" label="Filterable" description="Shoppers can filter the category by this spec." />
      <FormError message={formState.errors.root?.server?.message} />
      <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={create.isPending}>
          Add spec
        </Button>
      </div>
    </form>
  )
}

type UpdateOutput = z.output<typeof attributeUpdateSchema>

function EditAttributeForm({ attribute, onDone }: { attribute: AttributeDto; onDone(): void }) {
  const update = useUpdateAttribute()
  const { control, handleSubmit, setError, formState } = useForm<AttributeUpdateInput, unknown, UpdateOutput>({
    resolver: zodResolver(attributeUpdateSchema),
    defaultValues: {
      name: attribute.name,
      unit: attribute.unit ?? '',
      options: attribute.options,
      filterable: attribute.filterable,
      sortOrder: attribute.sortOrder,
    },
  })

  const onSubmit = handleSubmit((values) => {
    if (attribute.type === 'SELECT' && !values.options?.length) {
      setError('options', { type: 'manual', message: 'Add at least one option' }, { shouldFocus: true })
      return
    }
    // an emptied unit is sent as '' so the PATCH clears it
    const input: AttributeUpdateInput = { ...values, unit: values.unit ?? '' }
    if (attribute.type !== 'SELECT') delete input.options
    return update
      .mutateAsync({ attributeId: attribute.id, input })
      .then(onDone, (error: unknown) =>
        applyServerErrors(error, setError, ['name', 'unit', 'options', 'filterable', 'sortOrder'], { OPTION_IN_USE: 'options' }),
      )
  })

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField control={control} name="name" label="Name" autoComplete="off" autoFocus />
      <dl className="grid grid-cols-2 gap-3 rounded-lg border border-white/[0.08] bg-coal px-3.5 py-3 text-sm">
        <div>
          <dt className="flex items-center gap-1 text-[12px] text-mist">
            <Lock aria-hidden className="size-3" /> Key
          </dt>
          <dd className="mt-0.5 font-mono text-ice">{attribute.key}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1 text-[12px] text-mist">
            <Lock aria-hidden className="size-3" /> Type
          </dt>
          <dd className="mt-0.5 text-ice">{TYPE_LABELS[attribute.type]}</dd>
        </div>
      </dl>
      {attribute.type === 'SELECT' ? <OptionsField control={control} name="options" /> : null}
      <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
        <TextField control={control} name="unit" label="Unit (optional)" />
        <NumberField control={control} name="sortOrder" label="Sort order" min={0} max={10000} />
      </div>
      <SwitchField control={control} name="filterable" label="Filterable" description="Shoppers can filter the category by this spec." />
      <FormError message={formState.errors.root?.server?.message} />
      <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={update.isPending} disabled={!formState.isDirty}>
          Save changes
        </Button>
      </div>
    </form>
  )
}

export function AttributeDialog({ state, onClose }: { state: AttributeDialogState; onClose(): void }) {
  return (
    <Dialog
      open={state.mode !== 'closed'}
      onClose={onClose}
      title={state.mode === 'edit' ? `Edit ${state.attribute.name}` : 'New spec'}
      description={
        state.mode === 'create'
          ? `A spec every ${state.categoryName} product can fill in.`
          : state.mode === 'edit'
            ? state.attribute.usedBy
              ? `Used by ${state.attribute.usedBy} ${state.attribute.usedBy === 1 ? 'product' : 'products'}.`
              : 'Not used by any product yet.'
            : undefined
      }
    >
      {state.mode === 'create' ? (
        <CreateAttributeForm categoryId={state.categoryId} nextSortOrder={state.nextSortOrder} onDone={onClose} />
      ) : null}
      {state.mode === 'edit' ? <EditAttributeForm key={state.attribute.id} attribute={state.attribute} onDone={onClose} /> : null}
    </Dialog>
  )
}
