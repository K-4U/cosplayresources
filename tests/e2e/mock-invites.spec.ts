import type {Page} from '@playwright/test'
import {expect, test} from './fixtures/mock-mode'
import {
  chooseNicknameAndPronouns,
  codeField,
  completeAccountStep,
  expectSignedIn,
  fillPasswordStep,
  NEW_ACCOUNT,
  nextButton,
  openLogin,
  routerPush,
  selectPronouns,
  SIGNUP_CODE,
  SIGNUP_WITH_INVITE,
  signUpUntilVerify,
  typeCode,
  usernameField,
  verifyEmail,
} from './helpers/join'
import {signInAsPersona} from './helpers/personas'

/** Invite-only registration during the closed beta (`BETA`, amplify/modules/generic/shared/config.ts). Codes: src/testing/e2e-mock/invites.ts. */

const GOOGLE_NEWCOMER = 'google_115629384756102938475'
const inviteField = (page: Page) => page.getByRole('textbox', {name: 'Invite code'})
const useInvite = (page: Page) => page.getByRole('button', {name: 'Use invite'})
const inviteStatus = (page: Page, code: string) =>
  page.evaluate((wanted) => window.__E2E_MOCK__!.getState().invites.find((invite) => invite.code === wanted), code.replace('-', ''))

/** Somebody withdraws the code while this page is open. */
const revokeBehindTheScenes = async (page: Page, code: string) => {
  await page.evaluate((wanted) => window.__E2E_MOCK__!.revokeInvite(wanted), code)
}

test.describe('invite: sign-up page', () => {
  test('without an invite there is no form and no social sign-in, but there is a way to browse @smoke', async ({page}) => {
    await page.goto('/signup')
    await expect(page.getByRole('heading', {level: 1, name: 'You need an invite'})).toBeVisible()
    await expect(inviteField(page)).toBeFocused()
    await expect(usernameField(page)).toHaveCount(0)
    await expect(page.getByRole('button', {name: /Continue with/})).toHaveCount(0)
    await expect(page.getByRole('link', {name: 'Instagram (opens in new tab)'})).toHaveAttribute('href', /instagram\.com\/cosplayresources/)
    await page.getByRole('link', {name: 'Browse stores'}).click()
    await expect(page).toHaveURL('/stores')
  })

  test('a typed code opens the form, in any notation, with Enter', async ({page}) => {
    await page.goto('/signup')
    await inviteField(page).fill(' k7mp 4xqr ')
    await inviteField(page).press('Enter')
    await expect(page.getByText('Invite accepted')).toBeVisible()
    await expect(usernameField(page)).toBeVisible()
    await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible()
  })

  test('an invite link opens the form at once, leaves the address bar and survives a reload @smoke', async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    await expect(usernameField(page)).toBeVisible()
    await expect(page).toHaveURL('/signup')
    await page.reload()
    await expect(usernameField(page)).toBeVisible()
  })

  for (const [what, code, message] of [
    ['an empty', '', 'Enter your invite code.'],
    ['a mistyped', 'K7MP', "We don't know this code. Check it for typos."],
    ['an unknown', 'ZZZZ-ZZZZ', "We don't know this code. Check it for typos."],
    ['a used', 'B5CD-6EFG', 'This invite has already been used. Each invite works once.'],
    ['a revoked', 'H7JK-8MNP', 'This invite was withdrawn. Ask for a new one.'],
  ] as const) {
    test(`${what} code is refused at the field, and the field keeps the focus`, async ({page}) => {
      await page.goto('/signup')
      await inviteField(page).fill(code)
      await useInvite(page).click()
      await expect(page.getByText(message)).toBeVisible()
      await expect(inviteField(page)).toBeFocused()
      await expect(inviteField(page)).toHaveAccessibleDescription(new RegExp(message.slice(0, 20)))
      await expect(usernameField(page)).toHaveCount(0)
    })
  }

  test('a refused invite link shows the code and why', async ({page}) => {
    await page.goto('/signup?invite=B5CD-6EFG')
    await expect(page.getByText('This invite has already been used.')).toBeVisible()
    await expect(inviteField(page)).toHaveValue('B5CD-6EFG')
  })

  test('the code is held at sign-up and used once the email address is verified', async ({page}) => {
    await signUpUntilVerify(page)
    expect(await inviteStatus(page, 'K7MP-4XQR')).toMatchObject({status: 'reserved', username: NEW_ACCOUNT.username})
    await verifyEmail(page)
    expect(await inviteStatus(page, 'K7MP-4XQR')).toMatchObject({status: 'used', username: NEW_ACCOUNT.username})
  })

  test('an invite withdrawn before the account is created brings the question back and keeps the details', async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    await completeAccountStep(page, NEW_ACCOUNT.username, NEW_ACCOUNT.email)
    await fillPasswordStep(page, NEW_ACCOUNT.password)
    await revokeBehindTheScenes(page, 'K7MP-4XQR')
    await nextButton(page).click()

    await expect(page.getByText('This invite was withdrawn. Ask for a new one.')).toBeVisible()
    await inviteField(page).fill('R4T8-W2YN')
    await useInvite(page).click()
    await expect(usernameField(page)).toHaveValue(NEW_ACCOUNT.username)
  })

  test('an invite withdrawn before the email is verified does not leave an account behind', async ({page}) => {
    await signUpUntilVerify(page)
    await revokeBehindTheScenes(page, 'K7MP-4XQR')
    await typeCode(page, SIGNUP_CODE)

    await expect(page.getByText('This invite was withdrawn. Ask for a new one.')).toBeVisible()
    await expect(codeField(page)).toHaveCount(0)
    const usernames = await page.evaluate(() => Object.values(window.__E2E_MOCK__!.getState().auth.usersById).map((user) => user.username))
    expect(usernames).not.toContain(NEW_ACCOUNT.username)
  })
})

