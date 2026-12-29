import type { Metadata } from 'next'

// absolute: the Products layout above sets a plain title, which stops the root '%s · Elite IT Traders Admin' template here
export const metadata: Metadata = { title: { absolute: 'New product · Elite IT Traders Admin' } }

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
