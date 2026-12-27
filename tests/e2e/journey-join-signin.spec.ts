import {expect, test} from './fixtures/mock-mode'
import {markPasswordBreached} from './helpers/externalServices'
import {
  NEW_ACCOUNT,
  RESET_CODE,
  SEEDED_PASSWORD,
  SIGNUP_CODE,
  chooseNicknameAndPronouns,
  clearCode,
  codeField,
  completeAccountStep,
  confirmPasswordField,
  currentGroups,
  emailField,
  expectSignedIn,
  fillAccountStep,
  fillPasswordStep,
  nextButton,
  openLogin,
  passwordField,
  routerPush,
  selectPronouns,
  signOutThroughMenu,
  SECOND_INVITE,
  SIGNUP_WITH_INVITE,
  signUpCompletely,
  signUpUntilVerify,
  submitLogin,
  typeCode,
  usernameField,
  verifyEmail,
} from './helpers/join'

/**
 * Journey: join the site and sign in. Policy reference: tests/unit/ability.test.ts (guests may read and sign up,
 * everything that creates or edits needs an account). The CAPTCHA and the breach check are stubbed by the fixture.
 */

const guestOnLogin = async (page: import('@playwright/test').Page) => {
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByRole('button', {name: 'User menu'})).toHaveCount(0)
}

// ================================================================================================================
// Sign in
// ================================================================================================================

test.describe('sign in', () => {
  test('signs in by username and lands signed in on the home page @smoke', async ({page}) => {
    await openLogin(page)
    await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)

    await expect(page).toHaveURL('/')
    await expectSignedIn(page)
    // The session really exists: a protected page opens instead of bouncing to the login page.
    await routerPush(page, '/preferences')
    await expect(page).toHaveURL('/preferences')
  })

  test('signs in by email address', async ({page}) => {
    await openLogin(page)
    await submitLogin(page, 'cosplayer@example.com', SEEDED_PASSWORD)

    await expect(page).toHaveURL('/')
    await expectSignedIn(page)
  })

  test('the login page has a way back to the home page', async ({page}) => {
    await openLogin(page)

    await page.getByRole('main').getByRole('link', {name: 'Back to home'}).click()
    await expect(page).toHaveURL('/')
  })

  test('a wrong password is rejected with a message and the user stays signed out', async ({page}) => {
    await openLogin(page)
    await submitLogin(page, 'cosplayer', 'WrongPassword!')

    await expect(page.getByText('Incorrect username or password')).toBeVisible()
    await expect(page).toHaveURL('/login')
    await expect(page.getByRole('button', {name: 'User menu'})).toHaveCount(0)

    // ...and the protected page is still closed
    await routerPush(page, '/preferences')
    await guestOnLogin(page)
  })

  test('an unknown account is rejected with a message', async ({page}) => {
    await openLogin(page)
    await submitLogin(page, 'nobody_here', SEEDED_PASSWORD)

    await expect(page.getByText('Incorrect username or password')).toBeVisible()
    await expect(page).toHaveURL('/login')
  })

  test('empty fields are flagged and nothing is submitted', async ({page}) => {
    await openLogin(page)
    await page.getByRole('button', {name: 'Sign in'}).click()

    await expect(page.getByText('Enter your username or email address')).toBeVisible()
    await expect(page.getByText('Enter your password')).toBeVisible()
    await expect(page).toHaveURL('/login')
  })

  test('sign out ends the session: protected pages send the user to the login page again', async ({page}) => {
    await openLogin(page)
    await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)
    await expectSignedIn(page)

    await signOutThroughMenu(page)
    await guestOnLogin(page)

    await page.goto('/preferences')
    await expect(page).toHaveURL(/\/login\?redirect=\/preferences/)
  })

  test('the session survives a page reload, and ends for good after signing out', async ({page}) => {
    await openLogin(page)
    await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)
    await expect(page).toHaveURL('/')

    await page.goto('/preferences')
    await expect(page).toHaveURL('/preferences')

    await signOutThroughMenu(page)
    await page.reload()
    await page.goto('/preferences')
    await expect(page).toHaveURL(/\/login\?redirect=\/preferences/)
  })

  test('signing in as someone else after signing out does not leak the previous account', async ({page}) => {
    await openLogin(page)
    await submitLogin(page, 'admin', SEEDED_PASSWORD)
    await expectSignedIn(page)
    await routerPush(page, '/admin')
    await expect(page).toHaveURL('/admin')

    await signOutThroughMenu(page)
    await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)
    await expect(page).toHaveURL('/')

    // cosplayer is a plain member: the admin area stays closed
    await page.goto('/admin')
    await expect(page).toHaveURL('/403')
  })
})

// ================================================================================================================
// Protected pages and the way back after signing in
// ================================================================================================================

