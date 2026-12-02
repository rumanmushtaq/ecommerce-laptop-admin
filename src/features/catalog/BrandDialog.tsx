'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { brandSchema, type BrandDto, type BrandInput } from '@/shared'
import { Trash2 } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { TextField } from '@/components/form/TextField'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ImageUpload } from '@/components/upload/ImageUpload'
import { SlugField } from './SlugField'
import { FormError } from './ui'
import { useSaveBrand, type BrandOutput } from './useBrands'

export type BrandDialogState = { mode: 'closed' } | { mode: 'create' } | { mode: 'edit'; brand: BrandDto }

function BrandForm({ brand, onDone, onDelete }: { brand?: BrandDto; onDone(): void; onDelete?(): void }) {
  const save = useSaveBrand()
  const { control, handleSubmit, setError, formState } = useForm<BrandInput, unknown, BrandOutput>({
    resolver: zodResolver(brandSchema),
    defaultValues: {
      name: brand?.name ?? '',
      slug: brand?.slug ?? '',
      logo: brand?.logo ? { url: brand.logo.url, ...(brand.logo.publicId ? { publicId: brand.logo.publicId } : {}) } : null,
    },
  })

  const onSubmit = handleSubmit((values) =>
    save
      .mutateAsync({ brandId: brand?.id, input: values })
      .then(onDone, (error: unknown) =>
        applyServerErrors(error, setError, ['name', 'slug', 'logo'], { NAME_TAKEN: 'name', SLUG_TAKEN: 'slug' }),
      ),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField control={control} name="name" label="Name" autoComplete="off" autoFocus />
      <SlugField control={control} name="slug" from="name" prefix="noctis.pk/brands/" />
      <Controller
        control={control}
        name="logo"
        render={({ field, fieldState }) => (
          <ImageUpload folder="brands" label="Logo" value={field.value} onChange={field.onChange} error={fieldState.error?.message} />
        )}
      />
      <FormError message={formState.errors.root?.server?.message} />
      <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
        {onDelete ? (
          <Button variant="ghost" className="hover:text-plasma sm:mr-auto" icon={<Trash2 aria-hidden className="size-4" />} onClick={onDelete}>
            Delete brand
          </Button>
        ) : (
          <span className="sm:mr-auto" />
        )}
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          {brand ? 'Save changes' : 'Add brand'}
        </Button>
      </div>
    </form>
  )
}

export function BrandDialog({ state, onClose, onDelete }: { state: BrandDialogState; onClose(): void; onDelete(brand: BrandDto): void }) {
  return (
    <Dialog
      open={state.mode !== 'closed'}
      onClose={onClose}
      title={state.mode === 'edit' ? `Edit ${state.brand.name}` : 'New brand'}
      description={state.mode === 'edit' ? `${state.brand.productCount} products use this brand.` : 'A maker like Apple, Lenovo or ASUS.'}
    >
      {state.mode === 'create' ? <BrandForm onDone={onClose} /> : null}
      {state.mode === 'edit' ? (
        <BrandForm key={state.brand.id} brand={state.brand} onDone={onClose} onDelete={() => onDelete(state.brand)} />
      ) : null}
    </Dialog>
  )
}
