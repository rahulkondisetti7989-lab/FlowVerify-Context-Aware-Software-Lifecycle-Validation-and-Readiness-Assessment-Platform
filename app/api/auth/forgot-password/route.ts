import { NextResponse } from 'next/server'
import { z } from 'zod'
import { allowPasswordResetRequest } from '@/lib/auth-rate-limit'
import { createPasswordReset } from '@/lib/local-auth'
import { sendPasswordResetEmail, verifyPasswordResetEmailService } from '@/lib/password-reset-mail'

export const runtime = 'nodejs'

const requestSchema = z.object({ email: z.string().trim().email().max(254) })
const genericResponse = {
  message: 'If that email belongs to this workspace, a password-reset link will be sent.',
}

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 })
  if (!allowPasswordResetRequest(parsed.data.email)) return NextResponse.json(genericResponse, { status: 202 })

  let transporter
  try {
    transporter = await verifyPasswordResetEmailService()
  } catch (error) {
    console.error('Password-reset email service is unavailable', error)
    return NextResponse.json({ error: 'Password-reset email is not configured or available. Set GMAIL_APP_PASSWORD and verify SMTP access.' }, { status: 503 })
  }

  try {
    const reset = await createPasswordReset(parsed.data.email)
    if (reset) {
      const baseUrl = process.env.FLOWVERIFY_APP_URL ?? 'http://127.0.0.1:3000'
      const origin = new URL(baseUrl)
      if (origin.protocol !== 'http:' && origin.protocol !== 'https:') throw new Error('FLOWVERIFY_APP_URL must use HTTP or HTTPS.')
      const resetUrl = new URL('/reset-password', origin)
      resetUrl.searchParams.set('token', reset.token)
      try {
        await sendPasswordResetEmail(transporter, reset.email, resetUrl.toString())
      } catch (error) {
        console.error('Failed to send FlowVerify password-reset email', error)
        return NextResponse.json({ error: 'Could not send the password-reset email. Check Gmail SMTP access and try again.' }, { status: 503 })
      }
    }

    return NextResponse.json(genericResponse, { status: 202 })
  } catch (error) {
    console.error('Failed to create FlowVerify password-reset request', error)
    return NextResponse.json({ error: 'Could not process the password-reset request.' }, { status: 500 })
  }
}