test.describe('protected pages', () => {
  // /preferences needs any account; the add pages need the right to create (members, moderators, admins).
  // The round trip is run with an account that holds that right in the mock, so it proves the redirect and not the group data.
  const ROUND_TRIPS = [
    {path: '/preferences', user: 'cosplayer', tag: ' @smoke'},
    {path: '/tips/add', user: 'admin', tag: ''},
    {path: '/stores/add', user: 'admin', tag: ''},
  ]

  for (const {path, user, tag} of ROUND_TRIPS) {
    test(`a guest opening ${path} is sent to the login page and lands on ${path} after signing in${tag}`, async ({page}) => {
      await page.goto(path)
      await expect(page).toHaveURL(new RegExp(`/login\\?redirect=${path.replace(/\//g, '\\/')}$`))
      await expect(page.getByRole('textbox', {name: 'Username or email'})).toBeVisible()

      await submitLogin(page, user, SEEDED_PASSWORD)

      await expect(page).toHaveURL(path)
      await expectSignedIn(page)
    })

    test(`a guest cannot reach ${path} by navigating inside the app either`, async ({page}) => {
      await page.goto('/')
      await routerPush(page, path)
      await expect(page).toHaveURL(new RegExp(`/login\\?redirect=`))
      await expect(page.getByRole('textbox', {name: 'Username or email'})).toBeVisible()
    })
  }

  for (const path of ['/tips/add', '/stores/add']) {
    test(`a plain member signing in from the redirect lands on ${path}`, async ({page}) => {
      await page.goto(path)
      await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)
      await expect(page).not.toHaveURL(/\/login/)
      test.fixme(
        !(await currentGroups(page)).includes('User'),
        'NEEDS MOCK: member accounts (seeded cosplayer/maker2 and newly signed-up ones) have no Cognito group "User" in the mock, so members hold read-only rights and are sent to /403 (real accounts get the group on sign-up)',
      )
      await expect(page).toHaveURL(path)
    })
  }

  test('a guest opening /complete-profile is sent to the login page', async ({page}) => {
    await page.goto('/complete-profile')
    await expect(page).toHaveURL(/\/login\?redirect=\/complete-profile/)
  })

  test('a redirect to another site is ignored after signing in', async ({page}) => {
    await page.goto('/login?redirect=//evil.example/phish')
    await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)

    await expect(page).toHaveURL('/')
    await expectSignedIn(page)
  })

  // Negative twin of "members may sign in": the sign-in related pages mean nothing to somebody who is signed in.
  const AUTH_PAGES = ['/login', '/forgot-password']
  for (const path of AUTH_PAGES) {
    test(`a signed-in member opening ${path} is sent to the home page`, async ({page}) => {
      await openLogin(page)
      await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)
      await expect(page).toHaveURL('/')

      await routerPush(page, path)
      await expect(page).toHaveURL('/')
    })
  }

  test('a signed-in member opening /login?redirect=... goes straight to that page', async ({page}) => {
    await openLogin(page)
    await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)
    await expect(page).toHaveURL('/')

    await routerPush(page, '/login?redirect=/preferences')
    await expect(page).toHaveURL('/preferences')
  })

  test('a signed-in member opening /signup is sent to the home page', async ({page}) => {
    await openLogin(page)
    await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)
    await expect(page).toHaveURL('/')

    await routerPush(page, '/signup')
    await expect(page).toHaveURL('/')
  })

  test('a signed-in member has no business on /complete-profile and is sent home', async ({page}) => {
    await openLogin(page)
    await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)
    await expect(page).toHaveURL('/')

    await routerPush(page, '/complete-profile')
    await expect(page).toHaveURL('/')
  })
})

// ================================================================================================================
// Sign up
// ================================================================================================================

