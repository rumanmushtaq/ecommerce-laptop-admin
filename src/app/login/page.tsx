import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { LoginForm } from './LoginForm'

export const metadata: Metadata = { title: 'Sign in' }

export default function LoginPage() {
  return (
    <AuthLayout title="Sign in" description="Use the email and password the store owner gave you.">
      <Suspense fallback={<div className="mt-8 h-[300px]" />}>
        <LoginForm />
      </Suspense>
    </AuthLayout>
  )
}
