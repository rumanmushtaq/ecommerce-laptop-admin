'use client'

import { PackageX, RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { useMemo } from 'react'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { useAttributes } from '@/features/catalog/useAttributes'
import { useBrands } from '@/features/catalog/useBrands'
import { useCategories } from '@/features/catalog/useCategories'
import { useCatalogPermissions } from '@/features/catalog/usePermissions'
import { isApiError } from '@/lib/api'
import { ProductEditor } from './ProductEditor'
import { ProductView } from './ProductView'
import { emptyProduct, toFormValues } from './productForm'
import { useProduct } from './useProducts'

function EditorSkeleton() {
  return (
    <div aria-busy className="mx-auto flex max-w-6xl flex-col gap-6" role="status">
      <span className="sr-only">Loading product…</span>
      <span className="h-8 w-72 max-w-full animate-shimmer rounded-lg bg-white/[0.07]" />
      {[220, 160, 140].map((h, i) => (
        <span key={i} className="block animate-shimmer rounded-2xl border border-white/[0.06] bg-graphite" style={{ height: h }} />
      ))}
    </div>
  )
}

function Problem({ title, message, retry }: { title: string; message: string; retry?(): void }) {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center px-6 py-20 text-center">
      <span className="grid size-14 place-items-center rounded-2xl border border-white/10 bg-graphite text-ember">
        <PackageX aria-hidden className="size-6" />
      </span>
      <h1 className="mt-6 text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-mist">{message}</p>
      <div className="mt-8 flex gap-2">
        {retry ? (
          <Button variant="secondary" icon={<RefreshCw aria-hidden className="size-4" />} onClick={retry}>
            Try again
          </Button>
        ) : null}
        <Link
          href="/products"
          className="inline-flex h-10 items-center rounded-lg border border-white/10 bg-white/[0.04] px-4 text-sm font-medium hover:bg-white/[0.08]"
        >
          Back to products
        </Link>
      </div>
    </section>
  )
}

/** /products/new and /products/[id]: loads what the editor needs, then shows the editor or the read-only view. */
export function ProductScreen({ id }: { id?: string }) {
  const { me, canView, canEdit, canSeeCosts } = useCatalogPermissions()
  const product = useProduct(canView ? id : undefined)
  const categories = useCategories(canView)
  const brands = useBrands(canView)
  const attributes = useAttributes(product.data?.category.id)

  const ready =
    Boolean(categories.data && brands.data) && (!id || (product.data && (attributes.data || attributes.isError)))
  const defaults = useMemo(
    () => (product.data ? toFormValues(product.data, attributes.data?.items ?? []) : emptyProduct()),
    // only the first snapshot matters: useForm reads defaultValues once
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready],
  )

  if (!me) return null
  if (!canView || (!id && !canEdit)) return <ForbiddenView />
  if (isApiError(product.error) && product.error.status === 404)
    return <Problem title="Product not found" message="It may have been removed, or the link is wrong." />
  if (isApiError(product.error) && product.error.status === 403) return <ForbiddenView />
  const failed = product.error ?? (categories.data ? null : categories.error) ?? (brands.data ? null : brands.error)
  if (failed)
    return (
      <Problem
        title="Couldn’t load the product"
        message={failed.message}
        retry={() => {
          void product.refetch()
          void categories.refetch()
          void brands.refetch()
        }}
      />
    )
  if (!ready) return <EditorSkeleton />

  if (!canEdit && product.data) {
    return <ProductView product={product.data} attributes={attributes.data?.items ?? []} canSeeCosts={canSeeCosts} />
  }

  return (
    <ProductEditor
      key={product.data?.id ?? 'new'}
      product={product.data}
      defaults={defaults}
      categories={categories.data?.items ?? []}
      brands={brands.data?.items ?? []}
      canSeeCosts={canSeeCosts}
    />
  )
}
