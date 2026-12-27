import {BETA} from '@amplify/modules/generic/shared/config'
import {INVITE_INVALID} from '@amplify/modules/users/invites/invite-code'
import {mockInvites} from './invites'
import {Hub} from './utils'
import {getMockState, nextMockId, nextMockToken} from './state'

const MOCK_CURRENT_USER_STORAGE_KEY = 'e2e-mock-current-user-id'

/** The only code the mock accepts as a TOTP code, for sign-in and for setting TOTP up. */
export const MOCK_TOTP_CODE = '123456'
const MOCK_TOTP_SECRET = 'JBSWY3DPEHPK3PXP'

type AuthErrorName =
  | 'UserLambdaValidationException'
  | 'UserNotFoundException'
  | 'UserNotConfirmedException'
  | 'UsernameExistsException'
  | 'AliasExistsException'
  | 'NotAuthorizedException'
  | 'CodeMismatchException'
  | 'ExpiredCodeException'
  | 'UserNotAuthenticatedException'

const createAuthError = (name: AuthErrorName, message: string) => {
  const err = new Error(message) as Error & {name: AuthErrorName}
  err.name = name
  return err
}

const findUserByUsername = (username: string) => {
  const {usersById} = getMockState().auth
  return Object.values(usersById).find((user) => user.username.toLowerCase() === username.toLowerCase()) ?? null
}

const findUserByEmail = (email: string) => {
  const {usersById} = getMockState().auth
  return Object.values(usersById).find((user) => user.email.toLowerCase() === email.toLowerCase()) ?? null
}

const getCurrentAuthUser = () => {
  const state = getMockState()
  const userId = state.auth.currentUserId
  if (!userId) {
    throw createAuthError('UserNotAuthenticatedException', 'No signed in user')
  }

  const user = state.auth.usersById[userId]
  if (!user) {
    throw createAuthError('UserNotAuthenticatedException', 'Signed in user missing')
  }

  return user
}

const emitAuthEvent = (event: string, payload: Record<string, unknown> = {}) => {
  Hub.dispatch('auth', {event, ...payload})
}

const signInUser = (userId: string) => {
  const state = getMockState()
  state.auth.currentUserId = userId
  state.auth.pendingSignInChallengeUserId = null
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(MOCK_CURRENT_USER_STORAGE_KEY, userId)
  }
  emitAuthEvent('signedIn', {userId})
}

export async function fetchAuthSession() {
  const state = getMockState()
  const userId = state.auth.currentUserId

  if (!userId) {
    return {identityId: 'mock-identity-guest'} as const
  }

  const user = state.auth.usersById[userId]
  const groups = user.groups ?? []

  return {
    identityId: `mock-identity-${user.userId}`,
    tokens: {
      accessToken: {
        payload: {
          sub: user.userId,
          username: user.username,
          'cognito:groups': groups,
          email: user.email,
        },
      },
      idToken: {
        payload: {
          sub: user.userId,
          email: user.email,
          preferred_username: user.username,
        },
      },
    },
  }
}

export async function fetchUserAttributes() {
  const user = getCurrentAuthUser()
  return {
    email: user.email,
    locale: user.locale,
    'custom:pronouns': user.pronouns ?? '',
    'custom:lastSeen': user.lastSeen ?? '',
    'custom:passwordSetAt': user.passwordSetAt ?? '',
    identities: JSON.stringify(user.identities ?? []),
  }
}

export async function updateUserAttributes(input: {userAttributes: {locale?: string}}) {
  const user = getCurrentAuthUser()
  if (input.userAttributes.locale !== undefined) user.locale = input.userAttributes.locale
  return {locale: {isUpdated: true, nextStep: {updateAttributeStep: 'DONE'}}} as const
}

export async function getCurrentUser() {
  const user = getCurrentAuthUser()
  return {
    userId: user.userId,
    username: user.username,
  }
}

export async function signInWithRedirect(_: {provider?: string | {custom: string}; options?: Record<string, unknown>} = {}) {
  const state = getMockState()
  if (state.flags.forceSocialRedirectFailure) {
    emitAuthEvent('signInWithRedirect_failure')
    throw createAuthError('NotAuthorizedException', 'Forced redirect failure')
  }
  const fallbackUser =
    findUserByUsername('cosplayer')
    ?? Object.values(state.auth.usersById).find((candidate) => candidate.confirmed)
    ?? null

  if (!fallbackUser) {
    emitAuthEvent('signInWithRedirect_failure')
    throw createAuthError('UserNotFoundException', 'No user available for redirect sign-in')
  }

  signInUser(fallbackUser.userId)
}

