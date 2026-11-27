import { expect, test } from '@playwright/test'
import { cleanupTestUsers, createProject, register } from './helpers'

test.afterEach(async () => cleanupTestUsers())

test('create an account, assess and filter a project, get guidance, then delete it', async ({ page }) => {
  await page.goto('/')
  const invalidLogin = await page.request.post('/api/auth/login', {
    data: { email: 'unknown@example.test', password: 'not-a-real-password' },
  })
  expect(invalidLogin.status()).toBe(401)

  const account = await register(page, 'project-flow')
  const duplicateSignup = await page.request.post('/api/auth/setup', {
    data: { displayName: 'Duplicate E2E', email: account.email, password: account.password },
  })
  expect(duplicateSignup.status()).toBe(409)
  const projectName = `E2E Project ${account.userId.slice(0, 8)}`
  const projectId = await createProject(page, projectName)
  await expect(page.getByText(projectName, { exact: true }).first()).toBeVisible()

  await page.getByRole('button', { name: /Projects/ }).click()
  await page.getByLabel('Filter by methodology').selectOption('Agile')
  await page.getByLabel('Filter by status').selectOption('In progress')
  await page.getByPlaceholder('Search projects').fill(projectName)
  await expect(page.getByText(projectName, { exact: true }).first()).toBeVisible()
  await page.getByPlaceholder('Search projects').fill('no-project-matches-this')
  await expect(page.getByText('No projects match these filters.')).toBeVisible()
  await page.getByPlaceholder('Search projects').fill('')

  await page.getByRole('button', { name: 'SDLC guidance' }).click()
  await expect(page.getByRole('heading', { name: 'Find a practical starting point' })).toBeVisible()
  await expect(page.getByText(/A strong fit for evolving requirements/)).toBeVisible()
  await page.getByLabel('How much assurance or traceability is needed?').selectOption('high')
  await expect(page.getByRole('region', { name: 'Find a practical starting point' }).getByRole('heading', { name: 'V-Model' })).toBeVisible()
  await page.getByLabel('How much assurance or traceability is needed?').selectOption('standard')
  await page.getByLabel('How likely are requirements to change?').selectOption('stable')
  await page.getByLabel('How will the team deliver?').selectOption('milestone')
  await expect(page.getByRole('region', { name: 'Find a practical starting point' }).getByRole('heading', { name: 'Waterfall' })).toBeVisible()
  await page.getByRole('button', { name: /Projects/ }).click()
  await page.getByText(projectName, { exact: true }).first().click()

  await page.getByRole('button', { name: 'Edit signals' }).click()
  const editDialog = page.getByRole('dialog', { name: 'Update project' })
  const updatedName = `${projectName} Updated`
  await editDialog.getByLabel('Project name').fill(updatedName)
  await editDialog.getByLabel('Code quality').focus()
  await editDialog.getByLabel('Code quality').press('End')
  await editDialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('heading', { name: updatedName })).toBeVisible()
  const stored = await page.request.get(`/api/projects`)
  expect(stored.status()).toBe(200)
  expect((await stored.json() as Array<{ id: string; name: string }>).find((project) => project.id === projectId)?.name).toBe(updatedName)

  await page.getByRole('button', { name: 'Generate insights' }).click()
  await expect(page.getByText('Score-based guidance')).toBeVisible()
  await expect(page.locator('.recommendation-result')).not.toBeEmpty()

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: `Delete ${updatedName}` }).click()
  await expect(page.getByText(updatedName, { exact: true })).toHaveCount(0)
  expect((await page.request.get('/api/projects')).status()).toBe(200)
})
