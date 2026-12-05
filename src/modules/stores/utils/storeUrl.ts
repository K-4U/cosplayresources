/**
 * The rules for a store's website address, shared by the editor, the `store-reports` Lambda (a suggested website goes
 * through the same checks) and the e2e mock. PURE TypeScript: the Lambda imports it by relative path.
 */

/** Prepends `https://` when the user left the protocol out. */
export function normalizeStoreUrl(value: string) {
    const trimmed = value.trim()
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

/** Why an address is not usable, or `null` when it is: a hostname with at least one dot and a top-level domain of 2+ characters. */
export function storeUrlProblem(value: string): 'domain' | 'format' | null {
    try {
        const labels = new URL(normalizeStoreUrl(value)).hostname.split('.')
        const tld = labels[labels.length - 1]
        return labels.length < 2 || tld.length < 2 || labels[0] === '' ? 'domain' : null
    } catch {
        return 'format'
    }
}