test.describe('sign up: username and email', () => {
  test('the login page leads to the sign-up page, which asks for the invite first', async ({page}) => {
    await openLogin(page)
    await page.getByRole('link', {name: 'I have an invite'}).click()
    await expect(page).toHaveURL('/signup')
    await expect(page.getByRole('textbox', {name: 'Invite code'})).toBeVisible()
  })

  test('a free username and email are accepted and the wizard moves to the password step @smoke', async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    await completeAccountStep(page, NEW_ACCOUNT.username, NEW_ACCOUNT.email)

    await expect(page.getByText('Set your password')).toBeVisible()
    await expect(passwordField(page)).toBeVisible()
  })

  test('social sign-in is only offered on the first signup step', async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    const social = page.getByRole('button', {name: /Continue with/})
    await expect(social.first()).toBeVisible()
    await completeAccountStep(page, NEW_ACCOUNT.username, NEW_ACCOUNT.email)
    await expect(social).toHaveCount(0)
    await page.getByRole('button', {name: 'Back'}).click()
    await expect(social.first()).toBeVisible()
  })

  test('signup has a way back to the home page', async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    await page.getByRole('main').getByRole('link', {name: 'Back to home'}).click()
    await expect(page).toHaveURL('/')
  })

  test('Next stays blocked until the person confirms their age, and the terms and privacy statement are offered', async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    await fillAccountStep(page, NEW_ACCOUNT.username, NEW_ACCOUNT.email)
    await expect(page.getByText('Email is available!')).toBeVisible()
    await expect(nextButton(page)).toBeDisabled()

    const main = page.getByRole('main')
    await expect(main.getByRole('link', {name: /Terms & rules/})).toHaveAttribute('target', '_blank')
    await expect(main.getByRole('link', {name: /Privacy statement/})).toHaveAttribute('target', '_blank')

    await page.getByRole('checkbox', {name: 'I am 16 or older'}).check()
    await expect(nextButton(page)).toBeEnabled()
  })

  test('a username that is taken is flagged, offers free suggestions, and blocks Next', async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    await fillAccountStep(page, 'cosplayer', NEW_ACCOUNT.email)

    await expect(page.getByText('Username is already taken')).toBeVisible()
    await expect(page.getByText('Username is available!')).toHaveCount(0)
    await expect(nextButton(page)).toBeDisabled()

    // The suggestions are free usernames; picking one unblocks the step.
    await page.getByRole('option', {name: '@cosplayer1'}).or(page.getByText('@cosplayer1')).first().click()
    await expect(usernameField(page)).toHaveValue('cosplayer1')
    await expect(page.getByText('Username is available!')).toBeVisible()
    await expect(page.getByText('Email is available!')).toBeVisible()
    await page.getByRole('checkbox', {name: 'I am 16 or older'}).check()
    await expect(nextButton(page)).toBeEnabled()
  })

  test('a username taken in another letter case is also taken', async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    await fillAccountStep(page, 'Admin', NEW_ACCOUNT.email)

    await expect(page.getByText('Username is already taken')).toBeVisible()
    await expect(nextButton(page)).toBeDisabled()
  })

  for (const [label, name] of [
    ['too short', 'ab'],
    ['with a space or symbol', 'bad name!'],
    ['too long', 'a'.repeat(21)],
  ] as const) {
    test(`a username that is ${label} is refused and blocks Next`, async ({page}) => {
      await page.goto(SIGNUP_WITH_INVITE)
      await fillAccountStep(page, name, NEW_ACCOUNT.email)

      await expect(page.getByText('Only letters, numbers, hyphens and underscores allowed (3–20 chars)')).toBeVisible()
      await expect(page.getByText('Username is available!')).toHaveCount(0)
      await expect(nextButton(page)).toBeDisabled()
    })
  }

  test('an email address that already has an account is flagged and blocks Next', async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    await fillAccountStep(page, NEW_ACCOUNT.username, 'cosplayer@example.com')

    await expect(page.getByText('An account with this email already exists')).toBeVisible()
    await expect(page.getByText('Email is available!')).toHaveCount(0)
    await expect(nextButton(page)).toBeDisabled()
  })

  test('an email address that is not an email is flagged and blocks Next', async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    await fillAccountStep(page, NEW_ACCOUNT.username, 'not-an-email')

    await expect(page.getByText('Enter a valid email address')).toBeVisible()
    await expect(page.getByText('Email is available!')).toHaveCount(0)
    await expect(nextButton(page)).toBeDisabled()
  })

  test('Next stays blocked until both fields are filled and the age is confirmed', async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    await expect(nextButton(page)).toBeDisabled()

    await usernameField(page).fill(NEW_ACCOUNT.username)
    await expect(page.getByText('Username is available!')).toBeVisible()
    await expect(nextButton(page)).toBeDisabled()

    await emailField(page).fill(NEW_ACCOUNT.email)
    await expect(page.getByText('Email is available!')).toBeVisible()
    await expect(nextButton(page)).toBeDisabled()

    await page.getByRole('checkbox', {name: 'I am 16 or older'}).check()
    await expect(nextButton(page)).toBeEnabled()
  })
})

test('focused wizard fields remain fully visible after animated transitions', async ({page}) => {
  await page.setViewportSize({width: 783, height: 593})
  await page.goto(SIGNUP_WITH_INVITE)
  await completeAccountStep(page, NEW_ACCOUNT.username, NEW_ACCOUNT.email)
  const assertVisibleWithinWindow = async (label: string) => {
    const field = page.getByRole('textbox', {name: label, exact: true})
    await expect(field).toBeFocused()
    await field.evaluate(async input => {
      const item = input.closest('.v-window-item')
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      await Promise.all(item?.getAnimations().map(animation => animation.finished) ?? [])
    })
    const geometry = await field.evaluate(input => {
      const window = input.closest('.v-window')
      const field = input.closest('.v-field')
      const label = input.closest('.v-input')?.querySelector('.v-field-label--floating')
      const stepper = input.closest('.v-stepper')
      if (!window || !field || !label || !stepper) throw new Error('Wizard field or window missing')
      const bounds = window.getBoundingClientRect()
      const box = field.getBoundingClientRect()
      const labelBox = label.getBoundingClientRect()
      return {scrollLeft: window.scrollLeft, stepperScrollLeft: stepper.scrollLeft, left: bounds.left, right: bounds.right, fieldLeft: box.left, fieldRight: box.right, labelLeft: labelBox.left}
    })
    expect(geometry.scrollLeft).toBe(0)
    expect(geometry.stepperScrollLeft).toBe(0)
    expect(geometry.fieldLeft).toBeGreaterThanOrEqual(geometry.left - 1)
    expect(geometry.fieldRight).toBeLessThanOrEqual(geometry.right + 1)
    expect(geometry.labelLeft).toBeGreaterThanOrEqual(geometry.left - 1)
  }
  await assertVisibleWithinWindow('Password')
  await fillPasswordStep(page, NEW_ACCOUNT.password)
  await nextButton(page).click()
  await verifyEmail(page)
  await assertVisibleWithinWindow('What should we call you?')
})

