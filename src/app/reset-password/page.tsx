import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { ResetPasswordForm } from './ResetPasswordForm'

export const metadata: Metadata = { title: 'Set a new password' }

export default function ResetPasswordPage() {
  return (
    <AuthLayout title="Set a new password" description="Choose a password you don't use anywhere else.">
      <Suspense fallback={<div className="mt-8 h-[300px]" />}>
        <ResetPasswordForm />
      </Suspense>
    </AuthLayout>
  )
}
