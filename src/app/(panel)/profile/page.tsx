'use client'

import { ROLE_LABELS } from '@/shared'
import { KeyRound, Mail, UserRound } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { RoleBadge } from '@/components/ui/RoleBadge'
import { useMe } from '@/features/auth/useMe'
import { ChangePasswordForm } from '@/features/auth/ChangePasswordForm'

export default function ProfilePage() {
  const { data: me } = useMe()
  if (!me) return null

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader eyebrow="Account" title="Profile" description="Your details and sign-in password." />

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section aria-labelledby="details-title" className="rounded-2xl border border-white/[0.08] bg-graphite">
          <h2 id="details-title" className="border-b border-white/[0.08] px-5 py-4 text-sm font-semibold sm:px-6">
            Your details
          </h2>
          <dl className="divide-y divide-white/[0.06]">
            <div className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-center sm:gap-6 sm:px-6">
              <dt className="flex w-32 shrink-0 items-center gap-2 text-[13px] text-mist">
                <UserRound aria-hidden className="size-4" /> Name
              </dt>
              <dd className="text-[15px] font-medium text-bone" data-testid="profile-name">
                {me.name}
              </dd>
            </div>
            <div className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-center sm:gap-6 sm:px-6">
              <dt className="flex w-32 shrink-0 items-center gap-2 text-[13px] text-mist">
                <Mail aria-hidden className="size-4" /> Email
              </dt>
              <dd className="break-all text-[15px] text-ice" data-testid="profile-email">
                {me.email}
              </dd>
            </div>
            <div className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-center sm:gap-6 sm:px-6">
              <dt className="flex w-32 shrink-0 items-center gap-2 text-[13px] text-mist">
                <KeyRound aria-hidden className="size-4" /> Role
              </dt>
              <dd className="flex flex-wrap items-center gap-2.5">
                <RoleBadge role={me.role} />
                <span className="text-[13px] text-mist">
                  {me.role === 'OWNER'
                    ? 'Full access to every section.'
                    : `Only the store owner can change the ${ROLE_LABELS[me.role].toLowerCase()} role.`}
                </span>
              </dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby="password-title" className="rounded-2xl border border-white/[0.08] bg-graphite">
          <div className="border-b border-white/[0.08] px-5 py-4 sm:px-6">
            <h2 id="password-title" className="text-sm font-semibold">
              Change password
            </h2>
            <p className="mt-1 text-[13px] text-mist">You stay signed in here; other devices are signed out.</p>
          </div>
          <div className="px-5 py-5 sm:px-6">
            <ChangePasswordForm />
          </div>
        </section>
      </div>
    </div>
  )
}
