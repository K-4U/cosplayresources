function sortKeys(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(sortKeys)
    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value as Record<string, unknown>)
                .filter(([, v]) => v !== undefined)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([k, v]) => [k, sortKeys(v)]),
        )
    }
    return value
}

/** JSON with sorted object keys and no `undefined`s, so two equal payloads always give the same string. */
export function stableStringify(value: unknown): string {
    return JSON.stringify(sortKeys(value))
}

/** The shared "trim, empty becomes null" rule, so `''` and `null` never count as a change. */
export function trimOrNull(value: string | null | undefined): string | null {
    return value?.trim() || null
}

/** Trims every entry and drops the empty ones. */
export function cleanList(values: ReadonlyArray<string | null | undefined> | null | undefined): string[] {
    return (values ?? []).map(v => v?.trim() ?? '').filter(Boolean)
}
