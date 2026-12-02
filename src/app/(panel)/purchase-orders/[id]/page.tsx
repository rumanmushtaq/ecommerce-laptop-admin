import type { Metadata } from 'next'
import { PurchaseOrderDetail } from '@/features/purchasing/PurchaseOrderDetail'

export const metadata: Metadata = { title: 'Purchase order' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <PurchaseOrderDetail key={id} id={decodeURIComponent(id)} />
}
