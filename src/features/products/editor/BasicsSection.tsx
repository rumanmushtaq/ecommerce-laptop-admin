'use client'

import { PRODUCT_STATUSES, type BrandDto, type CategoryNode } from '@/shared'
import { ChevronDown } from 'lucide-react'
import { useId } from 'react'
import { Controller, useWatch, type Control } from 'react-hook-form'
import { describedBy, FieldShell, inputClass } from '@/components/form/Field'
import { SelectField } from '@/components/form/SelectField'
import { SwitchField } from '@/components/form/SwitchField'
import { TextAreaField } from '@/components/form/TextAreaField'
import { TextField } from '@/components/form/TextField'
import { SlugField } from '@/features/catalog/SlugField'
import { Section } from '@/features/catalog/ui'
import type { ProductFormValues } from '../productForm'
import { STATUS_LABELS } from '../StatusBadge'

const STATUS_OPTIONS = PRODUCT_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))

interface BasicsSectionProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the form's transformed output type
  control: Control<ProductFormValues, unknown, any>
  categories: CategoryNode[]
  brands: BrandDto[]
  /** The user picked another category: the editor decides (it may ask before clearing specs). */
  onCategoryRequest(next: string): void
}

/** Category select that asks the editor before switching (the specs depend on it). */
function CategorySelect({ control, categories, onCategoryRequest }: Omit<BasicsSectionProps, 'brands'>) {
  const id = useId()
  return (
    <Controller
      control={control}
      name="categoryId"
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message
        return (
          <FieldShell id={id} label="Category" error={error}>
            <div className="relative">
              <select
                id={id}
                ref={field.ref}
                name={field.name}
                value={field.value}
                onChange={(e) => onCategoryRequest(e.target.value)}
                onBlur={field.onBlur}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy(id, error)}
                className={`${inputClass(Boolean(error))} appearance-none pr-10`}
              >
                <option value="" className="bg-graphite">
                  Choose a category
                </option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id} className="bg-graphite">
                    {c.name}
                    {c.active ? '' : ' (hidden)'}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-mist" />
            </div>
          </FieldShell>
        )
      }}
    />
  )
}

export function BasicsSection({ control, categories, brands, onCategoryRequest }: BasicsSectionProps) {
  const categoryId = useWatch({ control, name: 'categoryId' })
  const category = categories.find((c) => c.id === categoryId)
  const subOptions = [
    { value: '', label: category ? 'Choose a subcategory' : 'Pick a category first' },
    ...(category?.subcategories.map((s) => ({ value: s.id, label: s.active ? s.name : `${s.name} (hidden)` })) ?? []),
  ]
  const brandOptions = [{ value: '', label: 'Choose a brand' }, ...brands.map((b) => ({ value: b.id, label: b.name }))]

  return (
    <Section id="basics" title="Basics" description="What the product is, where it lives in the store and whether shoppers can see it.">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="flex min-w-0 flex-col gap-4">
          <TextField control={control} name="name" label="Name" placeholder="e.g. ASUS ROG Zephyrus G14" autoComplete="off" />
          <SlugField control={control} name="slug" from="name" prefix="noctis.pk/products/" />
          <TextAreaField control={control} name="blurb" label="Short blurb" rows={2} maxLength={240} hint="One or two lines for product cards." />
          <TextAreaField control={control} name="description" label="Description" rows={6} maxLength={5000} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <SelectField control={control} name="status" label="Status" options={STATUS_OPTIONS} hint="Active products are visible in the store." />
          <SwitchField control={control} name="featured" label="Featured" description="Shown on the home page." />
          <TextField control={control} name="badge" label="Badge (optional)" placeholder="e.g. New, -10%" />
          <SelectField control={control} name="brandId" label="Brand" options={brandOptions} />
          <CategorySelect control={control} categories={categories} onCategoryRequest={onCategoryRequest} />
          <SelectField control={control} name="subcategoryId" label="Subcategory" options={subOptions} disabled={!category} />
        </div>
      </div>
    </Section>
  )
}
