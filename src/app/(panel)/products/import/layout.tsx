import type { Metadata } from 'next'

// absolute: see products/new/layout.tsx
export const metadata: Metadata = { title: { absolute: 'Upload sheet · Elite IT Traders Admin' } }

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
