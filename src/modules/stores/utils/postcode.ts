/** `1234 ab` -> `1234AB`; null when it is not a complete Dutch postcode. */
export function normalisePostcode(raw: string): string | null {
    const match = /^([1-9][0-9]{3})\s?([A-Za-z]{2})$/.exec(raw.trim())
    return match ? `${match[1]}${match[2]!.toUpperCase()}` : null
}

/** The four digits of what a visitor typed (`1234`, `1234 AB`, `1234ab`); null when there are fewer than four. */
export function pc4Of(raw: string): string | null {
    const match = /^\s*([1-9][0-9]{3})(?:\s?[A-Za-z]{0,2})?\s*$/.exec(raw)
    return match ? match[1]! : null
}

/** `3511AB` -> `3511 AB`. */
export function formatPostcode(postcode: string): string {
    return /^[0-9]{4}[A-Z]{2}$/.test(postcode) ? `${postcode.slice(0, 4)} ${postcode.slice(4)}` : postcode
}
