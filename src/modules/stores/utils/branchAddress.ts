/**
 * The branch address as ONE text, the value of the `locations` suggestion field: `1234AB 12 a` (postcode, house number, the
 * free-text addition, which may be empty). PURE TypeScript: the address input writes it, the `feedback` Lambda reads it
 * (`amplify/modules/stores/address.ts` then validates the parts the same way the direct add does) and the e2e mock reads it.
 */

export interface BranchAddressInput {
    postcode: string
    houseNumber: number
    /** Free text like `a`, `bis`, `a-2`; empty: none. */
    addition: string
}

/** `{1012 js, 12, a}` -> `1012JS 12 a`. The postcode is kept as typed apart from its spacing: the server validates it. */
export function formatBranchAddress(input: BranchAddressInput): string {
    return [input.postcode.replace(/\s/g, '').toUpperCase(), String(input.houseNumber), input.addition.trim()].filter(Boolean).join(' ')
}

/** The parts of a `formatBranchAddress` text; undefined when it is not one. The parts are NOT validated further. */
export function parseBranchAddress(text: unknown): BranchAddressInput | undefined {
    if (typeof text !== 'string') return undefined
    const match = /^\s*(\d{4}\s?[A-Za-z]{2})\s+(\d{1,5})(?:\s+(\S.*))?$/.exec(text)
    if (!match) return undefined
    return {postcode: match[1]!, houseNumber: Number(match[2]), addition: (match[3] ?? '').trim()}
}
