import {z} from 'zod'

export const USERNAME_PATTERN = /^[a-z0-9_-]{3,20}$/
export const USERNAME_MAX_LENGTH = 20
const NON_ASCII_MARKS_PATTERN = /[\u0300-\u036f]/g
const INVALID_USERNAME_CHARACTERS_PATTERN = /[^a-z0-9_-]/g
const WHITESPACE_PATTERN = /\s+/g
const FALLBACK_USERNAME = 'cosplayer'

export function createUsernameSchema(message: string) {
  return z.string().trim().regex(USERNAME_PATTERN, message)
}

export function normalizeUsernameInput(value: string) {
  return value.toLowerCase()
}

export function sanitizeUsernameCandidate(value: string) {
  return value
    .normalize('NFKD')
    .replace(NON_ASCII_MARKS_PATTERN, '')
    .toLowerCase()
    .replace(WHITESPACE_PATTERN, '')
    .replace(INVALID_USERNAME_CHARACTERS_PATTERN, '')
    .slice(0, USERNAME_MAX_LENGTH)
}

export function suggestUsernameFromAttributes(...candidates: Array<string | null | undefined>) {
  for (const candidate of candidates) {
    const sanitized = sanitizeUsernameCandidate(candidate ?? '')
    if (sanitized.length >= 3) return sanitized
  }

  return FALLBACK_USERNAME
}

export function getDefaultAvatarUrl(pronouns: string) {
  if (pronouns === 'he/him') return '/avatars/he-him.svg'
  if (pronouns === 'she/her') return '/avatars/she-her.svg'
  if (pronouns === 'they/them') return '/avatars/they-them.svg'
  return '/avatars/other.svg'
}
