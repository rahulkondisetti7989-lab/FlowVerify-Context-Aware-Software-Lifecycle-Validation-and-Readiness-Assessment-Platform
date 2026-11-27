import { NextResponse } from 'next/server'
import { clearSessionCookie, getLocalUser, invalidateLocalSession } from '@/lib/local-auth'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  try {
    const user = await getLocalUser(request)
    if (user) await invalidateLocalSession(user.id)
    const response = NextResponse.json({ signedOut: true })
    response.headers.set('Set-Cookie', clearSessionCookie(request))
    return response
  } catch (error) {
    console.error('Failed to sign out of local account', error)
    return NextResponse.json({ error: 'Could not sign out.' }, { status: 500 })
  }
}
