    /**
 * Fields NO client may read (`lastModifiedBy` of every audited model: after an Admin edit it holds the Admin's sub;
 * a branch's `suggestedBy` / `approvedBy`). Only Lambdas use them, straight from the table. The Amplify client selects
 * EVERY field when a call has no `selectionSet`, and AppSync fails the whole request when one selected field is not
 * allowed for the caller, so a call that names none leaves them out. A new field with no read grant needs an entry here.
 */
export const HIDDEN_FIELDS: Record<string, readonly string[]> = {
    Comment: ['lastModifiedBy'],
    FeaturedCosplay: ['lastModifiedBy'],
    NewsItem: ['lastModifiedBy'],
    Profile: ['lastModifiedBy'],
    Store: ['lastModifiedBy'],
    StoreTag: ['lastModifiedBy'],
    StoreTagCategory: ['lastModifiedBy'],
    Tip: ['lastModifiedBy'],
    TipTag: ['lastModifiedBy'],
    TipTagCategory: ['lastModifiedBy'],
    Location: ['suggestedBy', 'approvedBy'],
}

type IntrospectedField = {type: unknown}
type Introspection = {models?: Record<string, {fields?: Record<string, IntrospectedField>} | undefined>}

/**
 * The client's own default selection (every scalar, enum and custom-type field, no relations) minus the hidden fields,
 * as a `selectionSet`. `undefined` when the model hides nothing or is unknown: the client then builds its default itself.
 */
export function defaultSelectionSet(introspection: Introspection | undefined, model: string): string[] | undefined {
    const hidden = HIDDEN_FIELDS[model]
    const fields = introspection?.models?.[model]?.fields
    if (!hidden || !fields) return undefined

    const selection: string[] = []
    for (const [name, {type}] of Object.entries(fields)) {
        if (hidden.includes(name)) continue
        const kind = typeof type === 'object' && type !== null ? type as {model?: string; nonModel?: string} : undefined
        if (kind?.model) continue
        // A custom type has to say which of its fields: all of them.
        selection.push(kind?.nonModel ? `${name}.*` : name)
    }
    return selection
}
