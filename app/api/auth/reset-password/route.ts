import { NextResponse } from 'next/server'
import { z } from 'zod'
import { resetLocalPassword } from '@/lib/local-auth'

export const runtime = 'nodejs'

const resetSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  newPassword: z.string().min(10).max(128),
})

export async function POST(request: Request) {
  const parsed = resetSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'The reset link or new password is invalid.' }, { status: 400 })

  try {
    const reset = await resetLocalPassword(parsed.data.token, parsed.data.newPassword)
    if (!reset) return NextResponse.json({ error: 'This reset link is invalid or has expired. Request a new one.' }, { status: 400 })
    return NextResponse.json({ passwordChanged: true })
  } catch (error) {
    console.error('Failed to reset local account password', error)
    return NextResponse.json({ error: 'Could not reset the password.' }, { status: 500 })
  }
}
