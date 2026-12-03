import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ExpensesPage } from '@/features/expenses/ExpensesPage'

export const metadata: Metadata = { title: 'Expenses' }

export default function Page() {
  // Filters live in the URL (useSearchParams): the page renders on the client
  return (
    <Suspense fallback={null}>
      <ExpensesPage />
    </Suspense>
  )
}
