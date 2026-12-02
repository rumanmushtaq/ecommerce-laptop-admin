'use client'

import { useParams } from 'next/navigation'
import { ProductScreen } from '@/features/products/ProductScreen'

export default function ProductPage() {
  const { id } = useParams<{ id: string }>()
  return <ProductScreen key={id} id={id} />
}
