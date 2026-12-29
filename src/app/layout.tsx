import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono, Instrument_Serif } from 'next/font/google'
import { InlineScript } from '@/components/InlineScript'
import { EARLY_SUBMIT_SCRIPT } from '@/lib/early-submit-script'
import { Providers } from './providers'
import './globals.css'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist', display: 'swap' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono', display: 'swap' })
const instrument = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-instrument',
  display: 'swap',
})

export const metadata: Metadata = {
  title: { default: 'Elite IT Traders Admin', template: '%s · Elite IT Traders Admin' },
  description: 'Elite IT Traders store administration',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: '#0a0a0b',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geist.variable} ${geistMono.variable} ${instrument.variable}`}
      style={{ backgroundColor: '#0a0a0b', colorScheme: 'dark' }}
    >
      <head>
        <InlineScript code={EARLY_SUBMIT_SCRIPT} />
      </head>
      <body style={{ backgroundColor: '#0a0a0b', color: '#f5f3f0' }}>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
