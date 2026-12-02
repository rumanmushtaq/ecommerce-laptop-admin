'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import {
  categorySchema,
  subcategorySchema,
  type CategoryInput,
  type CategoryNode,
  type SubcategoryInput,
} from '@/shared'
import { Controller, useForm } from 'react-hook-form'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { NumberField } from '@/components/form/NumberField'
import { SwitchField } from '@/components/form/SwitchField'
import { TextAreaField } from '@/components/form/TextAreaField'
import { TextField } from '@/components/form/TextField'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ImageUpload } from '@/components/upload/ImageUpload'
import { SlugField } from './SlugField'
import { FormError } from './ui'
import { useSaveCategory, useSaveSubcategory, type CategoryOutput, type SubcategoryOutput } from './useCategories'

type Subcategory = CategoryNode['subcategories'][number]

export type CategoryDialogState = { mode: 'closed' } | { mode: 'create' } | { mode: 'edit'; category: CategoryNode }
export type SubcategoryDialogState =
  | { mode: 'closed' }
  | { mode: 'create'; parent: CategoryNode }
  | { mode: 'edit'; parent: CategoryNode; subcategory: Subcategory }

const toRef = (image: CategoryNode['image']) =>
  image ? { url: image.url, ...(image.publicId ? { publicId: image.publicId } : {}) } : null

const CATEGORY_FIELDS = ['name', 'slug', 'description', 'image', 'sortOrder', 'active'] as const

function CategoryForm({ category, onDone }: { category?: CategoryNode; onDone(): void }) {
  const save = useSaveCategory()
  const { control, handleSubmit, setError, formState } = useForm<CategoryInput, unknown, CategoryOutput>({
    resolver: zodResolver(categorySchema),
    defaultValues: {
      name: category?.name ?? '',
      slug: category?.slug ?? '',
      description: category?.description ?? '',
      image: toRef(category?.image ?? null),
      sortOrder: category?.sortOrder ?? 0,
      active: category?.active ?? true,
    },
  })

  const onSubmit = handleSubmit((values) =>
    save
      // An emptied description is sent as '' so the PATCH clears it (undefined would be dropped from the JSON)
      .mutateAsync({ categoryId: category?.id, input: category ? { ...values, description: values.description ?? '' } : values })
      .then(onDone, (error: unknown) => applyServerErrors(error, setError, CATEGORY_FIELDS, { SLUG_TAKEN: 'slug' })),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField control={control} name="name" label="Name" autoComplete="off" autoFocus />
      <SlugField control={control} name="slug" from="name" prefix="noctis.pk/" />
      <TextAreaField control={control} name="description" label="Description" rows={3} maxLength={500} />
      <Controller
        control={control}
        name="image"
        render={({ field, fieldState }) => (
          <ImageUpload
            folder="categories"
            label="Image"
            value={field.value}
            onChange={field.onChange}
            error={fieldState.error?.message}
          />
        )}
      />
      <div className="grid gap-4 sm:grid-cols-[140px_1fr] sm:items-end">
        <NumberField control={control} name="sortOrder" label="Sort order" min={0} max={10000} />
        <SwitchField control={control} name="active" label="Active" description="Hidden categories don’t show in the store." />
      </div>
      <FormError message={formState.errors.root?.server?.message} />
      <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          {category ? 'Save changes' : 'Create category'}
        </Button>
      </div>
    </form>
  )
}

export function CategoryDialog({ state, onClose }: { state: CategoryDialogState; onClose(): void }) {
  const edit = state.mode === 'edit'
  return (
    <Dialog
      open={state.mode !== 'closed'}
      onClose={onClose}
      title={edit ? `Edit ${state.category.name}` : 'New category'}
      description={edit ? 'Name, link, image and visibility.' : 'Top-level group in the store menu, e.g. Laptops.'}
    >
      {state.mode === 'create' ? <CategoryForm onDone={onClose} /> : null}
      {state.mode === 'edit' ? <CategoryForm key={state.category.id} category={state.category} onDone={onClose} /> : null}
    </Dialog>
  )
}

const SUB_FIELDS = ['name', 'slug', 'image', 'sortOrder', 'active'] as const

function SubcategoryForm({ parent, subcategory, onDone }: { parent: CategoryNode; subcategory?: Subcategory; onDone(): void }) {
  const save = useSaveSubcategory()
  const { control, handleSubmit, setError, formState } = useForm<SubcategoryInput, unknown, SubcategoryOutput>({
    resolver: zodResolver(subcategorySchema),
    defaultValues: {
      categoryId: parent.id,
      name: subcategory?.name ?? '',
      slug: subcategory?.slug ?? '',
      image: toRef(subcategory?.image ?? null),
      sortOrder: subcategory?.sortOrder ?? 0,
      active: subcategory?.active ?? true,
    },
  })

  const onSubmit = handleSubmit(({ categoryId, ...rest }) =>
    save
      .mutateAsync(subcategory ? { subcategoryId: subcategory.id, input: rest } : { input: { categoryId, ...rest } })
      .then(onDone, (error: unknown) => applyServerErrors(error, setError, SUB_FIELDS, { SLUG_TAKEN: 'slug' })),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField control={control} name="name" label="Name" autoComplete="off" autoFocus />
      <SlugField control={control} name="slug" from="name" prefix={`noctis.pk/${parent.slug}/`} />
      <Controller
        control={control}
        name="image"
        render={({ field, fieldState }) => (
          <ImageUpload
            folder="categories"
            label="Image"
            value={field.value}
            onChange={field.onChange}
            error={fieldState.error?.message}
          />
        )}
      />
      <div className="grid gap-4 sm:grid-cols-[140px_1fr] sm:items-end">
        <NumberField control={control} name="sortOrder" label="Sort order" min={0} max={10000} />
        <SwitchField control={control} name="active" label="Active" description="Hidden subcategories don’t show in the store." />
      </div>
      <FormError message={formState.errors.root?.server?.message} />
      <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          {subcategory ? 'Save changes' : 'Add subcategory'}
        </Button>
      </div>
    </form>
  )
}

export function SubcategoryDialog({ state, onClose }: { state: SubcategoryDialogState; onClose(): void }) {
  return (
    <Dialog
      open={state.mode !== 'closed'}
      onClose={onClose}
      title={state.mode === 'edit' ? `Edit ${state.subcategory.name}` : 'New subcategory'}
      description={state.mode === 'closed' ? undefined : `Inside ${state.parent.name}.`}
    >
      {state.mode === 'create' ? <SubcategoryForm parent={state.parent} onDone={onClose} /> : null}
      {state.mode === 'edit' ? (
        <SubcategoryForm key={state.subcategory.id} parent={state.parent} subcategory={state.subcategory} onDone={onClose} />
      ) : null}
    </Dialog>
  )
}
