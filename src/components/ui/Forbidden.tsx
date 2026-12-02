import { ShieldAlert } from 'lucide-react'
import Link from 'next/link'

/** Shown when the signed-in role cannot open a page (or the API answers 403). */
export function ForbiddenView() {
  return (
    <section
      aria-labelledby="forbidden-title"
      className="mx-auto flex max-w-md flex-col items-center px-6 py-20 text-center"
    >
      <span className="grid size-14 place-items-center rounded-2xl border border-white/10 bg-graphite text-ember">
        <ShieldAlert aria-hidden className="size-6" />
      </span>
      <h1 id="forbidden-title" className="mt-6 text-2xl font-semibold tracking-tight">
        You don&apos;t have access here
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-mist">
        Your role can&apos;t open this page. If you need it, ask the store owner to change your role.
      </p>
      <Link
        href="/"
        className="mt-8 inline-flex h-10 items-center rounded-lg border border-white/10 bg-white/[0.04] px-4 text-sm font-medium transition-colors hover:bg-white/[0.08]"
      >
        Back to overview
      </Link>
    </section>
  )
}
