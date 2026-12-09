type Translate = (key: string) => string

/** Cognito error names with a Dutch/English message of our own: Cognito's own texts are English only. */
const AUTH_ERROR_KEYS: Record<string, string> = {
  InvalidPasswordException: 'auth.errors.passwordPolicy',
  NotAuthorizedException: 'auth.errors.invalidCredentials',
  UserNotFoundException: 'auth.errors.invalidCredentials',
  CodeMismatchException: 'auth.errors.code.mismatch',
  ExpiredCodeException: 'auth.errors.code.expired',
  LimitExceededException: 'auth.errors.tooManyAttempts',
  TooManyRequestsException: 'auth.errors.tooManyAttempts',
  TooManyFailedAttemptsException: 'auth.errors.tooManyAttempts',
}

/**
 * The message to show for a failed Cognito call, in the user's language. Unknown errors get `fallback` instead of
 * Cognito's English text (the original error is still reported to Sentry by the caller).
 */
export function authErrorMessage(error: unknown, t: Translate, fallback: string): string {
  const name = typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : ''
  const key = AUTH_ERROR_KEYS[name]
  return key ? t(key) : fallback
}
