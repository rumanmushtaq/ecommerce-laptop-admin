import type { Metadata } from 'next'
import { NewPurchaseOrder } from '@/features/purchasing/PurchaseOrderDetail'

export const metadata: Metadata = { title: 'New purchase order' }

export default function Page() {
  return <NewPurchaseOrder />
}
