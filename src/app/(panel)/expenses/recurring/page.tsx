import type { Metadata } from 'next'
import { RecurringPage } from '@/features/expenses/RecurringPage'

export const metadata: Metadata = { title: 'Recurring expenses' }

export default function Page() {
  return <RecurringPage />
}
