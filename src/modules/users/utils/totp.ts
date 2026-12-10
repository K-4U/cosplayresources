/** A TOTP secret in blocks of four, easier to read aloud and to type: `ABCD EFGH ...`. */
export function groupSecret(secret: string): string {
  return secret.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim()
}

/** The digits of what the user typed (a pasted code may carry a space in the middle). */
export function totpDigits(input: string): string {
  return input.replace(/\D/g, '').slice(0, 6)
}

export const TOTP_LENGTH = 6
