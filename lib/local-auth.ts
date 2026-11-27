import { createHash, createHmac, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { writeJsonAtomically } from '@/lib/atomic-json'

const scrypt = promisify(scryptCallback)
const dataDirectory = path.join(process.cwd(), 'data')
const accountFile = path.join(dataDirectory, 'account.json')
const cookieName = 'flowverify_session'
const sessionLifetimeSeconds = 60 * 60 * 24 * 7

const userSchema = z.object({
  id: z.string().uuid(),
  displayName: z.string().min(1).max(80),
  email: z.string().email().max(254),
  avatar: z.string().min(1).max(3),
})

const accountSchema = z.object({
  user: userSchema,
  passwordSalt: z.string().regex(/^[a-f0-9]{32}$/),
  passwordHash: z.string().regex(/^[a-f0-9]{128}$/),
  sessionSecret: z.string().regex(/^[a-f0-9]{64}$/),
  sessionVersion: z.string().uuid(),
  passwordResetHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  passwordResetExpiresAt: z.number().int().positive().optional(),
})

type Account = z.infer<typeof accountSchema>
export type LocalUser = z.infer<typeof userSchema>
const sessionPayloadSchema = z.object({
  sub: z.string().uuid(),
  version: z.string().uuid(),
  exp: z.number().int().positive(),
})
type SessionPayload = z.infer<typeof sessionPayloadSchema>

const globalForAuth = globalThis as typeof globalThis & {
  flowVerifyAuthQueue?: Promise<void>
}

function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const result = (globalForAuth.flowVerifyAuthQueue ?? Promise.resolve()).then(operation)
  globalForAuth.flowVerifyAuthQueue = result.then(() => undefined, () => undefined)
  return result
}

function toAvatar(displayName: string) {
  return displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? '').join('').toUpperCase()
}

async function hashPassword(password: string, salt: string) {
  return (await scrypt(password, Buffer.from(salt, 'hex'), 64) as Buffer).toString('hex')
}

