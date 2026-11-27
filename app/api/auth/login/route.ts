import { NextResponse } from 'next/server'
import { z } from 'zod'
import { authenticateLocalUser } from '@/lib/local-auth'

export const runtime = 'nodejs'

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
})

export async function POST(request: Request) {
  const parsed = loginSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Enter your email and password.' }, { status: 400 })

  try {
    const result = await authenticateLocalUser(parsed.data.email, parsed.data.password, request)
    if (!result) return NextResponse.json({ error: 'Email or password is incorrect.' }, { status: 401 })
    const response = NextResponse.json({ user: result.user })
    response.headers.set('Set-Cookie', result.cookie)
    return response
  } catch (error) {
    console.error('Failed to sign in to local account', error)
    return NextResponse.json({ error: 'Could not sign in.' }, { status: 500 })
  }
}
