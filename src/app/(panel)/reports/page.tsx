import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ProfitPage } from '@/features/reports/ProfitPage'

export const metadata: Metadata = { title: 'Reports' }

export default function Page() {
  // The end month lives in the URL (useSearchParams): the page renders on the client
  return (
    <Suspense fallback={null}>
      <ProfitPage />
    </Suspense>
  )
}
