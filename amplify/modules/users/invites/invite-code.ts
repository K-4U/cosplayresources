/** The invite code itself: how it looks and how typed input is read. No imports, so the frontend uses the same rules. */

/** No 0/O, 1/I/L or U: a code must survive being read aloud or copied by hand. */
export const INVITE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const INVITE_CODE_LENGTH = 8;
export const INVITE_NOTE_MAX_LENGTH = 100;

/** Part of the error Cognito passes on when a sign-up is refused for its invite (`PreSignUp failed with error INVITE_INVALID.`). */
export const INVITE_INVALID = 'INVITE_INVALID';

export type InviteStatus = 'open' | 'reserved' | 'used' | 'revoked';
/** What anybody holding a code may learn about it. */
export type InviteCheck = 'valid' | 'unknown' | 'used' | 'revoked';

/** The stored form (`K7MP4XQR`) of a typed or pasted code, or of a whole invite link. Undefined when it cannot be a code. */
export function normalizeInviteCode(input: string | null | undefined): string | undefined {
    if (!input) return undefined;
    const fromLink = /[?&]invite=([^&#\s]+)/i.exec(input)?.[1];
    const code = (fromLink ?? input).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== INVITE_CODE_LENGTH) return undefined;
    return [...code].every(character => INVITE_ALPHABET.includes(character)) ? code : undefined;
}

/** `K7MP-4XQR`: how a code is shown and shared. */
export const formatInviteCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;
