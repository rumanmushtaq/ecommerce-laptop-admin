import type { Metadata } from 'next'

// absolute: the Products layout above sets a plain title, which stops the root '%s · Noctis Admin' template here
export const metadata: Metadata = { title: { absolute: 'New product · Noctis Admin' } }

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