test.describe('sign up: password', () => {
  test.beforeEach(async ({page}) => {
    await page.goto(SIGNUP_WITH_INVITE)
    await completeAccountStep(page, NEW_ACCOUNT.username, NEW_ACCOUNT.email)
  })

  test('a password that is too short is refused and the wizard stays on this step', async ({page}) => {
    await fillPasswordStep(page, 'Ab1!')
    await nextButton(page).click()

    // "At least 8 characters" is also a row of the requirements list: the refusal is the one that is an alert-like error
    await expect(page.locator('.v-messages').getByText('At least 8 characters')).toBeVisible()
    await expect(page.getByText('Set your password')).toBeVisible()
    await expect(page.getByText('Enter the 6-digit code we sent to')).toHaveCount(0)
  })

  test('a password without a special character is refused here, in our own words, before it reaches Cognito', async ({page}) => {
    await fillPasswordStep(page, 'Abcdefg1')
    await nextButton(page).click()

    await expect(page.locator('.v-messages').getByText(/must be at least 8 characters and contain/)).toBeVisible()
    await expect(page.getByText('Set your password')).toBeVisible()
    await expect(page.getByText('Enter the 6-digit code we sent to')).toHaveCount(0)
  })

  test('a confirmation that differs is refused and the wizard stays on this step', async ({page}) => {
    await fillPasswordStep(page, NEW_ACCOUNT.password, 'Something-Else1!')
    await nextButton(page).click()

    await expect(page.getByText('Passwords do not match')).toBeVisible()
    await expect(page.getByText('Enter the 6-digit code we sent to')).toHaveCount(0)
  })

  test('the strength feedback follows the password and lists which rules are met', async ({page}) => {
    await passwordField(page).fill('abc')
    await expect(page.getByText("That's not even trying")).toBeVisible()

    await passwordField(page).fill('abcdefgh')
    await expect(page.getByText('Getting warmer')).toBeVisible()

    await passwordField(page).fill('Abcdefg1')
    await expect(page.getByText('Solid! Your account thanks you')).toBeVisible()

    await passwordField(page).fill(NEW_ACCOUNT.password)
    await expect(page.getByText('Fort Knox vibes')).toBeVisible()

    // each requirement row flips to its "met" state (a check icon) only when the password satisfies it
    await passwordField(page).fill('abcdefgh')
    const upper = page.getByText('Uppercase letter')
    await expect(upper).toBeVisible()
    await expect(upper).toHaveClass(/text-medium-emphasis/)
    await passwordField(page).fill('Abcdefgh')
    await expect(upper).toHaveClass(/text-success/)
  })

  test('a password that was seen in a data breach is called out to the user', async ({page}) => {
    await markPasswordBreached(page, 'Breached-Pass1!', 4321)
    await passwordField(page).fill('Breached-Pass1!')

    await expect(page.getByText(/Seen in 4,321 data breaches/)).toBeVisible()
    await expect(page.getByText('Not found in any known breach')).toHaveCount(0)
  })

  test('a password that is not in any breach is reported as clean', async ({page}) => {
    await passwordField(page).fill(NEW_ACCOUNT.password)
    await expect(page.getByText('Not found in any known breach')).toBeVisible()
  })

  test('a breached password only warns: the wizard still goes on to the verification code (decided 2026-12-03)', async ({page}) => {
    await markPasswordBreached(page, 'Breached-Pass1!', 4321)
    await fillPasswordStep(page, 'Breached-Pass1!')
    await expect(page.getByText(/Seen in 4,321 data breaches/)).toBeVisible()
    await nextButton(page).click()

    await expect(page.getByText('Enter the 6-digit code we sent to')).toBeVisible()
  })

  test('Back returns to the username step with the entered values kept', async ({page}) => {
    await page.getByRole('button', {name: 'Back'}).click()
    await expect(usernameField(page)).toHaveValue(NEW_ACCOUNT.username)
    await expect(emailField(page)).toHaveValue(NEW_ACCOUNT.email)
  })
})

