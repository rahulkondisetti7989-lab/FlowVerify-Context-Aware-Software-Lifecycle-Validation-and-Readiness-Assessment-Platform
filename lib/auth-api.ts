import { NextResponse } from 'next/server'
import { getLocalUser, type LocalUser } from '@/lib/local-auth'

export async function requireLocalUser(request: Request, message: string): Promise<
  | { ok: true; user: LocalUser }
  | { ok: false; response: NextResponse }
> {
  try {
    const user = await getLocalUser(request)
    if (user) return { ok: true, user }
    return { ok: false, response: NextResponse.json({ error: message }, { status: 401 }) }
  } catch (error) {
    console.error('Failed to validate local account session', error)
    return { ok: false, response: NextResponse.json({ error: 'Could not verify the local account.' }, { status: 500 }) }
  }
}
