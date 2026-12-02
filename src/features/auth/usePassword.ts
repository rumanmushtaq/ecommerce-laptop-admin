'use client'

import type { ChangePasswordInput, ForgotPasswordInput, ResetPasswordInput } from '@/shared'
import { useMutation } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'

/** POST /auth/forgot-password — 204 whether or not the email has an account. */
export function useForgotPassword() {
  return useMutation({
    mutationFn: (input: ForgotPasswordInput) => apiFetch<void>('/auth/forgot-password', { method: 'POST', json: input }),
  })
}

/** POST /auth/reset-password — 204, or 400 INVALID_TOKEN for an unknown, used or expired link. */
export function useResetPassword() {
  return useMutation({
    mutationFn: (input: ResetPasswordInput) => apiFetch<void>('/auth/reset-password', { method: 'POST', json: input }),
  })
}

/** POST /auth/change-password (signed in) — 204, or 400 WRONG_PASSWORD on currentPassword. */
export function useChangePassword() {
  return useMutation({
    mutationFn: (input: ChangePasswordInput) =>
      apiFetch<void>('/auth/change-password', { method: 'POST', json: input }),
  })
}
