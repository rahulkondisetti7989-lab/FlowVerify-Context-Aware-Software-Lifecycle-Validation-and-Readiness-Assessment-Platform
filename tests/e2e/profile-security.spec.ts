import { expect, test } from '@playwright/test'
import { changedTestPassword, cleanupTestUsers, initialTestPassword, register, signOut } from './helpers'

test.afterEach(async () => cleanupTestUsers())

test('update profile, reject a wrong current password, rotate password and sign in again', async ({ page }) => {
  const account = await register(page, 'profile-security')
  await page.getByRole('button', { name: 'Account options' }).click()
  await page.getByRole('menuitem', { name: 'Profile & security' }).click()
  const dialog = page.getByRole('dialog', { name: 'Profile & security' })

  await dialog.getByLabel('Display name').fill('E2E Profile Updated')
  await dialog.getByLabel('Avatar initials').fill('EP')
  await dialog.getByRole('button', { name: 'Save profile' }).click()
  await expect(page.getByText('Profile saved.')).toBeVisible()
  await expect(page.getByRole('complementary').getByText('E2E Profile Updated', { exact: true })).toBeVisible()

  await dialog.getByLabel('Current password').fill('definitely-wrong')
  await dialog.getByRole('textbox', { name: /New password/ }).first().fill(changedTestPassword)
  await dialog.getByLabel('Confirm new password').fill(changedTestPassword)
  await dialog.getByRole('button', { name: 'Change password' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Your current password is incorrect.')

  await dialog.getByLabel('Current password').fill(initialTestPassword)
  await dialog.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('Password changed. Your current session remains active.')).toBeVisible()
  await page.getByRole('button', { name: 'Close profile' }).click()
  await signOut(page)

  await page.getByLabel('Email address').fill(account.email)
  await page.getByLabel('Password').fill(initialTestPassword)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('Email or password is incorrect.', { exact: true })).toBeVisible()

  await page.getByLabel('Password').fill(changedTestPassword)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('complementary').getByText('E2E Profile Updated', { exact: true })).toBeVisible()
})
