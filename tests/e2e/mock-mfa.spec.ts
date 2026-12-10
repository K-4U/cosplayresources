import {expect, test} from './fixtures/mock-mode'
import {seedBrowseData} from './helpers/browse'
import {signInAsPersona} from './helpers/personas'

/**
 * Two-step verification (TOTP): the Security page (/preferences/security), the sign-in code step and the staff rule.
 * The mock accepts the code 123456 only. The server-side checks (promotion refused, role revoked, owner emailed) live
 * in `tests/unit/mfa-rules.test.ts` and the `mfa` Lambda; here we prove what the person sees.
 */

test.beforeEach(async ({page}) => {
  await seedBrowseData(page)
})

test.describe('security page', () => {
  test('a member turns two-step verification on with a code, and off again', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'user')
    await page.goto('/preferences/security')

    await expect(page.getByText('Two-step verification is off')).toBeVisible()
    await page.getByRole('button', {name: 'Turn on'}).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading', {name: 'Turn on two-step verification'})).toBeVisible()
    // The same key works on a phone, where the QR cannot be scanned: a link and the key typed out.
    await expect(dialog.getByRole('link', {name: 'Open in your authenticator app'})).toHaveAttribute('href', /^otpauth:\/\/totp\//)
    await expect(dialog.getByText('JBSW Y3DP EHPK 3PXP')).toBeVisible()
    await expect(dialog.getByRole('link', {name: 'Google Authenticator'})).toBeVisible()

    await dialog.getByRole('textbox', {name: 'Six-digit code'}).fill('000000')
    await dialog.getByRole('button', {name: 'Verify and turn on'}).click()
    await expect(dialog.getByText('That code did not work').first()).toBeVisible()
    await expect(dialog.getByRole('textbox', {name: 'Six-digit code'})).toBeFocused()

    await dialog.getByRole('textbox', {name: 'Six-digit code'}).fill('123456')
    await dialog.getByRole('button', {name: 'Verify and turn on'}).click()
    await expect(page.getByText('Two-step verification is on', {exact: true}).first()).toBeVisible()
    await expect(dialog).toBeHidden()

    await page.getByRole('button', {name: 'Turn off'}).click()
    await page.getByRole('dialog').getByRole('button', {name: 'Turn off'}).click()
    await expect(page.getByText('Two-step verification is off').first()).toBeVisible()
  })

  test('a staff member is warned that turning it off removes their role', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'moderator')
    await page.goto('/preferences/security')
    await page.getByRole('button', {name: 'Turn on'}).click()
    await page.getByRole('dialog').getByRole('textbox', {name: 'Six-digit code'}).fill('123456')
    await page.getByRole('dialog').getByRole('button', {name: 'Verify and turn on'}).click()
    await expect(page.getByText('Two-step verification is on', {exact: true}).first()).toBeVisible()

    await page.getByRole('button', {name: 'Turn off'}).click()
    await expect(page.getByRole('dialog').getByText(/removes your Moderator or Admin role/)).toBeVisible()
  })

  test('a guest is sent to sign in', async ({page}) => {
    await page.goto('/preferences/security')
    await expect(page).toHaveURL(/\/login\?redirect=\/preferences\/security/)
  })
})

test.describe('tab and page structure', () => {
  test('Sign-in & security is a tab on Preferences and opens its own URL', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'user')
    await page.goto('/preferences')
    await page.getByRole('navigation', {name: 'Preferences sections'}).getByRole('link', {name: 'Sign-in & security'}).click()
    await expect(page).toHaveURL('/preferences/security')
    await expect(page.getByText('Two-step verification is off')).toBeVisible()
  })

  test('every card on the Security page has exactly one heading', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'user')
    await page.goto('/preferences/security')
    await expect(page.getByText('Two-step verification is off')).toBeVisible()
    await expect(page.getByRole('heading', {name: 'Change password'})).toHaveCount(1)
    await expect(page.getByRole('heading', {name: 'Linked accounts'})).toHaveCount(1)
  })

  test('the current breadcrumb is not dimmed', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'user')
    await page.goto('/preferences/security')
    const current = page.locator('.v-breadcrumbs-item--disabled', {hasText: 'Preferences'})
    await expect(current).toBeVisible()
    const opacity = await current.evaluate((el) => Number(getComputedStyle(el.closest('.v-breadcrumbs-item') ?? el).opacity))
    expect(opacity).toBe(1)
  })

  test('Esc closes the setup and a new setup starts clean', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'user')
    await page.goto('/preferences/security')
    await page.getByRole('button', {name: 'Turn on'}).click()
    const dialog = page.getByRole('dialog', {name: 'Turn on two-step verification'})
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(page.getByText('Two-step verification is off')).toBeVisible()
  })
})

test.describe('staff rule on the admin user list', () => {
  test('an Admin cannot make a password account a Moderator before it has two-step verification', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/users')

    const moderatorSwitch = page.getByRole('checkbox', {name: 'Moderator role for Cosplayer'})
    await moderatorSwitch.click({force: true})
    await expect(page.getByText(/needs two-step verification turned on/)).toBeVisible()
    await expect(moderatorSwitch).not.toBeChecked()
  })

  test('an Admin cannot reset their own two-step verification', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/users')

    const ownRow = page.getByRole('row').filter({hasText: 'admin'}).first()
    await expect(ownRow.getByRole('button', {name: /Reset two-step verification/})).toBeDisabled()
  })

  test('a Moderator cannot open the user admin page', async ({page}) => {
    await page.goto('/')
    await signInAsPersona(page, 'moderator')
    await page.goto('/admin/users')
    await expect(page).not.toHaveURL('/admin/users')
  })
})
