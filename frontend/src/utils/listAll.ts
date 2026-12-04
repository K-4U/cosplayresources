/** One page of an Amplify `list()` response. */
interface ListPage<T> {
    data: T[] | null
    nextToken?: string | null
    errors?: ReadonlyArray<{message?: string}>
}

/**
 * Reads every page of an Amplify `list()`: one call returns at most `limit` rows plus a `nextToken` for the rest.
 * Stops at the first page that reports errors and hands those back with the rows read so far, so the caller can say
 * "this is incomplete" instead of presenting a partial list as the whole.
 */
export async function listAll<T>(
    fetchPage: (nextToken: string | null) => Promise<ListPage<T>>,
): Promise<{items: T[]; errors: ReadonlyArray<{message?: string}>}> {
    const items: T[] = []
    let nextToken: string | null = null
    do {
        const page: ListPage<T> = await fetchPage(nextToken)
        items.push(...(page.data ?? []))
        if (page.errors?.length) return {items, errors: page.errors}
        nextToken = page.nextToken ?? null
    } while (nextToken)
    return {items, errors: []}
}
