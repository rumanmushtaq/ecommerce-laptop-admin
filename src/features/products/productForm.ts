import { zodResolver } from '@hookform/resolvers/zod'
import {
  productSchema,
  type AttributeDto,
  type ProductDetail,
  type ProductInput,
  type ProductParsed,
  type variantInputSchema,
} from '@/shared'
import type { FieldErrors, Resolver, UseFormSetError } from 'react-hook-form'
import type { z } from 'zod'
import { isApiError } from '@/lib/api'

export type VariantFormValue = z.input<typeof variantInputSchema>

/** Everything on the editor page. `categoryId` only drives the subcategory and spec lists; it is not sent. */
export interface ProductFormValues {
  categoryId: string
  subcategoryId: string
  brandId: string
  name: string
  slug: string
  blurb: string
  description: string
  status: ProductParsed['status']
  featured: boolean
  badge: string
  /** One row per spec of the chosen category, in the category's order. Empty value = not set (not sent). */
  attributes: { attributeId: string; value: string }[]
  images: { url: string; publicId?: string; alt: string; variantSku: string }[]
  variants: VariantFormValue[]
}

export const emptyVariant = (): VariantFormValue => ({
  sku: '',
  name: '',
  options: { color: '', memory: '', storage: '' },
  price: undefined as unknown as number,
  compareAtPrice: null,
  costPrice: undefined,
  lowStockAt: 3,
  active: true,
})

/** One row per category spec, carrying over values already set (by attribute id). */
export function alignAttributes(attributes: AttributeDto[], current: { attributeId: string; value: string }[]) {
  const values = new Map(current.map((a) => [a.attributeId, a.value]))
  return attributes.map((a) => ({ attributeId: a.id, value: values.get(a.id) ?? '' }))
}

export function emptyProduct(): ProductFormValues {
  return {
    categoryId: '',
    subcategoryId: '',
    brandId: '',
    name: '',
    slug: '',
    blurb: '',
    description: '',
    status: 'DRAFT',
    featured: false,
    badge: '',
    attributes: [],
    images: [],
    variants: [emptyVariant()],
  }
}

export function toFormValues(p: ProductDetail, attributes: AttributeDto[]): ProductFormValues {
  return {
    categoryId: p.category.id,
    subcategoryId: p.subcategory.id,
    brandId: p.brand.id,
    name: p.name,
    slug: p.slug,
    blurb: p.blurb,
    description: p.description ?? '',
    status: p.status,
    featured: p.featured,
    badge: p.badge ?? '',
    attributes: alignAttributes(attributes, p.attributes.map((a) => ({ attributeId: a.attributeId, value: a.value }))),
    images: [...p.images]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((img) => ({ url: img.url, ...(img.publicId ? { publicId: img.publicId } : {}), alt: img.alt ?? '', variantSku: img.variantSku ?? '' })),
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      name: v.name,
      options: { color: v.options.color ?? '', memory: v.options.memory ?? '', storage: v.options.storage ?? '' },
      price: v.price,
      compareAtPrice: v.compareAtPrice,
      // always present (even undefined) so the cost input, when shown, doesn't make the form dirty on load
      costPrice: v.costPrice,
      lowStockAt: v.lowStockAt,
      active: v.active,
    })),
  }
}

/** Form index of each spec row that is sent (empty ones are left out of the body). */
export const sentAttributeIndexes = (values: Pick<ProductFormValues, 'attributes'>) =>
  values.attributes.flatMap((a, i) => (a.value.trim() ? [i] : []))

/** The request body for this form: drops UI-only fields and unset specs. */
export function toPayload(values: ProductFormValues): ProductInput {
  const { categoryId: _category, attributes, images, ...rest } = values
  void _category
  return {
    ...rest,
    attributes: attributes.filter((a) => a.value.trim()).map((a) => ({ attributeId: a.attributeId, value: a.value.trim() })),
    images: images.map((img) => ({ ...img, variantSku: img.variantSku.trim() ? img.variantSku : undefined })),
  }
}

/** "Required" instead of zod's "expected number, received undefined" for empty number inputs. */
const baseResolver = zodResolver(productSchema, {
  error: (issue) => (issue.code === 'invalid_type' && issue.input === undefined ? 'Required' : undefined),
})

/**
 * zod resolver for the editor: validates the request body, then moves spec errors back from
 * body indexes (only filled specs are sent) to the form's rows.
 */
export const productResolver: Resolver<ProductFormValues, unknown, ProductParsed> = async (values, context, options) => {
  const result = await baseResolver(toPayload(values) as never, context, options as never)
  const attributeErrors = (result.errors as FieldErrors<ProductInput>)?.attributes
  if (attributeErrors && Array.isArray(attributeErrors)) {
    const indexes = sentAttributeIndexes(values)
    const moved: unknown[] = []
    attributeErrors.forEach((error, i) => {
      if (error) moved[indexes[i] ?? i] = error
    })
    ;(result.errors as Record<string, unknown>).attributes = moved
  }
  return result as unknown as Awaited<ReturnType<Resolver<ProductFormValues, unknown, ProductParsed>>>
}

const FIELD_PATTERNS = [
  /^(name|slug|blurb|description|status|featured|badge|brandId|subcategoryId|images|variants|attributes)$/,
  /^variants\.\d+\.(sku|name|price|compareAtPrice|costPrice|lowStockAt|active|options\.(color|memory|storage))$/,
  /^images\.\d+\.(url|alt|variantSku)$/,
  /^attributes\.\d+\.value$/,
]

/**
 * Puts an API error on the editor: `fields` paths (`slug`, `variants.2.sku`, `attributes.1.value`, `images`)
 * go under their inputs, spec indexes are mapped from the body back to the form rows, and anything
 * else becomes the form-level message.
 */
export function applyProductErrors(error: unknown, setError: UseFormSetError<ProductFormValues>, sentIndexes: number[]) {
  if (!isApiError(error)) {
    setError('root.server', { type: 'server', message: 'Something went wrong. Try again.' })
    return
  }
  let placed = false
  for (const [rawPath, message] of Object.entries(error.fields ?? {})) {
    let path = rawPath
    const spec = /^attributes\.(\d+)\.(value|attributeId)$/.exec(rawPath)
    if (spec) path = `attributes.${sentIndexes[Number(spec[1])] ?? Number(spec[1])}.value`
    if (!FIELD_PATTERNS.some((p) => p.test(path))) continue
    setError(path as never, { type: 'server', message }, { shouldFocus: !placed })
    placed = true
  }
  if (!placed && error.code === 'SLUG_TAKEN') {
    setError('slug', { type: 'server', message: error.message }, { shouldFocus: true })
    placed = true
  }
  if (!placed) setError('root.server', { type: 'server', message: error.message })
}
