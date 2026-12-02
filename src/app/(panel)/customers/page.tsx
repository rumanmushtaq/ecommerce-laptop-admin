import type { Metadata } from 'next'
import { Suspense } from 'react'
import { CustomersPage } from '@/features/customers/CustomersPage'

export const metadata: Metadata = { title: 'Customers' }

export default function Page() {
  // Search, filter and sort live in the URL (useSearchParams): the page renders on the client
  return (
    <Suspense fallback={null}>
      <CustomersPage />
    </Suspense>
  )
}
