import type { Metadata } from 'next'
import { Suspense } from 'react'
import { InventoryPage } from '@/features/inventory/InventoryPage'

export const metadata: Metadata = { title: 'Inventory' }

export default function Page() {
  // Filters live in the URL (useSearchParams): the page renders on the client
  return (
    <Suspense fallback={null}>
      <InventoryPage />
    </Suspense>
  )
}
