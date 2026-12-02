'use client'

import type { BrandDto, CategoryNode, ProductDetail, ProductParsed } from '@/shared'
import { clsx } from 'clsx'
import { Archive, ArrowLeft, CircleAlert, CircleCheck, Undo2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { useFieldArray, useForm, useWatch, type FieldErrors } from 'react-hook-form'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ConfirmDelete } from '@/features/catalog/ui'
import { useAttributes } from '@/features/catalog/useAttributes'
import { BasicsSection } from './editor/BasicsSection'
import { PhotosSection } from './editor/PhotosSection'
import { SpecsSection } from './editor/SpecsSection'
import { VariantsSection } from './editor/VariantsSection'
import {
  alignAttributes,
  applyProductErrors,
  productResolver,
  sentAttributeIndexes,
  toFormValues,
  type ProductFormValues,
} from './productForm'
import { StatusBadge } from './StatusBadge'
import { useArchiveProduct, useSaveProduct } from './useProducts'
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard'

const SECTIONS = [
  { id: 'basics', label: 'Basics', fields: ['name', 'slug', 'blurb', 'description', 'status', 'featured', 'badge', 'brandId', 'categoryId', 'subcategoryId'] },
  { id: 'photos', label: 'Photos', fields: ['images'] },
  { id: 'specs', label: 'Specs', fields: ['attributes'] },
  { id: 'variants', label: 'Variants', fields: ['variants'] },
] as const

const sectionHasError = (errors: FieldErrors<ProductFormValues>, fields: readonly string[]) =>
  fields.some((f) => (errors as Record<string, unknown>)[f] != null)

interface ProductEditorProps {
  product?: ProductDetail
  defaults: ProductFormValues
  categories: CategoryNode[]
  brands: BrandDto[]
  canSeeCosts: boolean
}

