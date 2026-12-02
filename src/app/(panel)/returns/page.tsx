import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ReturnsPage } from '@/features/returns/ReturnsPage'

export const metadata: Metadata = { title: 'Returns' }

export default function Page() {
  // Tab and search live in the URL (useSearchParams): the page renders on the client
  return (
    <Suspense fallback={null}>
      <ReturnsPage />
    </Suspense>
  )
}
