'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { changePasswordSchema } from '@/shared'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { TextField } from '@/components/form/TextField'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { isApiError } from '@/lib/api'
import { useChangePassword } from './usePassword'

/** The shared rules (incl. "choose a different password") plus a confirmation checked only here. */
const changePasswordFormSchema = changePasswordSchema
  .safeExtend({ confirmPassword: z.string().min(1, 'Type the new password again') })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' })
type ChangePasswordFormValues = z.infer<typeof changePasswordFormSchema>

const EMPTY: ChangePasswordFormValues = { currentPassword: '', newPassword: '', confirmPassword: '' }

export function ChangePasswordForm() {
  const changePassword = useChangePassword()
  const [saved, setSaved] = useState(false)

  const { control, handleSubmit, setError, formState, reset } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: EMPTY,
  })

  const onSubmit = handleSubmit(({ currentPassword, newPassword }) => {
    setSaved(false)
    return changePassword.mutateAsync({ currentPassword, newPassword }).then(
      () => {
        reset(EMPTY)
        setSaved(true)
      },
      (error: unknown) => {
        if (isApiError(error) && error.status === 429) {
          setError('root.server', { type: 'server', message: 'Too many attempts. Wait a minute, then try again.' })
          return
        }
        applyServerErrors(error, setError, ['currentPassword', 'newPassword'], { WRONG_PASSWORD: 'currentPassword' })
      },
    )
  })

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-md flex-col gap-4" aria-label="Change password">
      <TextField
        control={control}
        name="currentPassword"
        label="Current password"
        type="password"
        autoComplete="current-password"
      />
      <TextField
        control={control}
        name="newPassword"
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters, different from the current one."
      />
      <TextField
        control={control}
        name="confirmPassword"
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
      />
      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}
      {saved && !formState.isDirty ? <Alert tone="success">Password changed. Use the new one next time you sign in.</Alert> : null}
      <div>
        <Button type="submit" loading={changePassword.isPending}>
          {changePassword.isPending ? 'Saving…' : 'Change password'}
        </Button>
      </div>
    </form>
  )
}
