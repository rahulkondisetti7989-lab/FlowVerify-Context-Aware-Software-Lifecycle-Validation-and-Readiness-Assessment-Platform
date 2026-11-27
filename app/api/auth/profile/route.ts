import { NextResponse } from 'next/server'
import { z } from 'zod'
import { updateLocalUser } from '@/lib/local-auth'
import { requireLocalUser } from '@/lib/auth-api'

export const runtime = 'nodejs'

const profileSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254),
  avatar: z.string().trim().min(1).max(3).regex(/^[\p{L}\p{N}]+$/u),
})

export async function PATCH(request: Request) {
  const auth = await requireLocalUser(request, 'Sign in to update your profile.')
  if (!auth.ok) return auth.response

  const parsed = profileSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid name, email, and avatar initials (1–3 letters or numbers).' }, { status: 400 })

  try {
    const updatedUser = await updateLocalUser(auth.user.id, parsed.data)
    if (!updatedUser) return NextResponse.json({ error: 'Account not found or that email is already in use.' }, { status: 409 })
    return NextResponse.json({ user: updatedUser })
  } catch (error) {
    console.error('Failed to update local profile', error)
    return NextResponse.json({ error: 'Could not update your profile.' }, { status: 500 })
  }
}
