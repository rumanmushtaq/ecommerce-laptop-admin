import type { Metadata } from 'next'
import { ContentPage } from '@/features/content/ContentPage'

export const metadata: Metadata = { title: 'Site content' }

export default function Page() {
  return <ContentPage />
}
