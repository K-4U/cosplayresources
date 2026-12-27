import {INVITE_ALPHABET, INVITE_CODE_LENGTH, type InviteCheck, type InviteStatus, normalizeInviteCode} from '@amplify/modules/users/invites/invite-code'

/** The invite table of the closed beta, with the rules of `amplify/modules/users/invites/invite-store.ts` (reservations do not lapse here). */
export interface MockInvite {
  code: string
  status: InviteStatus
  note?: string | null
  createdAt: string
  username?: string | null
  email?: string | null
  usedAt?: string | null
}

/** Two open codes, one used by the seeded member, one revoked. */
export const seedInvites = (now: string): MockInvite[] => [
  {code: 'K7MP4XQR', status: 'open', note: 'Noor, from the Discord', createdAt: now},
  {code: 'R4T8W2YN', status: 'open', createdAt: '2026-12-20T10:00:00.000Z'},
  {code: 'B5CD6EFG', status: 'used', note: 'First tester', createdAt: '2026-12-10T10:00:00.000Z', username: 'cosplayer', usedAt: '2026-12-11T10:00:00.000Z'},
  {code: 'H7JK8MNP', status: 'revoked', createdAt: '2026-12-09T10:00:00.000Z'},
]

export function mockInvites(rows: () => MockInvite[]) {
  const find = (input: string | null | undefined) => {
    const code = normalizeInviteCode(input)
    return code ? rows().find((row) => row.code === code) : undefined
  }
  return {
    check(input: string): InviteCheck {
      const row = find(input)
      if (!row) return 'unknown'
      return row.status === 'used' || row.status === 'revoked' ? row.status : 'valid'
    },
    reserve(input: string | null | undefined, holder: {username: string; email: string}): boolean {
      const row = find(input)
      const mine = row?.status === 'reserved' && (row.username === holder.username || row.email === holder.email)
      if (!row || (row.status !== 'open' && !mine)) return false
      Object.assign(row, {status: 'reserved', ...holder})
      return true
    },
    redeem(username: string): boolean {
      const row = rows().find((candidate) => candidate.status === 'reserved' && candidate.username === username)
      if (!row) return false
      Object.assign(row, {status: 'used', email: null, usedAt: new Date().toISOString()})
      return true
    },
    create(note?: string | null): MockInvite {
      const code = Array.from({length: INVITE_CODE_LENGTH}, () => INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)]).join('')
      const row: MockInvite = {code, status: 'open', note: note?.trim() || null, createdAt: new Date().toISOString()}
      rows().unshift(row)
      return row
    },
    revoke(input: string): boolean {
      const row = find(input)
      if (row?.status !== 'open' && row?.status !== 'reserved') return false
      Object.assign(row, {status: 'revoked', username: null, email: null})
      return true
    },
  }
}
