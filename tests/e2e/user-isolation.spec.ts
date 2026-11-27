import { expect, test } from '@playwright/test'
import { cleanupTestUsers, createProject, register, signOut } from './helpers'

test.afterEach(async () => cleanupTestUsers())

test('accounts see only their own projects and cannot modify another account project', async ({ page }) => {
  const owner = await register(page, 'isolation-owner')
  const projectName = `Private Project ${owner.userId.slice(0, 8)}`
  const projectId = await createProject(page, projectName)
  await signOut(page)

  const other = await register(page, 'isolation-other')
  const otherProjects = await page.request.get('/api/projects')
  expect(otherProjects.status()).toBe(200)
  expect(await otherProjects.json()).toEqual([])
  await expect(page.getByText(projectName, { exact: true })).toHaveCount(0)

  const patch = await page.request.patch(`/api/projects/${projectId}`, {
    data: { name: 'Unauthorized project edit' },
  })
  expect(patch.status()).toBe(404)
  const deletion = await page.request.delete(`/api/projects/${projectId}`)
  expect(deletion.status()).toBe(404)
  const recommendation = await page.request.post('/api/recommendations', { data: { projectId } })
  expect(recommendation.status()).toBe(404)

  await signOut(page)
  await page.getByLabel('Email address').fill(owner.email)
  await page.getByLabel('Password').fill(owner.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText(projectName, { exact: true }).first()).toBeVisible()
  const ownerProjects = await page.request.get('/api/projects')
  expect((await ownerProjects.json() as Array<{ id: string }>).map((project) => project.id)).toContain(projectId)
  expect(other.email).not.toBe(owner.email)
})
