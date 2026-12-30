'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { loginSchema, type LoginInput } from '@/shared'
import { CircleAlert, Clock } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { TextField } from '@/components/form/TextField'
import { Button } from '@/components/ui/Button'
import { useLogin } from '@/features/auth/useMe'
import { isApiError } from '@/lib/api'
import { safeNext } from '@/lib/safe-next'

export function LoginForm() {
  const router = useRouter()
  const params = useSearchParams()
  const login = useLogin()

  const { control, handleSubmit, setError, formState } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  const onSubmit = handleSubmit((values) =>
    login.mutateAsync(values).then(
      () => router.replace(safeNext(params.get('next'))),
      (error: unknown) => {
        if (isApiError(error) && (error.code === 'INVALID_CREDENTIALS' || error.status === 401)) {
          setError('root.server', { type: 'server', message: 'Wrong email or password.' })
        } else if (isApiError(error) && error.status === 429) {
          setError('root.server', {
            type: 'server',
            message: 'Too many sign-in attempts. Wait a minute, then try again.',
          })
        } else {
          applyServerErrors(error, setError, ['email', 'password'])
        }
      },
    ),
  )

  const serverError = formState.errors.root?.server?.message
  const expired = params.has('expired') && !serverError && !login.isPending

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 flex flex-col gap-5" aria-label="Sign in">
      {expired ? (
        <p className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-3 text-sm text-ice">
          <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-mist" />
          Your session ended. Sign in again to continue.
        </p>
      ) : null}

      <TextField
        control={control}
        name="email"
        label="Email"
        type="email"
        autoComplete="username"
        placeholder="you@example.com"
        autoFocus
      />
      <div className="flex flex-col gap-2">
        <TextField control={control} name="password" label="Password" type="password" autoComplete="current-password" />
        <Link
          href="/forgot-password"
          className="self-end rounded text-[13px] text-mist underline-offset-4 transition-colors hover:text-ember-soft hover:underline"
        >
          Forgot password?
        </Link>
      </div>

      {serverError ? (
        <p
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-plasma/30 bg-plasma/[0.08] px-3.5 py-3 text-sm text-ember-soft"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-plasma" />
          {serverError}
        </p>
      ) : null}

      <Button type="submit" size="lg" loading={login.isPending || login.isSuccess} className="mt-1 w-full">
        {login.isPending || login.isSuccess ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  )
}
