import type {RawSearchResult, SearchHit, SearchResult} from './schema'

const NO_FACTS: Omit<SearchHit, 'type' | 'id' | 'title' | 'status' | 'score'> = {
    subtitle: null, excerpt: null, imageKey: null, author: null, priceRange: null, shippingTime: null, shipFrom: null,
    skillLevel: null, timeRequired: null, budgetImpact: null, readingMinutes: null,
}

/** The search Lambda only sends the facts a row has; everything else becomes null, as the components expect. */
export function completeSearchResult(raw: RawSearchResult): SearchResult {
    return {...raw, groups: raw.groups.map(group => ({...group, hits: group.hits.map(hit => ({...NO_FACTS, ...hit}))}))}
}