async function readAccounts(): Promise<Account[]> {
  await mkdir(dataDirectory, { recursive: true })
  let contents: string
  try {
    contents = await readFile(accountFile, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  let json: unknown
  try {
    json = JSON.parse(contents)
  } catch (error) {
    throw new Error('The local account database contains invalid JSON.', { cause: error })
  }
  const legacyAccount = accountSchema.safeParse(json)
  if (legacyAccount.success) return [legacyAccount.data]

  const parsed = z.array(accountSchema).safeParse(json)
  if (!parsed.success) throw new Error('The local account database has an invalid account record.', { cause: parsed.error })
  const userIds = new Set(parsed.data.map((account) => account.user.id))
  const emails = new Set(parsed.data.map((account) => account.user.email))
  if (userIds.size !== parsed.data.length || emails.size !== parsed.data.length) {
    throw new Error('The local account database contains duplicate accounts.')
  }
  return parsed.data
}

async function writeAccounts(accounts: Account[]) {
  await mkdir(dataDirectory, { recursive: true })
  await writeJsonAtomically(accountFile, `${JSON.stringify(accounts, null, 2)}\n`, 0o600)
}

function safeEqualHex(left: string, right: string) {
  const leftBuffer = Buffer.from(left, 'hex')
  const rightBuffer = Buffer.from(right, 'hex')
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}

function makeSessionToken(account: Account) {
  const payload: SessionPayload = {
    sub: account.user.id,
    version: account.sessionVersion,
    exp: Math.floor(Date.now() / 1000) + sessionLifetimeSeconds,
  }
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const signature = createHmac('sha256', account.sessionSecret).update(encoded).digest('base64url')
  return `${encoded}.${signature}`
}

function sessionCookie(token: string, request: Request) {
  const secure = new URL(request.url).protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https'
  return `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sessionLifetimeSeconds}${secure ? '; Secure' : ''}`
}

export function clearSessionCookie(request: Request) {
  const secure = new URL(request.url).protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https'
  return `${cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`
}

function cookieValue(request: Request) {
  const cookie = request.headers.get('cookie')?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`))
  return cookie?.slice(cookieName.length + 1) ?? ''
}

async function getAccountForToken(request: Request): Promise<Account | null> {
  const token = cookieValue(request)
  const separator = token.lastIndexOf('.')
  if (separator <= 0) return null

  const encodedPayload = token.slice(0, separator)
  const suppliedSignature = token.slice(separator + 1)
  let payload: SessionPayload
  try {
    const parsed = sessionPayloadSchema.safeParse(JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')))
    if (!parsed.success) return null
    payload = parsed.data
  } catch {
    return null
  }

  if (payload.exp <= Math.floor(Date.now() / 1000)) return null
  const accounts = await readAccounts()
  const account = accounts.find(({ user }) => user.id === payload.sub)
  if (!account || payload.version !== account.sessionVersion) return null

  const expectedSignature = createHmac('sha256', account.sessionSecret).update(encodedPayload).digest('base64url')
  const suppliedBuffer = Buffer.from(suppliedSignature)
  const expectedBuffer = Buffer.from(expectedSignature)
  if (suppliedBuffer.length !== expectedBuffer.length || !timingSafeEqual(suppliedBuffer, expectedBuffer)) return null
  return account
}

export async function getLocalUser(request: Request): Promise<LocalUser | null> {
  return (await getAccountForToken(request))?.user ?? null
}

export async function hasLocalAccount() {
  return (await readAccounts()).length > 0
}

export async function getPrimaryLocalUserId() {
  return (await readAccounts())[0]?.user.id ?? null
}

export async function createLocalAccount(input: { displayName: string; email: string; password: string }, request: Request) {
  return serialized(async () => {
    const accounts = await readAccounts()
    const email = input.email.trim().toLowerCase()
    if (accounts.some((account) => account.user.email === email)) return null

    const user: LocalUser = {
      id: randomUUID(),
      displayName: input.displayName.trim(),
      email,
      avatar: toAvatar(input.displayName),
    }
    const salt = randomBytes(16).toString('hex')
    const account: Account = {
      user,
      passwordSalt: salt,
      passwordHash: await hashPassword(input.password, salt),
      sessionSecret: randomBytes(32).toString('hex'),
      sessionVersion: randomUUID(),
    }
    await writeAccounts([...accounts, account])
    return { user, cookie: sessionCookie(makeSessionToken(account), request) }
  })
}

export async function authenticateLocalUser(email: string, password: string, request: Request) {
  return serialized(async () => {
    const account = (await readAccounts()).find(({ user }) => user.email === email.trim().toLowerCase())
    if (!account) return null
    const candidateHash = await hashPassword(password, account.passwordSalt)
    if (!safeEqualHex(candidateHash, account.passwordHash)) return null
    return { user: account.user, cookie: sessionCookie(makeSessionToken(account), request) }
  })
}

export async function updateLocalUser(userId: string, input: Pick<LocalUser, 'displayName' | 'email' | 'avatar'>) {
  return serialized(async () => {
    const accounts = await readAccounts()
    const account = accounts.find(({ user }) => user.id === userId)
    if (!account || accounts.some((candidate) => candidate !== account && candidate.user.email === input.email.trim().toLowerCase())) return null
    account.user = {
      ...account.user,
      displayName: input.displayName.trim(),
      email: input.email.trim().toLowerCase(),
      avatar: input.avatar.trim().toUpperCase(),
    }
    await writeAccounts(accounts)
    return account.user
  })
}

export async function changeLocalPassword(userId: string, currentPassword: string, newPassword: string, request: Request) {
  return serialized(async () => {
    const accounts = await readAccounts()
    const account = accounts.find(({ user }) => user.id === userId)
    if (!account) return null
    const currentHash = await hashPassword(currentPassword, account.passwordSalt)
    if (!safeEqualHex(currentHash, account.passwordHash)) return null

    account.passwordSalt = randomBytes(16).toString('hex')
    account.passwordHash = await hashPassword(newPassword, account.passwordSalt)
    account.sessionVersion = randomUUID()
    await writeAccounts(accounts)
    return { user: account.user, cookie: sessionCookie(makeSessionToken(account), request) }
  })
}

export async function createPasswordReset(email: string) {
  return serialized(async () => {
    const accounts = await readAccounts()
    const account = accounts.find(({ user }) => user.email === email.trim().toLowerCase())
    if (!account) return null

    const token = randomBytes(32).toString('hex')
    account.passwordResetHash = createHash('sha256').update(token).digest('hex')
    account.passwordResetExpiresAt = Date.now() + 30 * 60 * 1000
    await writeAccounts(accounts)
    return { token, email: account.user.email }
  })
}

export async function resetLocalPassword(token: string, newPassword: string) {
  return serialized(async () => {
    const accounts = await readAccounts()
    const tokenHash = createHash('sha256').update(token).digest('hex')
    const account = accounts.find((candidate) => candidate.passwordResetHash
      && candidate.passwordResetExpiresAt
      && candidate.passwordResetExpiresAt > Date.now()
      && safeEqualHex(tokenHash, candidate.passwordResetHash))
    if (!account) return false

    account.passwordSalt = randomBytes(16).toString('hex')
    account.passwordHash = await hashPassword(newPassword, account.passwordSalt)
    account.sessionVersion = randomUUID()
    delete account.passwordResetHash
    delete account.passwordResetExpiresAt
    await writeAccounts(accounts)
    return true
  })
}

export async function invalidateLocalSession(userId: string) {
  return serialized(async () => {
    const accounts = await readAccounts()
    const account = accounts.find(({ user }) => user.id === userId)
    if (!account) return
    account.sessionVersion = randomUUID()
    await writeAccounts(accounts)
  })
}
