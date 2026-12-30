'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { forgotPasswordSchema, type ForgotPasswordInput } from '@/shared'
import { ArrowLeft, MailCheck } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { TextField } from '@/components/form/TextField'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { useForgotPassword } from '@/features/auth/usePassword'
import { isApiError } from '@/lib/api'

const NEUTRAL_MESSAGE = "If an account exists for that email, we've sent a reset link."

function BackToLogin() {
  return (
    <Link
      href="/login"
      className="inline-flex items-center gap-1.5 self-center rounded text-[13px] text-mist underline-offset-4 transition-colors hover:text-ember-soft hover:underline"
    >
      <ArrowLeft aria-hidden className="size-3.5" />
      Back to sign in
    </Link>
  )
}

export function ForgotPasswordForm() {
  const forgot = useForgotPassword()
  /** The address we answered for (shown back so a typo is easy to spot). */
  const [sentTo, setSentTo] = useState<string | null>(null)

  const { control, handleSubmit, setError, formState, reset } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  })

  const onSubmit = handleSubmit((values) =>
    forgot.mutateAsync(values).then(
      () => setSentTo(values.email),
      (error: unknown) => {
        if (isApiError(error) && error.status === 429) {
          setError('root.server', {
            type: 'server',
            message: 'Too many reset requests. Wait a few minutes, then try again.',
          })
        } else {
          applyServerErrors(error, setError, ['email'])
        }
      },
    ),
  )

  if (sentTo) {
    return (
      <div className="mt-8 flex flex-col gap-6">
        <div className="rounded-2xl border border-white/[0.08] bg-graphite px-5 py-6">
          <span className="grid size-11 place-items-center rounded-xl border border-ember/30 bg-ember/10 text-ember">
            <MailCheck aria-hidden className="size-5" />
          </span>
          <p role="status" className="mt-4 text-[15px] font-medium text-bone">
            {NEUTRAL_MESSAGE}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-mist">
            Sent for <span className="break-all text-ice">{sentTo}</span>. The link works for 30 minutes and only once.
            Check your spam folder if it doesn&apos;t arrive.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            setSentTo(null)
            forgot.reset()
            reset()
          }}
        >
          Use a different email
        </Button>
        <BackToLogin />
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 flex flex-col gap-5" aria-label="Request a reset link">
      <TextField
        control={control}
        name="email"
        label="Email"
        type="email"
        autoComplete="username"
        placeholder="you@example.com"
        autoFocus
      />
      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}
      <Button type="submit" size="lg" loading={forgot.isPending} className="mt-1 w-full">
        {forgot.isPending ? 'Sending…' : 'Send reset link'}
      </Button>
      <BackToLogin />
    </form>
  )
}