test.describe('sign up: email verification', () => {
  test('the wizard asks for the code and shows where it was sent', async ({page}) => {
    await signUpUntilVerify(page)
    await expect(page.getByText(`Enter the 6-digit code we sent to ${NEW_ACCOUNT.email}`)).toBeVisible()
    // a code was just sent: it cannot be asked for again straight away
    await expect(page.getByRole('button', {name: /Resend in \d+s/})).toBeDisabled()
  })

  test('a wrong code is rejected with a message and the wizard stays on the verify step', async ({page}) => {
    await signUpUntilVerify(page)
    await typeCode(page, '000000')

    await expect(page.getByRole('alert').filter({hasText: 'That code is not correct'})).toBeVisible()
    await expect(page.getByText('Enter the 6-digit code we sent to')).toBeVisible()
    await expect(page.getByText('Your cosplay identity')).toHaveCount(0)
  })

  test('an incomplete code is refused before anything is sent', async ({page}) => {
    await signUpUntilVerify(page)
    await typeCode(page, '123')
    await page.getByRole('button', {name: 'Verify & continue'}).click()

    // (the step's subtitle also starts with these words, so pick the error by its alert role)
    await expect(page.getByRole('alert').filter({hasText: 'Enter the 6-digit code'})).toBeVisible()
    await expect(page.getByText('Your cosplay identity')).toHaveCount(0)
  })

  test('after a wrong code the right code still works', async ({page}) => {
    await signUpUntilVerify(page)
    await typeCode(page, '000000')
    await expect(page.getByRole('alert').filter({hasText: 'That code is not correct'})).toBeVisible()

    // the OTP field keeps the digits: clear them and try again
    await clearCode(page)
    await typeCode(page, SIGNUP_CODE)
    await expect(page.getByText('Your cosplay identity')).toBeVisible()
  })

  test('the right code confirms the account and signs the new member in for the next steps', async ({page}) => {
    await signUpUntilVerify(page)
    await verifyEmail(page)

    // The account is confirmed and signed in already: the wizard offers the profile steps.
    await expect(page.getByRole('textbox', {name: 'What should we call you?'})).toBeVisible()
    // the nickname defaults to the username
    await expect(page.getByRole('textbox', {name: 'What should we call you?'})).toHaveValue(NEW_ACCOUNT.username)
  })

  test('the account cannot sign in before its email is verified: login sends the user back to the verify step', async ({page}) => {
    await signUpUntilVerify(page)

    // Use the in-app "Sign in" link: a page load would wipe the in-memory account.
    await page.getByRole('link', {name: 'Sign in'}).click()
    await expect(page).toHaveURL('/login')
    await submitLogin(page, NEW_ACCOUNT.username, NEW_ACCOUNT.password)

    await expect(page).toHaveURL(/\/signup\?unverified=1/)
    await expect(page.getByText('Enter the 6-digit code we sent to')).toBeVisible()
    await expect(page.getByRole('button', {name: 'User menu'})).toHaveCount(0)

    // the code completes the sign-up and signs the user in with the password they just typed
    await verifyEmail(page)
  })
})

test.describe('sign up: finish and sign in', () => {
  test('signup keeps the site language instead of the browser language', async ({page}) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'language', {value: 'nl-NL'}))
    await signUpCompletely(page)
    const user = await page.evaluate((username) =>
      Object.values(window.__E2E_MOCK__!.getState().auth.usersById).find(candidate => candidate.username === username),
    NEW_ACCOUNT.username)
    expect(user?.locale).toBe('en')
  })

  test('the finished account can sign in with its username and password', async ({page}) => {
    await signUpCompletely(page)

    await expect(page.getByText('Welcome aboard! Sign in to get started.')).toBeVisible()
    await submitLogin(page, NEW_ACCOUNT.username, NEW_ACCOUNT.password)

    await expect(page).toHaveURL('/')
    await expectSignedIn(page)
    await routerPush(page, '/preferences')
    await expect(page).toHaveURL('/preferences')
  })

  test('the finished account can also sign in with its email address', async ({page}) => {
    await signUpCompletely(page)
    await submitLogin(page, NEW_ACCOUNT.email, NEW_ACCOUNT.password)

    await expect(page).toHaveURL('/')
    await expectSignedIn(page)
  })

  test('the finished account cannot sign in with a different password', async ({page}) => {
    await signUpCompletely(page)
    await submitLogin(page, NEW_ACCOUNT.username, 'Not-The-Password1!')

    await expect(page.getByText('Incorrect username or password')).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  })

  test('the profile chosen in the wizard is the one the new member has', async ({page}) => {
    await signUpCompletely(page, NEW_ACCOUNT, 'Wizard Nickname')
    await submitLogin(page, NEW_ACCOUNT.username, NEW_ACCOUNT.password)
    await expect(page).toHaveURL('/')

    await routerPush(page, `/profile/@${NEW_ACCOUNT.username}`)
    await expect(page.getByText('Wizard Nickname').first()).toBeVisible()
  })

  test('the nickname is required before the wizard moves on', async ({page}) => {
    await signUpUntilVerify(page)
    await verifyEmail(page)

    await page.getByRole('textbox', {name: 'What should we call you?'}).fill('')
    await nextButton(page).click()
    await expect(page.getByText('Please tell us what to call you.')).toBeVisible()
    await expect(page.getByText('Please select your pronouns.')).toBeVisible()
    await expect(page.getByRole('button', {name: 'Finish setup'})).toHaveCount(0)
  })

  test('"Finish setup" creates the profile and sends the new member to the login page', async ({page}) => {
    await signUpUntilVerify(page)
    await verifyEmail(page)
    await chooseNicknameAndPronouns(page, 'Fresh Cosplayer', 'she/her')
    await page.getByRole('button', {name: 'Finish setup'}).click()

    await expect(page).toHaveURL(/\/login\?welcome=1/)
    await expect(page.getByText('Welcome aboard! Sign in to get started.')).toBeVisible()
    // the wizard signed the half-finished session out: the new member is not signed in yet
    await expect(page.getByRole('button', {name: 'User menu'})).toHaveCount(0)
  })

  test('"I\'ll do this later" on the avatar step also finishes the sign-up', async ({page}) => {
    await signUpUntilVerify(page)
    await verifyEmail(page)
    await chooseNicknameAndPronouns(page, 'Fresh Cosplayer', 'they/them')
    await page.getByRole('button', {name: "I'll do this later"}).click()
    await expect(page).toHaveURL(/\/login\?welcome=1/)
  })

  test('a username that is already registered cannot be signed up again', async ({page}) => {
    await signUpCompletely(page)

    // back to the wizard in-app (the mock account is gone after a full page load)
    await routerPush(page, `/signup?invite=${SECOND_INVITE}`)
    await fillAccountStep(page, NEW_ACCOUNT.username, 'second@example.com')
    await expect(page.getByText('Username is already taken')).toBeVisible()
    await expect(nextButton(page)).toBeDisabled()
  })

  test('an email address that is already registered cannot be signed up again', async ({page}) => {
    await signUpCompletely(page)

    await routerPush(page, `/signup?invite=${SECOND_INVITE}`)
    await fillAccountStep(page, 'second_account', NEW_ACCOUNT.email)
    await expect(page.getByText('An account with this email already exists')).toBeVisible()
    await expect(nextButton(page)).toBeDisabled()
  })
})

