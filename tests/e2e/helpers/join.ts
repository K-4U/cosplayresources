import {expect, type Page} from '@playwright/test'

/** The mock accepts exactly this code for every sign-up confirmation (src/testing/e2e-mock/auth.ts). */
export const SIGNUP_CODE = '123456'
/** ...and this one for a requested password reset. */
export const RESET_CODE = '654321'

export const SEEDED_PASSWORD = 'Password123!'

/** An account that does not exist in the mock; each test gets a fresh mock, so the names can be reused. */
export const NEW_ACCOUNT = {username: 'fresh_cosplayer', email: 'fresh.cosplayer@example.com', password: 'Sup3r-Secret!'}

/** Sign-up needs an invite during the closed beta: an open code of the mock (src/testing/e2e-mock/invites.ts), as a shared link. */
export const SIGNUP_WITH_INVITE = '/signup?invite=K7MP-4XQR'
/** A second open code, for a second sign-up in one test. */
export const SECOND_INVITE = 'R4T8-W2YN'

/** In-app navigation (a full page load would wipe the in-memory mock, including flags and new accounts). */
export async function routerPush(page: Page, path: string) {
  await page.evaluate((to) => {
    const app = (document.querySelector('#app') as (Element & {
      __vue_app__?: {config: {globalProperties: {$router: {push: (to: string) => Promise<unknown>}}}}
    }) | null)?.__vue_app__
    return app?.config.globalProperties.$router.push(to)
  }, path)
}

// ---------------------------------------------------------------------------------------------------------------
// Sign in / out
// ---------------------------------------------------------------------------------------------------------------

export async function submitLogin(page: Page, identifier: string, password: string) {
  // During a route transition the old and the new view are both in the DOM: wait until only the login form is left.
  const identifierField = page.getByRole('textbox', {name: 'Username or email'})
  await expect(identifierField).toHaveCount(1)
  await identifierField.fill(identifier)
  const passwordInput = page.getByRole('textbox', {name: 'Password', exact: true})
  await expect(passwordInput).toHaveCount(1)
  await passwordInput.fill(password)
  await page.getByRole('button', {name: 'Sign in', exact: true}).click()
}

export async function openLogin(page: Page) {
  await page.goto('/login')
  await expect(page.getByRole('textbox', {name: 'Username or email'})).toBeVisible()
}

/** The signed-in shell shows the "User menu"; a guest never gets it. */
export async function expectSignedIn(page: Page) {
  await expect(page.getByRole('button', {name: 'User menu'})).toBeVisible()
}

export async function signOutThroughMenu(page: Page) {
  await page.getByRole('button', {name: 'User menu'}).click()
  await page.getByRole('button', {name: 'Sign Out'}).click()
  // Signing out leaves a page a guest may read where it is (after a full reload): wait for the guest shell, then open the login page.
  await expect(page.getByRole('button', {name: 'User menu'})).toHaveCount(0)
  await page.goto('/login')
  await expect(page).toHaveURL('/login')
}

// ---------------------------------------------------------------------------------------------------------------
// Sign-up wizard
// ---------------------------------------------------------------------------------------------------------------

export const usernameField = (page: Page) => page.getByRole('textbox', {name: 'Choose a username'})
export const emailField = (page: Page) => page.getByRole('textbox', {name: 'Email address'})
export const passwordField = (page: Page) => page.getByRole('textbox', {name: 'Password', exact: true})
export const confirmPasswordField = (page: Page) => page.getByRole('textbox', {name: 'Confirm password'})
export const codeField = (page: Page) => page.getByRole('textbox', {name: 'Enter verification code'})
export const nextButton = (page: Page) => page.getByRole('button', {name: 'Next'})

export async function fillAccountStep(page: Page, username: string, email: string) {
  await usernameField(page).fill(username)
  await emailField(page).fill(email)
}

/** Fills step 1 and waits for both availability checks to come back positive, then moves on. */
export async function completeAccountStep(page: Page, username: string, email: string) {
  await fillAccountStep(page, username, email)
  await expect(page.getByText('Username is available!')).toBeVisible()
  await expect(page.getByText('Email is available!')).toBeVisible()
  await page.getByRole('checkbox', {name: 'I am 16 or older'}).check()
  await nextButton(page).click()
  await expect(passwordField(page)).toBeVisible()
}

export async function fillPasswordStep(page: Page, password: string, confirm = password) {
  await passwordField(page).fill(password)
  await confirmPasswordField(page).fill(confirm)
}

export async function typeCode(page: Page, code: string) {
  await expect(codeField(page)).toBeVisible()
  // The OTP input is a visually hidden field behind the digit boxes: focus it directly, a click is not actionable.
  await codeField(page).focus()
  await page.keyboard.type(code)
}

/** Sign-up wizard up to (and including) the "Verify your email" step. */
export async function signUpUntilVerify(page: Page, account = NEW_ACCOUNT) {
  await page.goto(SIGNUP_WITH_INVITE)
  await completeAccountStep(page, account.username, account.email)
  await fillPasswordStep(page, account.password)
  await nextButton(page).click()
  await expect(page.getByText('Enter the 6-digit code we sent to')).toBeVisible()
}

/** Verifies with the right code and lands on the "Your cosplay identity" step. */
export async function verifyEmail(page: Page, code = SIGNUP_CODE) {
  await typeCode(page, code)
  await expect(page.getByText('Your cosplay identity')).toBeVisible()
}

export async function chooseNicknameAndPronouns(page: Page, nickname: string, pronouns: string) {
  const nick = page.getByRole('textbox', {name: 'What should we call you?'})
  await nick.fill(nickname)
  await selectPronouns(page, pronouns)
  await nextButton(page).click()
  await expect(page.getByRole('button', {name: 'Finish setup'})).toBeVisible()
}

/** The whole wizard; ends on the login page with the "Welcome aboard" banner. */
export async function signUpCompletely(page: Page, account = NEW_ACCOUNT, nickname = 'Fresh Cosplayer') {
  await signUpUntilVerify(page, account)
  await verifyEmail(page)
  await chooseNicknameAndPronouns(page, nickname, 'they/them')
  await page.getByRole('button', {name: 'Finish setup'}).click()
  await expect(page).toHaveURL(/\/login\?welcome=1/)
}

/** Empties the OTP field so a second code can be typed after a rejected one. */
export async function clearCode(page: Page) {
  await codeField(page).focus()
  for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace')
}

/** Cognito groups of the mock account that is signed in right now. */
export async function currentGroups(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const state = window.__E2E_MOCK__!.getState()
    return state.auth.usersById[state.auth.currentUserId ?? '']?.groups ?? []
  })
}

/**
 * Picks an option of the pronouns select. A plain click is intercepted by the field's inner wrapper, and a forced one
 * can land while the stepper is still sliding in, so the click is repeated until the option list is really open.
 */
export async function selectPronouns(page: Page, pronouns: string) {
  const select = page.getByRole('combobox', {name: 'Select your pronouns'})
  const option = page.getByRole('option', {name: pronouns})
  await expect(async () => {
    if ((await select.getAttribute('aria-expanded')) !== 'true') await select.click({force: true})
    await expect(option).toBeVisible({timeout: 1000})
  }).toPass({timeout: 10_000})
  await option.click()
}
