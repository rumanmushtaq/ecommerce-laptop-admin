import { SearchX } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { Logo } from '@/components/ui/Logo'

export const metadata: Metadata = { title: 'Page not found' }

/** Any URL the admin doesn't have: same look as the panel's forbidden page, with a way back. */
export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <section aria-labelledby="not-found-title" className="flex max-w-md flex-col items-center text-center" data-testid="not-found">
        <Logo />
        <span className="mt-10 grid size-14 place-items-center rounded-2xl border border-white/10 bg-graphite text-ember">
          <SearchX aria-hidden className="size-6" />
        </span>
        <h1 id="not-found-title" className="mt-6 text-2xl font-semibold tracking-tight">
          This page doesn&apos;t exist
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-mist">The link may be old or mistyped. Everything in the panel is one click from the overview.</p>
        <Link
          href="/"
          className="mt-8 inline-flex h-10 items-center rounded-lg border border-white/10 bg-white/[0.04] px-4 text-sm font-medium transition-colors hover:bg-white/[0.08]"
        >
          Back to overview
        </Link>
      </section>
    </main>
  )
}