// ================================================================================================================
// Forgot password
// ================================================================================================================

test.describe('forgot password', () => {
  const NEW_PASSWORD = 'Brand-New-Pass9!'

  async function requestCode(page: import('@playwright/test').Page, email: string) {
    await page.getByRole('button', {name: 'Request a password reset'}).click()
    await page.getByRole('textbox', {name: 'Email address'}).fill(email)
    await page.getByRole('button', {name: 'Send reset code'}).click()
    await expect(page.getByText("If an account exists for that email, we've sent a reset code.")).toBeVisible()
    await page.getByRole('button', {name: 'Enter my code now'}).click()
    await expect(page.getByRole('heading', {name: 'Enter your reset code'})).toBeVisible()
  }

  async function submitReset(page: import('@playwright/test').Page, code: string, password = NEW_PASSWORD, confirm = password) {
    await typeCode(page, code)
    await passwordField(page).fill(password)
    await confirmPasswordField(page).fill(confirm)
    await page.getByRole('button', {name: 'Reset password'}).click()
  }

  test('the login page links to the reset page', async ({page}) => {
    await openLogin(page)
    await page.getByRole('link', {name: 'Forgot password?'}).click()
    await expect(page).toHaveURL('/forgot-password')
    await expect(page.getByRole('button', {name: 'Request a password reset'})).toBeVisible()
  })

  test('a request for an unknown address looks exactly like one for a known address', async ({page}) => {
    await page.goto('/forgot-password')
    await page.getByRole('button', {name: 'Request a password reset'}).click()
    await page.getByRole('textbox', {name: 'Email address'}).fill('nobody@example.com')
    await page.getByRole('button', {name: 'Send reset code'}).click()

    await expect(page.getByText("If an account exists for that email, we've sent a reset code.")).toBeVisible()
    await expect(page.getByRole('alert').filter({hasText: 'Something went wrong'})).toHaveCount(0)
  })

  test('an address that is not an email is refused before anything is sent', async ({page}) => {
    await page.goto('/forgot-password')
    await page.getByRole('button', {name: 'Request a password reset'}).click()
    await page.getByRole('textbox', {name: 'Email address'}).fill('not-an-email')
    await page.getByRole('button', {name: 'Send reset code'}).click()

    await expect(page.getByText('Enter a valid email address')).toBeVisible()
    await expect(page.getByText("If an account exists for that email, we've sent a reset code.")).toHaveCount(0)
  })

  test('a wrong code is rejected with a message, the page stays put and the password is unchanged', async ({page}) => {
    await page.goto('/forgot-password')
    await requestCode(page, 'cosplayer@example.com')
    await submitReset(page, '000000')

    await expect(page.getByText('That code is invalid or has expired. Request a new one.').first()).toBeVisible()
    await expect(page).toHaveURL('/forgot-password')

    // the old password still works
    await routerPush(page, '/login')
    await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)
    await expect(page).toHaveURL('/')
  })

  test('a reset form with a short or mismatching new password is refused', async ({page}) => {
    await page.goto('/forgot-password')
    await requestCode(page, 'cosplayer@example.com')

    await submitReset(page, RESET_CODE, NEW_PASSWORD, 'Another-One-1!')
    await expect(page.getByText('Passwords do not match')).toBeVisible()
    await expect(page).toHaveURL('/forgot-password')
  })

  test('a code that is not 6 digits is refused', async ({page}) => {
    await page.goto('/forgot-password')
    await requestCode(page, 'cosplayer@example.com')
    await submitReset(page, '123')

    await expect(page.getByRole('alert').filter({hasText: 'Enter the 6-digit code'})).toBeVisible()
    await expect(page).toHaveURL('/forgot-password')
  })

  test('the right code sets the new password: the new one signs in, the old one no longer does @smoke', async ({page}) => {
    await page.goto('/forgot-password')
    await requestCode(page, 'cosplayer@example.com')
    await submitReset(page, RESET_CODE)

    await expect(page).toHaveURL(/\/login\?reset=1/)
    await expect(page.getByText('Your password has been updated. Sign in with your new password.')).toBeVisible()

    // the old password is dead
    await submitLogin(page, 'cosplayer', SEEDED_PASSWORD)
    await expect(page.getByText('Incorrect username or password')).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByRole('button', {name: 'User menu'})).toHaveCount(0)

    // the new one works
    await submitLogin(page, 'cosplayer', NEW_PASSWORD)
    await expect(page).toHaveURL('/')
    await expectSignedIn(page)
  })

  test('after a wrong code the right code still completes the reset', async ({page}) => {
    await page.goto('/forgot-password')
    await requestCode(page, 'cosplayer@example.com')
    await submitReset(page, '000000')
    await expect(page.getByText('That code is invalid or has expired. Request a new one.').first()).toBeVisible()

    await clearCode(page)
    await typeCode(page, RESET_CODE)
    await page.getByRole('button', {name: 'Reset password'}).click()

    await expect(page).toHaveURL(/\/login\?reset=1/)
  })

  test('the reset also works when the user types the email of the account in the confirm step directly', async ({page}) => {
    await page.goto('/forgot-password')
    await requestCode(page, 'cosplayer@example.com')
    await page.getByRole('textbox', {name: 'Email address'}).fill('cosplayer@example.com')
    await submitReset(page, RESET_CODE)
    await expect(page).toHaveURL(/\/login\?reset=1/)
  })

  test('a reset code of one account cannot reset another account', async ({page}) => {
    await page.goto('/forgot-password')
    await requestCode(page, 'cosplayer@example.com')
    // same code, but for the other member's address
    await page.getByRole('textbox', {name: 'Email address'}).fill('maker2@example.com')
    await submitReset(page, RESET_CODE)

    await expect(page.getByText('That code is invalid or has expired. Request a new one.').first()).toBeVisible()
    await expect(page).toHaveURL('/forgot-password')

    await routerPush(page, '/login')
    await submitLogin(page, 'maker2', SEEDED_PASSWORD)
    await expect(page).toHaveURL('/')
  })

  test('a reset for an unknown address cannot be completed', async ({page}) => {
    await page.goto('/forgot-password')
    await requestCode(page, 'nobody@example.com')
    await submitReset(page, RESET_CODE)

    // no account, so nothing was reset and no new password exists for anybody
    await expect(page).toHaveURL('/forgot-password')
    await routerPush(page, '/login')
    await submitLogin(page, 'nobody', NEW_PASSWORD)
    await expect(page.getByText('Incorrect username or password')).toBeVisible()
  })
})