export async function signIn(input: {username: string; password?: string; options?: {authFlowType?: string}}) {
  const state = getMockState()
  const identifier = input.username.trim()
  const user = findUserByUsername(identifier) ?? findUserByEmail(identifier)

  if (!user) {
    throw createAuthError('UserNotFoundException', 'User does not exist')
  }

  if (input.options?.authFlowType === 'CUSTOM_WITHOUT_SRP') {
    state.auth.pendingSignInChallengeUserId = user.userId
    return {
      isSignedIn: false,
      nextStep: {signInStep: 'CONFIRM_SIGN_IN_WITH_CUSTOM_CHALLENGE'},
    } as const
  }

  if (!user.confirmed) {
    return {
      isSignedIn: false,
      nextStep: {signInStep: 'CONFIRM_SIGN_UP'},
    } as const
  }

  if (!user.password || user.password !== input.password) {
    throw createAuthError('NotAuthorizedException', 'Incorrect username or password')
  }

  if (user.totpEnabled) {
    state.auth.pendingTotpUserId = user.userId
    return {
      isSignedIn: false,
      nextStep: {signInStep: 'CONFIRM_SIGN_IN_WITH_TOTP_CODE'},
    } as const
  }

  signInUser(user.userId)
  return {
    isSignedIn: true,
    nextStep: {signInStep: 'DONE'},
  } as const
}

export async function confirmSignIn(input: {challengeResponse: string}) {
  const state = getMockState()
  if (state.auth.pendingTotpUserId) {
    const totpUserId = state.auth.pendingTotpUserId
    if (input.challengeResponse !== MOCK_TOTP_CODE) {
      throw createAuthError('CodeMismatchException', 'Invalid code')
    }
    state.auth.pendingTotpUserId = null
    signInUser(totpUserId)
    return {isSignedIn: true, nextStep: {signInStep: 'DONE'}} as const
  }

  const pendingUserId = state.auth.pendingSignInChallengeUserId
  if (!pendingUserId) {
    throw createAuthError('NotAuthorizedException', 'No custom challenge pending')
  }

  const expectedUsername = state.auth.oneTimeTokens[input.challengeResponse]
  const targetUser = state.auth.usersById[pendingUserId]
  if (!expectedUsername || !targetUser || targetUser.username !== expectedUsername) {
    throw createAuthError('CodeMismatchException', 'Invalid challenge response')
  }

  delete state.auth.oneTimeTokens[input.challengeResponse]
  signInUser(pendingUserId)
  return {
    isSignedIn: true,
    nextStep: {signInStep: 'DONE'},
  } as const
}

export async function signOut() {
  const state = getMockState()
  state.auth.currentUserId = null
  state.auth.pendingSignInChallengeUserId = null
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(MOCK_CURRENT_USER_STORAGE_KEY)
  }
  emitAuthEvent('signedOut')
}

const invites = mockInvites(() => getMockState().invites)

export async function signUp(input: {
  username: string
  password: string
  options?: {
    userAttributes?: Record<string, string>
    autoSignIn?: boolean
    clientMetadata?: Record<string, string>
  }
}) {
  const state = getMockState()
  const username = input.username.trim()
  const email = input.options?.userAttributes?.email?.trim() ?? ''

  if (findUserByUsername(username)) {
    throw createAuthError('UsernameExistsException', 'Username already exists')
  }
  if (email && findUserByEmail(email)) {
    throw createAuthError('AliasExistsException', 'Email already exists')
  }

  // The pre-signup trigger; Cognito wraps its message like this.
  if (BETA && !invites.reserve(input.options?.clientMetadata?.inviteCode, {username, email})) {
    throw createAuthError('UserLambdaValidationException', `PreSignUp failed with error ${INVITE_INVALID}.`)
  }

  const userId = nextMockId('mock-user')
  state.auth.usersById[userId] = {
    userId,
    username,
    email,
    password: input.password,
    confirmed: false,
    groups: ['User'], // Cognito's post-authentication trigger adds everyone to User
    passwordSetAt: input.options?.userAttributes?.['custom:passwordSetAt'] ?? '',
    locale: input.options?.userAttributes?.locale,
  }

  state.auth.verificationCodesByUsername[username] = '123456'
  state.auth.pendingAutoSignInUserId = input.options?.autoSignIn ? userId : null

  return {
    isSignUpComplete: false,
    nextStep: {signUpStep: 'CONFIRM_SIGN_UP'},
  } as const
}