test.describe('invite: Google and Discord', () => {
  async function arriveFromGoogle(page: Page) {
    await openLogin(page)
    await page.evaluate((username) => window.__E2E_MOCK__?.setCurrentUser(username), GOOGLE_NEWCOMER)
    await routerPush(page, '/')
    await expect(page).toHaveURL(/\/complete-profile/)
  }

  async function finishWizard(page: Page) {
    await usernameField(page).fill('invited_googler')
    await expect(page.getByText('Username is available!')).toBeVisible()
    await page.getByRole('checkbox', {name: 'I am 16 or older'}).check()
    await nextButton(page).click()
    await page.getByRole('textbox', {name: 'What should we call you?'}).fill('Googler')
    await selectPronouns(page, 'other')
    await nextButton(page).click()
    await page.getByRole('button', {name: 'Complete profile'}).click()
  }

  test('a new Google user is asked for an invite, then finishes without a second trip to Google', async ({page}) => {
    await arriveFromGoogle(page)
    await expect(page.getByText(/You signed in with Google, but there is no account for it here yet/)).toBeVisible()
    await expect(usernameField(page)).toHaveCount(0)

    await inviteField(page).fill('K7MP-4XQR')
    await useInvite(page).click()
    await finishWizard(page)
    await expect(page).toHaveURL('/')
    await expectSignedIn(page)
    expect(await inviteStatus(page, 'K7MP-4XQR')).toMatchObject({status: 'used', username: 'invited_googler'})
  })

  test('a code accepted on the sign-up page is not asked again after Google', async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    await expect(usernameField(page)).toBeVisible()
    await arriveFromGoogle(page)
    await expect(usernameField(page)).toBeVisible()
    await expect(inviteField(page)).toHaveCount(0)
  })

  test('an invite withdrawn during the wizard is asked again, and what was filled in stays', async ({page}) => {
    await arriveFromGoogle(page)
    await inviteField(page).fill('K7MP-4XQR')
    await useInvite(page).click()
    await expect(usernameField(page)).toBeVisible()
    await revokeBehindTheScenes(page, 'K7MP-4XQR')
    await finishWizard(page)

    await expect(page.getByText('This invite was withdrawn. Ask for a new one.')).toBeVisible()
    await inviteField(page).fill('R4T8-W2YN')
    await useInvite(page).click()
    await page.getByRole('button', {name: 'Complete profile'}).click()
    await expect(page).toHaveURL('/')
    expect(await inviteStatus(page, 'R4T8-W2YN')).toMatchObject({status: 'used', username: 'invited_googler'})
  })

  test('"Not now" signs the person out and lets them browse on', async ({page}) => {
    await arriveFromGoogle(page)
    await page.getByRole('button', {name: 'Not now, keep browsing'}).click()
    await expect(page).toHaveURL('/')
    await expect(page.getByRole('button', {name: 'User menu'})).toHaveCount(0)
  })

  test('somebody who may already have an account is not asked for an invite', async ({page}) => {
    await openLogin(page)
    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({linkCandidate: {maskedUsername: 'co***r', hasPassword: true, linkedProviders: []}}))
    await page.evaluate((username) => window.__E2E_MOCK__?.setCurrentUser(username), GOOGLE_NEWCOMER)
    await routerPush(page, '/')
    await expect(page.getByText("Verify it's you")).toBeVisible()
    await expect(inviteField(page)).toHaveCount(0)
  })

  test('when that lookup fails the page offers a retry instead of the invite question', async ({page}) => {
    await openLogin(page)
    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({forceLinkCandidateFailure: true}))
    await page.evaluate((username) => window.__E2E_MOCK__?.setCurrentUser(username), GOOGLE_NEWCOMER)
    await routerPush(page, '/')
    await expect(page.getByText("We couldn't check whether you already have an account.")).toBeVisible()
    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({forceLinkCandidateFailure: false}))
    await page.getByRole('button', {name: 'Try again'}).click()
    await expect(inviteField(page)).toBeVisible()
  })
})