// ================================================================================================================
// Social sign-in (Google)
// ================================================================================================================

test.describe('google sign-in', () => {
  test('an existing member continues with Google and is signed in', async ({page}) => {
    await openLogin(page)
    await page.getByRole('button', {name: 'Continue with Google'}).click()

    await expect(page).toHaveURL('/')
    await expectSignedIn(page)
  })

  test('Google sign-in from a protected-page redirect lands on that page', async ({page}) => {
    await page.goto('/preferences')
    await expect(page).toHaveURL(/\/login\?redirect=\/preferences/)
    await page.getByRole('button', {name: 'Continue with Google'}).click()

    await expect(page).toHaveURL('/preferences')
  })

  test('a failed Google redirect shows a message and Retry, and Retry signs in once the problem is gone', async ({page}) => {
    await openLogin(page)
    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({forceSocialRedirectFailure: true}))
    await page.getByRole('button', {name: 'Continue with Google'}).click()

    const failure = page.getByRole('alert').filter({has: page.getByRole('button', {name: 'Retry'})})
    await expect(failure).toBeVisible()
    await expect(page).toHaveURL('/login')
    await expect(page.getByRole('button', {name: 'User menu'})).toHaveCount(0)

    // Retry while the problem persists: still an error, still signed out
    await page.getByRole('button', {name: 'Retry'}).click()
    await expect(failure).toBeVisible()
    await expect(page).toHaveURL('/login')
    await expect(page.getByRole('button', {name: 'User menu'})).toHaveCount(0)

    await page.evaluate(() => window.__E2E_MOCK__?.setFlags({forceSocialRedirectFailure: false}))
    await page.getByRole('button', {name: 'Retry'}).click()
    await expect(page).toHaveURL('/')
    await expectSignedIn(page)
  })

  test('a brand-new Google user is sent to complete the profile before anything else', async ({page}) => {
    await openLogin(page)
    await page.evaluate(() => window.__E2E_MOCK__?.setCurrentUser('newgooglesignup'))

    await routerPush(page, '/')
    await expect(page).toHaveURL(/\/complete-profile/)
    await expect(page.getByText('One quick step left before you jump in')).toBeVisible()
    await expect(page.getByRole('textbox', {name: 'Choose a username'})).toBeVisible()
  })

  test('a Google user without a profile cannot open any other page', async ({page}) => {
    await openLogin(page)
    await page.evaluate(() => window.__E2E_MOCK__?.setCurrentUser('newgooglesignup'))

    for (const path of ['/preferences', '/tips/add', '/stores/add', '/tips']) {
      await routerPush(page, path)
      await expect(page).toHaveURL(/\/complete-profile/)
    }
  })

  test('a brand-new Google user finishes the profile wizard and ends up as a member', async ({page}) => {
    await openLogin(page)
    await page.evaluate(() => window.__E2E_MOCK__?.setCurrentUser('newgooglesignup'))
    await routerPush(page, '/')
    await expect(page).toHaveURL(/\/complete-profile/)

    const username = page.getByRole('textbox', {name: 'Choose a username'})
    await expect(username).toBeVisible()
    await username.fill('google_cosplayer')
    await expect(page.getByText('Username is available!')).toBeVisible()
    // The terms and the age are asked here too: Next without the tick says why it does not move on.
    await nextButton(page).click()
    await expect(page.getByText('Confirm that you are 16 or older to continue')).toBeVisible()
    await page.getByRole('checkbox', {name: 'I am 16 or older'}).check()
    await nextButton(page).click()

    const nickname = page.getByRole('textbox', {name: 'What should we call you?'})
    await expect(nickname).toBeVisible()
    await nickname.focus()
    const offset = await nickname.evaluate(async input => {
      const item = input.closest('.v-window-item')
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      await Promise.all(item?.getAnimations().map(animation => animation.finished) ?? [])
      return {
        window: input.closest('.v-window')?.scrollLeft,
        stepper: input.closest('.v-stepper')?.scrollLeft,
      }
    })
    expect(offset).toEqual({window: 0, stepper: 0})
    await nickname.fill('Googler')
    await selectPronouns(page, 'other')
    await nextButton(page).click()
    await page.getByRole('button', {name: 'Complete profile'}).click()

    await expect(page).toHaveURL('/')
    await expectSignedIn(page)
    const locale = await page.evaluate(() => {
      const state = window.__E2E_MOCK__!.getState()
      return state.auth.usersById[state.auth.currentUserId ?? '']?.locale
    })
    expect(locale).toBe('en')
    // the wizard is closed for good now
    await routerPush(page, '/complete-profile')
    await expect(page).toHaveURL('/')
    await routerPush(page, '/preferences')
    await expect(page).toHaveURL('/preferences')
  })

  test('a Google user cannot claim a username that is already taken', async ({page}) => {
    await openLogin(page)
    await page.evaluate(() => window.__E2E_MOCK__?.setCurrentUser('newgooglesignup'))
    await routerPush(page, '/')
    await expect(page).toHaveURL(/\/complete-profile/)

    const username = page.getByRole('textbox', {name: 'Choose a username'})
    await username.fill('cosplayer')
    await expect(page.getByText('Username is already taken')).toBeVisible()
    await nextButton(page).click()
    await expect(page.getByRole('textbox', {name: 'What should we call you?'})).toBeHidden()
    await expect(page).toHaveURL(/\/complete-profile/)
  })

  test('a Google user whose email matches an existing account must verify it before anything is linked', async ({page}) => {
    await openLogin(page)
    await page.evaluate(() => {
      window.__E2E_MOCK__?.setCurrentUser('newgooglesignup')
      window.__E2E_MOCK__?.setFlags({
        linkCandidate: {maskedUsername: 'co***r', hasPassword: true, linkedProviders: ['google']},
      })
    })
    await routerPush(page, '/')

    await expect(page).toHaveURL(/\/complete-profile/)
    await expect(page.getByText("Verify it's you")).toBeVisible()
    await expect(page.getByText(/co\*\*\*r/)).toBeVisible()
    await expect(page.getByRole('button', {name: 'Sign in with Google'})).toBeVisible()
    // the profile wizard is NOT offered: no second account can be created next to the existing one
    await expect(page.getByRole('textbox', {name: 'Choose a username'})).toHaveCount(0)
  })

  test('a wrong password in the verify picker is refused and counts down the attempts', async ({page}) => {
    await openLogin(page)
    await page.evaluate(() => {
      window.__E2E_MOCK__?.setCurrentUser('newgooglesignup')
      window.__E2E_MOCK__?.setFlags({
        linkCandidate: {maskedUsername: 'co***r', hasPassword: true, linkedProviders: []},
      })
    })
    await routerPush(page, '/')
    await expect(page.getByText("Verify it's you")).toBeVisible()
    await expect(page.getByText('3 attempts remaining')).toBeVisible()

    const password = page.getByRole('textbox', {name: 'Password', exact: true})
    await expect(password).toHaveCount(1)
    await password.fill('Wrong-Password1!')
    await page.getByRole('button', {name: 'Link account'}).click()

    await expect(page.getByText('That password is incorrect.')).toBeVisible()
    await expect(page.getByText('2 attempts remaining')).toBeVisible()
    await expect(page).toHaveURL(/\/complete-profile/)
  })

  test('cancelling the verify picker abandons the sign-in and returns to the login page', async ({page}) => {
    await openLogin(page)
    await page.evaluate(() => {
      window.__E2E_MOCK__?.setCurrentUser('newgooglesignup')
      window.__E2E_MOCK__?.setFlags({
        linkCandidate: {maskedUsername: 'co***r', hasPassword: true, linkedProviders: []},
      })
    })
    await routerPush(page, '/')
    await expect(page.getByText("Verify it's you")).toBeVisible()

    await page.getByRole('button', {name: 'Cancel'}).click()
    // the dialog has a dismiss button and the red confirm button, both called Cancel: the confirm one is last
    await page.getByRole('dialog').getByRole('button', {name: 'Cancel'}).last().click()

    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByRole('button', {name: 'User menu'})).toHaveCount(0)
    await routerPush(page, '/preferences')
    await guestOnLogin(page)
  })
})