/** Full product editor: Basics, Photos, Specs, Variants and a sticky save bar. */
export function ProductEditor({ product, defaults, categories, brands, canSeeCosts }: ProductEditorProps) {
  const router = useRouter()
  const save = useSaveProduct()
  const archive = useArchiveProduct()
  const form = useForm<ProductFormValues, unknown, ProductParsed>({ resolver: productResolver, defaultValues: defaults })
  const { control, handleSubmit, setError, setValue, getValues, reset, resetField, formState } = form
  const specRows = useFieldArray({ control, name: 'attributes' })
  const categoryId = useWatch({ control, name: 'categoryId' })
  const attributes = useAttributes(categoryId || null)
  const [pendingCategory, setPendingCategory] = useState<string | null>(null)
  const [archiving, setArchiving] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const guard = useUnsavedChangesGuard(formState.isDirty)
  const { replace: replaceSpecs } = specRows

  // Spec rows follow the chosen category's attributes (values carried over by attribute id)
  const attributeItems = attributes.data?.items
  useEffect(() => {
    if (!attributeItems || attributes.isPlaceholderData) return
    const current = getValues('attributes')
    const same = current.length === attributeItems.length && attributeItems.every((a, i) => current[i]?.attributeId === a.id)
    if (!same) replaceSpecs(alignAttributes(attributeItems, current))
  }, [attributeItems, attributes.isPlaceholderData, getValues, replaceSpecs])

  const switchCategory = (next: string) => {
    setValue('categoryId', next, { shouldDirty: true })
    setValue('subcategoryId', '', { shouldDirty: true })
    replaceSpecs([])
  }
  const requestCategory = (next: string) => {
    if (next === getValues('categoryId')) return
    if (getValues('attributes').some((a) => a.value.trim())) setPendingCategory(next)
    else switchCategory(next)
  }

  const stock = useMemo(
    () => new Map((product?.variants ?? []).map((v) => [v.id, { stock: v.stock, lowStockAt: v.lowStockAt }])),
    [product],
  )

  const onSubmit = handleSubmit(
    async (values) => {
      const sent = sentAttributeIndexes(getValues())
      setSavedAt(null)
      try {
        const saved = await save.mutateAsync({ id: product?.id, input: values })
        reset(toFormValues(saved, attributes.data?.items ?? []))
        if (!product) {
          guard.allowNavigation()
          router.replace(`/products/${saved.id}`)
        } else {
          setSavedAt(Date.now())
        }
      } catch (error) {
        applyProductErrors(error, setError, sent)
      }
    },
    (errors) => {
      // Array-level errors (photos, variants) have no input to focus: bring the section into view
      if (errors.images && !Array.isArray(errors.images)) document.getElementById('photos')?.scrollIntoView({ block: 'start' })
    },
  )

  const errors = formState.errors
  const category = categories.find((c) => c.id === categoryId)
  const title = product?.name ?? 'New product'

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <Link href="/products" className="inline-flex items-center gap-1.5 text-[13px] text-mist transition-colors hover:text-ember">
            <ArrowLeft aria-hidden className="size-3.5" /> Products
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="truncate text-[26px] leading-tight font-semibold tracking-tight">{title}</h1>
            {product ? <StatusBadge status={product.status} /> : null}
          </div>
          <p className="mt-1 text-sm text-mist">
            {product ? `${product.variants.length} ${product.variants.length === 1 ? 'variant' : 'variants'} · ${product.brand.name} · ${product.category.name} › ${product.subcategory.name}` : 'Fill in the basics, add photos and at least one variant.'}
          </p>
        </div>
        {product && product.status !== 'ARCHIVED' ? (
          <Button variant="secondary" icon={<Archive aria-hidden className="size-4" />} onClick={() => setArchiving(true)}>
            Archive
          </Button>
        ) : null}
      </div>

      <form onSubmit={onSubmit} noValidate className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_200px]">
        <div className="flex min-w-0 flex-col gap-6">
          <BasicsSection control={control} categories={categories} brands={brands} onCategoryRequest={requestCategory} />
          <PhotosSection control={control} />
          <SpecsSection
            control={control}
            categoryId={categoryId}
            categoryName={category?.name}
            fields={specRows.fields}
            attributes={attributeItems}
            loading={attributes.isFetching}
          />
          <VariantsSection control={control} stock={stock} canSeeCosts={canSeeCosts} />

          {/* Sticky save bar */}
          <div className="sticky bottom-0 z-20 -mx-4 border-t border-white/[0.08] bg-ink/85 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 xl:mr-0">
            {errors.root?.server?.message ? (
              <p role="alert" className="mb-3 flex items-start gap-2 text-sm text-ember-soft">
                <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-plasma" />
                {errors.root.server.message}
              </p>
            ) : null}
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 truncate text-[13px]" aria-live="polite">
                {formState.isDirty ? (
                  <span className="inline-flex items-center gap-2 text-peach">
                    <span aria-hidden className="size-2 rounded-full bg-peach" /> Unsaved changes
                  </span>
                ) : savedAt ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-300">
                    <CircleCheck aria-hidden className="size-4" /> Saved
                  </span>
                ) : (
                  <span className="text-mist">{product ? 'No changes' : 'Not saved yet'}</span>
                )}
              </p>
              {formState.isDirty ? (
                <Button variant="ghost" icon={<Undo2 aria-hidden className="size-4" />} onClick={() => reset()}>
                  <span className="hidden sm:inline">Discard</span>
                  <span className="sr-only sm:hidden">Discard changes</span>
                </Button>
              ) : null}
              <Button type="submit" loading={formState.isSubmitting} disabled={Boolean(product) && !formState.isDirty}>
                {product ? 'Save changes' : 'Create product'}
              </Button>
            </div>
          </div>
        </div>

        <nav aria-label="Editor sections" className="hidden xl:block">
          <ul className="sticky top-24 flex flex-col gap-1 rounded-2xl border border-white/[0.08] bg-graphite p-2">
            {SECTIONS.map((s) => {
              const bad = sectionHasError(errors, s.fields)
              return (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className={clsx(
                      'flex h-9 items-center justify-between rounded-lg px-3 text-sm transition-colors hover:bg-white/[0.05]',
                      bad ? 'text-plasma' : 'text-ice hover:text-bone',
                    )}
                  >
                    {s.label}
                    {bad ? <span aria-label="has errors" className="size-2 rounded-full bg-plasma" /> : null}
                  </a>
                </li>
              )
            })}
          </ul>
        </nav>
      </form>

      <Dialog
        open={pendingCategory != null}
        onClose={() => setPendingCategory(null)}
        title="Change category?"
        description="Specs belong to a category. The spec values you filled in will be cleared."
      >
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setPendingCategory(null)} data-autofocus>
            Keep category
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              switchCategory(pendingCategory!)
              setPendingCategory(null)
            }}
          >
            Change and clear specs
          </Button>
        </div>
      </Dialog>

      {product ? (
        <ConfirmDelete
          open={archiving}
          title={`Archive ${product.name}?`}
          body="It disappears from the store but stays here, with its orders and stock history. You can set it back to Draft or Active later."
          confirmLabel="Archive"
          inUseMessage="This product can’t be archived right now."
          onConfirm={() => archive.mutateAsync(product.id).then(() => resetField('status', { defaultValue: 'ARCHIVED' }))}
          onClose={() => setArchiving(false)}
        />
      ) : null}
      {guard.dialog}
    </div>
  )
}
