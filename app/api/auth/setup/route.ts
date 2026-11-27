import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createLocalAccount } from '@/lib/local-auth'

export const runtime = 'nodejs'

const setupSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(128),
})

export async function POST(request: Request) {
  const parsed = setupSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Enter a name, valid email, and password with at least 10 characters.' }, { status: 400 })

  try {
    const result = await createLocalAccount(parsed.data, request)
    if (!result) return NextResponse.json({ error: 'An account with this email already exists.' }, { status: 409 })
    const response = NextResponse.json({ user: result.user }, { status: 201 })
    response.headers.set('Set-Cookie', result.cookie)
    return response
  } catch (error) {
    console.error('Failed to create local account', error)
    return NextResponse.json({ error: 'Could not create the local account.' }, { status: 500 })
  }
}
