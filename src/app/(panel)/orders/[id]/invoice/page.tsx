import type { Metadata } from 'next'
import { OrderInvoice } from '@/features/orders/OrderInvoice'

export const metadata: Metadata = { title: 'Invoice' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <OrderInvoice key={id} id={decodeURIComponent(id)} />
}
