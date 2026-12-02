import type { Metadata } from 'next'
import { CustomerDetail } from '@/features/customers/CustomerDetail'

export const metadata: Metadata = { title: 'Customer' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <CustomerDetail key={id} id={decodeURIComponent(id)} />
}
