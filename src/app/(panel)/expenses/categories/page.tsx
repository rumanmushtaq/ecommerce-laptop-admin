import type { Metadata } from 'next'
import { CategoriesPage } from '@/features/expenses/CategoriesPage'

export const metadata: Metadata = { title: 'Expense categories' }

export default function Page() {
  return <CategoriesPage />
}
