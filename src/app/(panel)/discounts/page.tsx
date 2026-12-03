import type { Metadata } from 'next'
import { Suspense } from 'react'
import { DiscountsPage } from '@/features/discounts/DiscountsPage'

export const metadata: Metadata = { title: 'Discount codes' }

export default function Page() {
  // Tab and search live in the URL (useSearchParams): the page renders on the client
  return (
    <Suspense fallback={null}>
      <DiscountsPage />
    </Suspense>
  )
}
