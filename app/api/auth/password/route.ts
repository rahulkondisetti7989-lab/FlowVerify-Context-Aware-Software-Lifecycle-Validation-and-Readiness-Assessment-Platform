import { NextResponse } from 'next/server'
import { z } from 'zod'
import { changeLocalPassword } from '@/lib/local-auth'
import { requireLocalUser } from '@/lib/auth-api'

export const runtime = 'nodejs'

const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(10).max(128),
})

export async function POST(request: Request) {
  const auth = await requireLocalUser(request, 'Sign in to change your password.')
  if (!auth.ok) return auth.response

  const parsed = passwordSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Your new password must be at least 10 characters.' }, { status: 400 })

  try {
    const result = await changeLocalPassword(auth.user.id, parsed.data.currentPassword, parsed.data.newPassword, request)
    if (!result) return NextResponse.json({ error: 'Your current password is incorrect.' }, { status: 401 })
    const response = NextResponse.json({ user: result.user, passwordChanged: true })
    response.headers.set('Set-Cookie', result.cookie)
    return response
  } catch (error) {
    console.error('Failed to change local account password', error)
    return NextResponse.json({ error: 'Could not change your password.' }, { status: 500 })
  }
}
