'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { resetPasswordSchema } from '@/shared'
import { CircleCheck, LinkIcon } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { TextField } from '@/components/form/TextField'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { useResetPassword } from '@/features/auth/usePassword'
import { isApiError } from '@/lib/api'

/** The new password follows the API's rule; the confirmation is checked here only. */
const resetFormSchema = z
  .object({
    password: resetPasswordSchema.shape.password,
    confirmPassword: z.string().min(1, 'Type the new password again'),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' })
type ResetFormValues = z.infer<typeof resetFormSchema>

const linkClass =
  'inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg px-5 text-[15px] font-medium transition-colors'

function ExpiredLink() {
  return (
    <div className="mt-8 flex flex-col gap-6">
      <div className="rounded-2xl border border-white/[0.08] bg-graphite px-5 py-6">
        <span className="grid size-11 place-items-center rounded-xl border border-plasma/30 bg-plasma/10 text-plasma">
          <LinkIcon aria-hidden className="size-5" />
        </span>
        <h2 className="mt-4 text-[15px] font-semibold text-bone">This reset link has expired</h2>
        <p className="mt-2 text-sm leading-relaxed text-mist">
          Reset links work once and only for 30 minutes. Ask for a new one and use the latest email.
        </p>
      </div>
      <Link
        href="/forgot-password"
        className={`${linkClass} bg-ember text-ink shadow-[0_0_0_1px_rgba(255,122,26,0.4),0_8px_24px_-8px_rgba(255,122,26,0.55)] hover:bg-ember-soft`}
      >
        Request a new link
      </Link>
      <Link href="/login" className="self-center text-[13px] text-mist underline-offset-4 hover:text-ember-soft hover:underline">
        Back to sign in
      </Link>
    </div>
  )
}

function ResetDone() {
  return (
    <div className="mt-8 flex flex-col gap-6">
      <div className="rounded-2xl border border-white/[0.08] bg-graphite px-5 py-6">
        <span className="grid size-11 place-items-center rounded-xl border border-emerald-400/30 bg-emerald-400/10 text-emerald-400">
          <CircleCheck aria-hidden className="size-5" />
        </span>
        <p role="status" className="mt-4 text-[15px] font-semibold text-bone">
          Your password has been changed.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-mist">
          For safety we signed you out everywhere. Sign in with your new password.
        </p>
      </div>
      <Link
        href="/login"
        className={`${linkClass} bg-ember text-ink shadow-[0_0_0_1px_rgba(255,122,26,0.4),0_8px_24px_-8px_rgba(255,122,26,0.55)] hover:bg-ember-soft`}
      >
        Go to sign in
      </Link>
    </div>
  )
}

export function ResetPasswordForm() {
  const params = useSearchParams()
  const token = params.get('token') ?? ''
  const tokenLooksValid = resetPasswordSchema.shape.token.safeParse(token).success
  const resetPassword = useResetPassword()

  const { control, handleSubmit, setError, formState } = useForm<ResetFormValues>({
    resolver: zodResolver(resetFormSchema),
    defaultValues: { password: '', confirmPassword: '' },
  })

  const tokenRejected =
    isApiError(resetPassword.error) &&
    (resetPassword.error.code === 'INVALID_TOKEN' || Boolean(resetPassword.error.fields?.token))

  if (!tokenLooksValid || tokenRejected) return <ExpiredLink />
  if (resetPassword.isSuccess) return <ResetDone />

  const onSubmit = handleSubmit((values) =>
    resetPassword.mutateAsync({ token, password: values.password }).then(undefined, (error: unknown) => {
      if (isApiError(error) && (error.code === 'INVALID_TOKEN' || error.fields?.token)) return // shown as ExpiredLink
      if (isApiError(error) && error.status === 429) {
        setError('root.server', { type: 'server', message: 'Too many attempts. Wait a minute, then try again.' })
        return
      }
      applyServerErrors(error, setError, ['password'])
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 flex flex-col gap-5" aria-label="Set a new password">
      <TextField
        control={control}
        name="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters."
        autoFocus
      />
      <TextField
        control={control}
        name="confirmPassword"
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
      />
      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}
      <Button type="submit" size="lg" loading={resetPassword.isPending} className="mt-1 w-full">
        {resetPassword.isPending ? 'Saving…' : 'Set new password'}
      </Button>
    </form>
  )
}
