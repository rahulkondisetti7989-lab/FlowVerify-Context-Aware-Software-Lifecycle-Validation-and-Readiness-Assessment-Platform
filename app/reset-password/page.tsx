import type { Metadata } from 'next'
import { PasswordResetForm } from '@/components/password-reset-form'

export const metadata: Metadata = {
  title: 'Reset password — FlowVerify',
  robots: { index: false, follow: false },
}

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  return <PasswordResetForm token={token ?? ''} />
}
