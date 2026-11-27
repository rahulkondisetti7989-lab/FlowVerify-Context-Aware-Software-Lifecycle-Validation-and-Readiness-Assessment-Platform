import { randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Page } from '@playwright/test'

export const initialTestPassword = 'FlowVerify-E2E-2026!'
export const changedTestPassword = 'FlowVerify-E2E-Changed-2026!'
const createdUserIds = new Set<string>()

export async function register(page: Page, label: string, password = initialTestPassword) {
  const email = `flowverify-e2e-${randomUUID()}-${label}@example.test`
  await page.goto('/signup')
  await page.getByLabel('Display name').fill(`E2E ${label}`)
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password').fill(password)
  const responsePromise = page.waitForResponse((response) =>
    response.url().endsWith('/api/auth/setup') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Create account' }).click()
  const response = await responsePromise
  if (response.status() !== 201) throw new Error(`Account setup failed with HTTP ${response.status()}.`)
  const result = await response.json() as { user: { id: string } }
  createdUserIds.add(result.user.id)
  await page.getByText(email, { exact: true }).waitFor()
  return { email, password, userId: result.user.id }
}

export async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Account options' }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await page.getByRole('heading', { name: 'Sign in to your workspace.' }).waitFor()
}

export async function createProject(page: Page, name: string) {
  await page.getByRole('button', { name: 'New project' }).click()
  const dialog = page.getByRole('dialog', { name: 'Create a project' })
  await dialog.getByLabel('Project name').fill(name)
  await dialog.getByLabel('Repository').fill('example.test/flowverify-e2e')
  await dialog.getByLabel('Project lead').fill('E2E Tester')
  await dialog.getByLabel('SDLC methodology').selectOption('Agile')
  await dialog.getByLabel('Current phase').selectOption('Development')
  const responsePromise = page.waitForResponse((response) =>
    response.url().endsWith('/api/projects') && response.request().method() === 'POST')
  await dialog.getByRole('button', { name: 'Create project' }).click()
  const response = await responsePromise
  if (response.status() !== 201) throw new Error(`Project creation failed with HTTP ${response.status()}.`)
  const project = await response.json() as { id: string }
  return project.id
}

export async function cleanupTestUsers() {
  if (createdUserIds.size === 0) return
  const dataDirectory = path.join(process.cwd(), 'data')
  const accountFile = path.join(dataDirectory, 'account.json')
  const projectFile = path.join(dataDirectory, 'projects.json')
  const accountsValue = JSON.parse(await readFile(accountFile, 'utf8')) as unknown
  const accounts = Array.isArray(accountsValue) ? accountsValue : [accountsValue]
  const removable = accounts.filter((account) => {
    const user = (account as { user?: { id?: string; email?: string } }).user
    return user?.id && createdUserIds.has(user.id) && user.email?.startsWith('flowverify-e2e-')
  })
  if (removable.length !== createdUserIds.size) {
    throw new Error('Test-account cleanup stopped because not all created test identities were found.')
  }
  const projectValue = JSON.parse(await readFile(projectFile, 'utf8')) as Array<{ ownerUserId?: string }>
  const remainingProjects = projectValue.filter((project) => !createdUserIds.has(project.ownerUserId ?? ''))
  await writeFile(accountFile, `${JSON.stringify(accounts.filter((account) => !removable.includes(account)), null, 2)}\n`, { mode: 0o600 })
  await writeFile(projectFile, `${JSON.stringify(remainingProjects, null, 2)}\n`)
  createdUserIds.clear()
}
