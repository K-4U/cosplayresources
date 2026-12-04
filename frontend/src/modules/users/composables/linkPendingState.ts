import {captureHandledError, trackEvent} from '@/plugins/sentry'

// sessionStorage-backed markers that survive the full-page OAuth redirects used while linking a
// federated identity to an existing account. sessionStorage is used (not localStorage) because
// Cognito's Hosted UI lands back on the same tab/origin, and a marker must never outlive the tab.

const PENDING_CONNECT_KEY = 'pendingProviderLink'
const PENDING_VERIFY_KEY = 'pendingLinkVerification'

// A verification redirect that never comes back (user closes the provider's page) must not
// silently resume hours later, so the marker expires.
const VERIFY_TTL_MS = 5 * 60 * 1000

export interface PendingProviderLink {
  nativeUsername: string
  token: string
  // Where to send the user once the link completes (defaults to Preferences, where "connect" starts).
  returnTo?: string
}

export interface PendingLinkVerification {
  // Registry key of the provider the user originally signed in with and wants linked (e.g. 'discord').
  targetProvider: string
  startedAt: number
}

function readStorage(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    trackEvent('storage_unavailable', {context: 'linkPendingState.read'})
    return null
  }
}

function writeStorage(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value)
  } catch {
    // Storage blocked: the flow degrades to "no pending marker", never a crash.
    trackEvent('storage_unavailable', {context: 'linkPendingState.write'})
  }
}

function removeStorage(key: string): void {
  try {
    sessionStorage.removeItem(key)
  } catch {
    trackEvent('storage_unavailable', {context: 'linkPendingState.remove'})
  }
}

export function setPendingProviderLink(pending: PendingProviderLink): void {
  writeStorage(PENDING_CONNECT_KEY, JSON.stringify(pending))
}

export function hasPendingProviderLink(): boolean {
  return readStorage(PENDING_CONNECT_KEY) !== null
}

// Always clears the marker so a stale/used token can never be replayed.
export function consumePendingProviderLink(): PendingProviderLink | null {
  const raw = readStorage(PENDING_CONNECT_KEY)
  removeStorage(PENDING_CONNECT_KEY)
  if (!raw) return null

  try {
    const parsed = JSON.parse(raw)
    if (typeof parsed?.nativeUsername === 'string' && typeof parsed?.token === 'string') {
      return parsed as PendingProviderLink
    }
  } catch (error) {
    captureHandledError(error, {context: 'linkPendingState.parseProviderLink'})
  }
  return null
}

export function startLinkVerification(targetProvider: string): void {
  const pending: PendingLinkVerification = {targetProvider, startedAt: Date.now()}
  writeStorage(PENDING_VERIFY_KEY, JSON.stringify(pending))
}

export function clearLinkVerification(): void {
  removeStorage(PENDING_VERIFY_KEY)
}

function readLinkVerification(): PendingLinkVerification | null {
  const raw = readStorage(PENDING_VERIFY_KEY)
  if (!raw) return null

  try {
    const parsed = JSON.parse(raw)
    if (
        typeof parsed?.targetProvider === 'string'
        && typeof parsed?.startedAt === 'number'
        && Date.now() - parsed.startedAt < VERIFY_TTL_MS
    ) {
      return parsed as PendingLinkVerification
    }
  } catch (error) {
    captureHandledError(error, {context: 'linkPendingState.parseVerification'})
  }

  removeStorage(PENDING_VERIFY_KEY)
  return null
}

export function hasPendingLinkVerification(): boolean {
  return readLinkVerification() !== null
}

export function consumeLinkVerification(): PendingLinkVerification | null {
  const pending = readLinkVerification()
  removeStorage(PENDING_VERIFY_KEY)
  return pending
}
