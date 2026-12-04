/** Whether a live row (tip, store, news) is visible to visitors. One rule for every kind: only an explicit `true`. */
export const isPublished = (row: { published?: boolean | null }) => row.published === true

/** Filter for lists and lookups of live rows that visitors may see. */
export const PUBLISHED_FILTER = {published: {eq: true}} as const