export async function confirmSignUp(input: {username: string; confirmationCode: string}) {
  const state = getMockState()
  const user = findUserByUsername(input.username.trim())
  if (!user) {
    throw createAuthError('UserNotFoundException', 'User does not exist')
  }

  const expectedCode = state.auth.verificationCodesByUsername[user.username]
  if (expectedCode !== input.confirmationCode) {
    throw createAuthError('CodeMismatchException', 'Invalid confirmation code')
  }

  // The post-confirmation trigger: without its invite the account is deleted again.
  if (BETA && !invites.redeem(user.username)) {
    delete state.auth.usersById[user.userId]
    throw createAuthError('UserLambdaValidationException', `PostConfirmation failed with error ${INVITE_INVALID}.`)
  }

  user.confirmed = true
  delete state.auth.verificationCodesByUsername[user.username]

  return {isSignUpComplete: true, nextStep: {signUpStep: 'DONE'}} as const
}

export async function autoSignIn() {
  const state = getMockState()
  const userId = state.auth.pendingAutoSignInUserId

  if (!userId) {
    throw createAuthError('NotAuthorizedException', 'No auto sign-in available')
  }

  const user = state.auth.usersById[userId]
  if (!user || !user.confirmed) {
    throw createAuthError('NotAuthorizedException', 'User cannot auto sign-in')
  }

  state.auth.pendingAutoSignInUserId = null
  signInUser(userId)
  return {isSignedIn: true, nextStep: {signInStep: 'DONE'}} as const
}

export async function resendSignUpCode(input: {username: string}) {
  const user = findUserByUsername(input.username.trim())
  if (!user) {
    throw createAuthError('UserNotFoundException', 'User does not exist')
  }
  if (user.confirmed) {
    throw createAuthError('NotAuthorizedException', 'User is already confirmed')
  }

  getMockState().auth.verificationCodesByUsername[user.username] = '123456'
  return {destination: user.email, deliveryMedium: 'EMAIL'} as const
}

export async function resetPassword(input: {username: string}) {
  const user = findUserByUsername(input.username.trim()) ?? findUserByEmail(input.username.trim())
  if (!user) {
    throw createAuthError('UserNotFoundException', 'User does not exist')
  }

  getMockState().auth.resetCodesByUsername[user.username] = '654321'
  return {
    nextStep: {
      resetPasswordStep: 'CONFIRM_RESET_PASSWORD_WITH_CODE',
      codeDeliveryDetails: {destination: user.email},
    },
  } as const
}

export async function confirmResetPassword(input: {username: string; confirmationCode: string; newPassword: string}) {
  const state = getMockState()
  const user = findUserByUsername(input.username.trim()) ?? findUserByEmail(input.username.trim())
  if (!user) {
    throw createAuthError('UserNotFoundException', 'User does not exist')
  }

  const expected = state.auth.resetCodesByUsername[user.username]
  if (expected !== input.confirmationCode) {
    throw createAuthError('CodeMismatchException', 'Invalid reset code')
  }

  user.password = input.newPassword
  user.passwordSetAt = new Date().toISOString()
  delete state.auth.resetCodesByUsername[user.username]
}

export async function updatePassword(input: {oldPassword: string; newPassword: string}) {
  const user = getCurrentAuthUser()
  if (user.password && user.password !== input.oldPassword) {
    throw createAuthError('NotAuthorizedException', 'Current password incorrect')
  }

  user.password = input.newPassword
  user.passwordSetAt = new Date().toISOString()
}

export async function setUpTOTP() {
  const user = getCurrentAuthUser()
  return {
    sharedSecret: MOCK_TOTP_SECRET,
    getSetupUri: (appName: string, username?: string) =>
      new URL(`otpauth://totp/${encodeURIComponent(appName)}:${encodeURIComponent(username ?? user.username)}?secret=${MOCK_TOTP_SECRET}&issuer=${encodeURIComponent(appName)}`),
  }
}

export async function verifyTOTPSetup(input: {code: string}) {
  if (input.code !== MOCK_TOTP_CODE) {
    throw createAuthError('CodeMismatchException', 'Invalid code')
  }
}

export async function updateMFAPreference(input: {totp?: 'ENABLED' | 'DISABLED' | 'PREFERRED' | 'NOT_PREFERRED'}) {
  const user = getCurrentAuthUser()
  user.totpEnabled = input.totp === 'ENABLED' || input.totp === 'PREFERRED' || (input.totp === 'NOT_PREFERRED' && user.totpEnabled === true)
}

export async function fetchMFAPreference() {
  const user = getCurrentAuthUser()
  return user.totpEnabled ? {enabled: ['TOTP' as const], preferred: 'TOTP' as const} : {}
}

export const __mockInternals = {
  issueOneTimeTokenForUsername(username: string): string {
    const token = nextMockToken('link-token')
    getMockState().auth.oneTimeTokens[token] = username
    return token
  },
}
