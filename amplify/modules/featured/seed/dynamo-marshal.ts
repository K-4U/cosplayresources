/**
 * Minimal JSON -> DynamoDB AttributeValue marshaller for the seeder.
 * Kept free of CDK imports so it can be unit-tested with `npm run test:lambda`.
 */

export type DynamoValue =
    | { S: string }
    | { N: string }
    | { BOOL: boolean }
    | { NULL: true }
    | { L: DynamoValue[] }
    | { M: Record<string, DynamoValue> }

export type DynamoItem = Record<string, DynamoValue>

/** Returns undefined for values DynamoDB cannot hold (functions, symbols, bigint, NaN/Infinity). */
function toDynamoValue(value: unknown): DynamoValue | undefined {
    if (value === null || value === undefined) return {NULL: true}
    if (typeof value === 'string') return {S: value}
    if (typeof value === 'number') return Number.isFinite(value) ? {N: String(value)} : undefined
    if (typeof value === 'boolean') return {BOOL: value}
    if (Array.isArray(value)) {
        return {L: value.map(toDynamoValue).filter((v): v is DynamoValue => v !== undefined)}
    }
    if (typeof value === 'object') return {M: toDynamoItem(value as Record<string, unknown>)}
    return undefined
}

/**
 * Converts a JSON object into a DynamoDB AttributeValue map.
 * Supports: string -> S, number -> N, boolean -> BOOL, null/undefined -> NULL,
 * array -> L, nested plain object -> M (recursive). Unsupported values are skipped.
 */
export function toDynamoItem(obj: Record<string, unknown>): DynamoItem {
    const out: DynamoItem = {}
    for (const [key, value] of Object.entries(obj)) {
        const converted = toDynamoValue(value)
        if (converted !== undefined) out[key] = converted
    }
    return out
}
