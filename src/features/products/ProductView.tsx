'use client'

import { formatPKR, type AttributeDto, type ProductDetail } from '@/shared'
import { clsx } from 'clsx'
import { ArrowLeft, ArrowUpRight, Eye, Star } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Section, Thumb } from '@/features/catalog/ui'
import { formatDateTime } from '@/lib/format'
import { StatusBadge } from './StatusBadge'

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-mist">{label}</dt>
      <dd className="mt-0.5 text-sm break-words text-bone">{children ?? <span className="text-mist">—</span>}</dd>
    </div>
  )
}

/** The product page for roles without catalog.edit: everything visible, nothing editable. */
export function ProductView({ product, attributes, canSeeCosts }: { product: ProductDetail; attributes: AttributeDto[]; canSeeCosts: boolean }) {
  const order = new Map(attributes.map((a, i) => [a.id, i]))
  const specs = [...product.attributes].sort((a, b) => (order.get(a.attributeId) ?? 99) - (order.get(b.attributeId) ?? 99))
  const images = [...product.images].sort((a, b) => a.sortOrder - b.sortOrder)

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="min-w-0">
        <Link href="/products" className="inline-flex items-center gap-1.5 text-[13px] text-mist transition-colors hover:text-ember">
          <ArrowLeft aria-hidden className="size-3.5" /> Products
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-[26px] leading-tight font-semibold tracking-tight">{product.name}</h1>
          <StatusBadge status={product.status} />
          {product.featured ? (
            <span className="inline-flex items-center gap-1 text-[13px] text-ember">
              <Star aria-hidden className="size-3.5 fill-ember" /> Featured
            </span>
          ) : null}
        </div>
        <p className="mt-2 inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-graphite px-3 py-1.5 text-[13px] text-mist">
          <Eye aria-hidden className="size-4" /> View only. Your role can’t edit the catalog.
        </p>
      </div>

      <Section id="basics" title="Basics">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Item label="Slug">
            <span className="font-mono text-[13px]">{product.slug}</span>
          </Item>
          <Item label="Brand">{product.brand.name}</Item>
          <Item label="Category">
            {product.category.name} › {product.subcategory.name}
          </Item>
          <Item label="Badge">{product.badge}</Item>
          <Item label="Rating">
            {product.reviewCount ? `${product.rating.toFixed(1)} from ${product.reviewCount} reviews` : 'No reviews yet'}
          </Item>
          <Item label="Last updated">{formatDateTime(product.updatedAt)}</Item>
          <div className="sm:col-span-2 lg:col-span-3">
            <Item label="Short blurb">{product.blurb}</Item>
          </div>
          {product.description ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <Item label="Description">
                <span className="whitespace-pre-line text-ice">{product.description}</span>
              </Item>
            </div>
          ) : null}
        </dl>
      </Section>

      <Section id="photos" title="Photos" description={`${images.length} ${images.length === 1 ? 'photo' : 'photos'}`}>
        {images.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {images.map((img, i) => (
              <li key={img.id} className="flex flex-col gap-1.5">
                <Thumb url={img.url} alt={img.alt ?? `Photo ${i + 1}`} size={120} className="aspect-square h-auto! w-full! rounded-xl" />
                <span className="truncate text-[12px] text-mist">{img.variantSku ?? (i === 0 ? 'Cover' : img.alt ?? '')}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-mist">No photos.</p>
        )}
      </Section>

      <Section id="specs" title="Specs">
        {specs.length ? (
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {specs.map((s) => (
              <Item key={s.attributeId} label={s.name}>
                {s.value === 'true' ? 'Yes' : s.value === 'false' ? 'No' : s.value}
                {s.unit && s.value !== 'true' && s.value !== 'false' ? ` ${s.unit}` : ''}
              </Item>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-mist">No specs filled in.</p>
        )}
      </Section>

      <Section id="variants" title="Variants" description={`${product.variants.length} ${product.variants.length === 1 ? 'variant' : 'variants'}`}>
        <ul className="flex flex-col gap-3">
          {product.variants.map((v) => {
            const low = v.stock <= v.lowStockAt
            const options = [v.options.color, v.options.memory, v.options.storage].filter(Boolean).join(' · ')
            return (
              <li key={v.id} aria-label={`Variant ${v.sku}`} className="rounded-xl border border-white/[0.08] bg-coal/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0">
                    <span className="font-medium text-bone">{v.name}</span>{' '}
                    <span className="font-mono text-[12px] text-mist">{v.sku}</span>
                    {!v.active ? <span className="ml-2 text-[12px] text-mist">(inactive)</span> : null}
                  </p>
                  <Link
                    href={`/inventory?q=${encodeURIComponent(v.sku)}`}
                    className="inline-flex items-center gap-1 text-[13px] text-ice underline-offset-4 hover:text-ember hover:underline"
                  >
                    Inventory <ArrowUpRight aria-hidden className="size-3.5" />
                  </Link>
                </div>
                <dl className={clsx('mt-3 grid grid-cols-2 gap-3', canSeeCosts ? 'sm:grid-cols-5' : 'sm:grid-cols-4')}>
                  <Item label="Options">{options || null}</Item>
                  <Item label="Price">{formatPKR(v.price)}</Item>
                  <Item label="Compare-at">{v.compareAtPrice != null ? formatPKR(v.compareAtPrice) : null}</Item>
                  {canSeeCosts ? <Item label="Cost price">{v.costPrice != null ? formatPKR(v.costPrice) : null}</Item> : null}
                  <Item label="Stock">
                    <span className={clsx('tabular-nums', low && 'text-volt')}>
                      {v.stock}
                      {low ? ' · low' : ''}
                    </span>
                  </Item>
                </dl>
              </li>
            )
          })}
        </ul>
      </Section>
    </div>
  )
}
