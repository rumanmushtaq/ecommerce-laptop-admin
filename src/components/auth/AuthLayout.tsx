import type { ReactNode } from 'react'
import { Logo } from '@/components/ui/Logo'

/** Two-column frame for the signed-out pages: brand panel (desktop) + a narrow form column. */
export function AuthLayout({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <main className="relative grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      {/* Brand side (desktop) */}
      <section
        aria-hidden
        className="relative hidden overflow-hidden border-r border-white/[0.08] bg-coal lg:flex lg:flex-col lg:justify-between lg:p-12"
      >
        <div className="pointer-events-none absolute -top-40 -left-40 size-[640px] rounded-full bg-[radial-gradient(circle,rgba(255,122,26,0.22),transparent_62%)]" />
        <div className="pointer-events-none absolute right-[-120px] bottom-[-160px] size-[520px] rounded-full bg-[radial-gradient(circle,rgba(255,77,31,0.12),transparent_65%)]" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '56px 56px',
            maskImage: 'radial-gradient(ellipse at 30% 40%, black, transparent 70%)',
          }}
        />
        <Logo className="relative self-start" />
        <div className="relative max-w-md">
          <p className="text-[12px] font-medium tracking-[0.22em] text-ember uppercase">Store control room</p>
          <p className="mt-4 font-serif text-5xl leading-[1.05] text-bone">
            Every laptop, order and rupee, <em className="text-ember-soft">in one place.</em>
          </p>
          <p className="mt-5 text-[15px] leading-relaxed text-mist">
            Products, stock, orders and your team — managed from the same dark, quiet panel.
          </p>
        </div>
        <p className="relative text-xs text-mist/70">© Elite IT Traders · Staff access only</p>
      </section>

      {/* Form side */}
      <section className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-[400px]">
          <Logo className="mb-10 lg:hidden" />
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description ? <p className="mt-1.5 text-sm text-mist">{description}</p> : null}
          {children}
        </div>
      </section>
    </main>
  )
}
