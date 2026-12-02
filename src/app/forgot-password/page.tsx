import type { Metadata } from 'next'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { ForgotPasswordForm } from './ForgotPasswordForm'

export const metadata: Metadata = { title: 'Forgot password' }

export default function ForgotPasswordPage() {
  return (
    <AuthLayout title="Forgot password" description="Enter your work email and we'll send you a link to set a new password.">
      <ForgotPasswordForm />
    </AuthLayout>
  )
}
