'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { clsx } from 'clsx'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { FieldValues, Resolver } from 'react-hook-form'
import type { z } from 'zod'

const TABS = [
  { href: '/expenses', label: 'Expenses' },
  { href: '/expenses/categories', label: 'Categories' },
  { href: '/expenses/recurring', label: 'Recurring' },
] as const

/** Expenses / Categories / Recurring sub-pages, drawn as tabs (each is its own URL). */
export function ExpenseTabs() {
  const pathname = usePathname()
  return (
    <nav aria-label="Expenses sections" className="nx-scroll -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex w-max gap-1 border-b border-white/[0.08]">
        {TABS.map((t) => {
          const current = pathname === t.href
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={current ? 'page' : undefined}
                className={clsx(
                  '-mb-px inline-flex h-10 items-center border-b-2 px-3 text-[13.5px] font-medium whitespace-nowrap transition-colors',
                  current ? 'border-ember text-bone' : 'border-transparent text-mist hover:text-bone',
                )}
              >
                {t.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/** Category name with its colour dot. */
export function CategoryChip({ name, color, className }: { name: string; color: string; className?: string }) {
  return (
    <span
      data-category={name}
      className={clsx(
        'inline-flex h-6 max-w-full min-w-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-2.5 text-xs font-medium text-ice',
        className,
      )}
    >
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />
      <span className="truncate">{name}</span>
    </span>
  )
}

/**
 * zodResolver with friendly text for number inputs left empty ("Enter an amount" instead of zod's
 * "expected number, received undefined"): empty numbers are validated as 0 so the schema's own min() message shows.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any zod object schema
export function emptyNumbersResolver<TIn extends FieldValues, TOut>(schema: z.ZodType<TOut, any>, numberFields: readonly (keyof TIn)[]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- zodResolver's overloads don't take a generic schema type
  const base = zodResolver(schema as any) as unknown as Resolver<TIn, unknown, TOut>
  const resolver: Resolver<TIn, unknown, TOut> = (values, context, options) => {
    const prepared = { ...values }
    for (const key of numberFields) {
      const v = prepared[key] as unknown
      if (typeof v !== 'number' || !Number.isFinite(v)) (prepared as Record<keyof TIn, unknown>)[key] = 0
    }
    return base(prepared, context, options)
  }
  return resolver
}