test.describe('invite: admin page', () => {
  test('an admin creates an invite, copies its link, and a new person can sign up with it @smoke', async ({page, context, browserName}) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/login')
    await signInAsPersona(page, 'admin')
    await page.goto('/admin')
    await page.getByRole('main').getByRole('link', {name: /Invites/}).click()
    await expect(page).toHaveURL('/admin/users/invites')

    await page.getByRole('textbox', {name: 'Who is this for?'}).fill('Sam from the convention')
    await page.getByRole('button', {name: 'Create invite'}).click()
    const row = page.getByRole('listitem').filter({hasText: 'Sam from the convention'})
    const copyLink = row.getByRole('button', {name: /^Copy link for/})
    await expect(copyLink).toBeFocused()
    await expect(page.getByRole('textbox', {name: 'Who is this for?'})).toHaveValue('')
    if (browserName !== 'chromium') return

    await copyLink.click()
    await expect(page.getByText('Invite link copied')).toBeVisible()
    const link = await page.evaluate(() => navigator.clipboard.readText())
    expect(link).toMatch(/\/signup\?invite=[0-9A-Z]{4}-[0-9A-Z]{4}$/)

    await page.evaluate(() => window.__E2E_MOCK__?.setCurrentUser(null))
    await routerPush(page, new URL(link).pathname + new URL(link).search)
    await completeAccountStep(page, NEW_ACCOUNT.username, NEW_ACCOUNT.email)
    await fillPasswordStep(page, NEW_ACCOUNT.password)
    await nextButton(page).click()
    await verifyEmail(page)
    await chooseNicknameAndPronouns(page, 'Sam', 'they/them')
  })

  test('the list shows who joined, and only unused invites can be shared or revoked', async ({page}) => {
    await page.goto('/login')
    await signInAsPersona(page, 'admin')
    await page.goto('/admin/users/invites')

    const used = page.getByRole('listitem').filter({hasText: 'B5CD-6EFG'})
    await expect(used.getByRole('link', {name: '@cosplayer joined'})).toHaveAttribute('href', '/profile/@cosplayer')
    await expect(used.getByRole('button')).toHaveCount(0)

    const open = page.getByRole('listitem').filter({hasText: 'R4T8-W2YN'})
    await open.getByRole('button', {name: 'Revoke R4T8-W2YN'}).click()
    await page.getByRole('dialog').getByRole('button', {name: 'Revoke'}).click()
    await expect(open.getByText('Revoked', {exact: true})).toBeVisible()
    await expect(open.getByRole('button')).toHaveCount(0)
  })

  for (const persona of ['user', 'moderator'] as const) {
    test(`a ${persona} cannot open the page or read the codes`, async ({page}) => {
      await page.goto('/login')
      await signInAsPersona(page, persona)
      await page.goto('/admin/users/invites')
      await expect(page).toHaveURL('/403')
    })
  }

  for (const [name, path] of [['sign-up', '/signup'], ['admin', '/admin/users/invites']] as const) {
    test(`the ${name} page does not scroll sideways on a small phone`, async ({page}) => {
      await page.setViewportSize({width: 320, height: 700})
      await page.goto('/login')
      if (name === 'admin') await signInAsPersona(page, 'admin')
      await page.goto(path)
      await expect(page.getByRole('heading', {level: 1})).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    })
  }
})

test('search engines are asked not to index the beta', async ({page}) => {
  await page.goto('/')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
})
