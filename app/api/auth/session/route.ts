import { NextResponse } from 'next/server'
import { getLocalUser, hasLocalAccount } from '@/lib/local-auth'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  try {
    const user = await getLocalUser(request)
    return NextResponse.json({ user, setupRequired: !user && !(await hasLocalAccount()) })
  } catch (error) {
    console.error('Failed to read local account session', error)
    return NextResponse.json({ error: 'Could not load the local account.' }, { status: 500 })
  }
}
