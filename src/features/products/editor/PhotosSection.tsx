'use client'

import { useFieldArray, useFormState, useWatch, type Control } from 'react-hook-form'
import { SelectField } from '@/components/form/SelectField'
import { TextField } from '@/components/form/TextField'
import { MultiImageUpload } from '@/components/upload/ImageUpload'
import { Section } from '@/features/catalog/ui'
import type { ProductFormValues } from '../productForm'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the form's transformed output type
type FormControl = Control<ProductFormValues, unknown, any>

/** Photos (useFieldArray): upload, order, alt text and an optional link to one variant. */
export function PhotosSection({ control }: { control: FormControl }) {
  const { fields, append, update, remove, move } = useFieldArray({ control, name: 'images' })
  const images = useWatch({ control, name: 'images' })
  const variants = useWatch({ control, name: 'variants' })
  const { errors } = useFormState({ control, name: 'images' })
  const error = errors.images?.message ?? errors.images?.root?.message

  const skus = [...new Set((variants ?? []).map((v) => (v.sku ?? '').trim().toUpperCase()).filter(Boolean))]
  const variantOptions = [{ value: '', label: 'All variants' }, ...skus.map((s) => ({ value: s, label: s }))]

  return (
    <Section id="photos" title="Photos" description="Up to 20. Active products need at least one.">
      <MultiImageUpload
        folder="products"
        label="Product photos"
        items={fields}
        getKey={(item) => item.id}
        onAdd={(ref) => append({ url: ref.url, ...(ref.publicId ? { publicId: ref.publicId } : {}), alt: '', variantSku: '' })}
        onReplace={(index, ref) => {
          const current = images?.[index]
          update(index, { alt: current?.alt ?? '', variantSku: current?.variantSku ?? '', url: ref.url, ...(ref.publicId ? { publicId: ref.publicId } : {}) })
        }}
        onRemove={remove}
        onMove={move}
        error={error}
        renderExtra={(index) => {
          const linked = images?.[index]?.variantSku
          const options = linked && !skus.includes(linked) ? [...variantOptions, { value: linked, label: `${linked} (not in variants)` }] : variantOptions
          return (
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField control={control} name={`images.${index}.alt`} label={`Alt text, photo ${index + 1}`} placeholder="What the photo shows" />
              <SelectField control={control} name={`images.${index}.variantSku`} label={`Variant, photo ${index + 1}`} options={options} />
            </div>
          )
        }}
      />
    </Section>
  )
}
