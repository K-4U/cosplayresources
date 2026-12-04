/**
 * Model and operation types, generated from the backend's OpenAPI document (src/api/openapi.d.ts).
 * Shaped like the old Amplify `Schema` so `Schema['Store']['type']` keeps working at every call site.
 * Regenerate with `npm run generate:api` after changing backend models or resources.
 */
import type {components} from './openapi'

type S = components['schemas']

/** JSON fields (Profile.socialLinks) can hold a string or an object; callers already handle both. */
type Model<T, Input> = {
    type: T
    createType: Input
    updateType: Partial<Input>
}

/** Cosplayer / photographer credit of a featured photo: a member (`userId`) or free text. */
export type FeaturedCredit = {userId?: string | null; name?: string | null; instagram?: string | null}

/** Upload awaiting (or failing) processing by the resize Lambda; removed once promoted to `imageVersion`. */
export type FeaturedPendingUpload = {
    version: string
    key: string
    state?: 'processing' | 'failed' | null
    reason?: 'notAnImage' | 'tooSmall' | 'corrupt' | 'error' | null
    startedAt: string
}

/** The nested JSON fields come out of OpenAPI as `unknown`; type them here like the other JSON field (socialLinks). */
type FeaturedNested<T> = Omit<T, 'pendingUpload' | 'cosplayer' | 'photographer'>
    & {pendingUpload?: FeaturedPendingUpload | null; cosplayer: FeaturedCredit; photographer?: FeaturedCredit | null}

export type Schema = {
    Profile: Model<Omit<S['Profile'], 'socialLinks'> & {socialLinks?: any}, Omit<S['ProfileInput'], 'socialLinks'> & {socialLinks?: any}>
    ModuleSettings: Model<S['ModuleSettings'], S['ModuleSettingsInput']>
    Draft: Model<S['Draft'], S['DraftInput']>
    StoreTag: Model<S['StoreTag'], S['StoreTagInput']>
    StoreTagCategory: Model<S['StoreTagCategory'], S['StoreTagCategoryInput']>
    TipTagCategory: Model<S['TipTagCategory'], S['TipTagCategoryInput']>
    TipTag: Model<S['TipTag'], S['TipTagInput']>
    Store: Model<S['Store'], S['StoreInput']>
    Tip: Model<S['Tip'], S['TipInput']>
    NewsItem: Model<S['NewsItem'], S['NewsItemInput']>
    Comment: Model<S['Comment'], S['CommentInput']>
    Vote: Model<S['Vote'], S['VoteInput']>
    TipFavourite: Model<S['TipFavourite'], S['TipFavouriteInput']>
    StoreFavourite: Model<S['StoreFavourite'], S['StoreFavouriteInput']>
    MaterialMapping: Model<S['MaterialMapping'], S['MaterialMappingInput']>
    AuditLog: Model<S['AuditLog'], S['AuditLogInput']>
    FeaturedCosplay: Model<FeaturedNested<S['FeaturedCosplay']>, FeaturedNested<S['FeaturedCosplayInput']>>
    /** Historic alias kept from the Amplify schema. */
    Tag: Model<S['StoreTag'], S['StoreTagInput']>
}

export type ModelName = Exclude<keyof Schema, 'Tag'>

export type FindLinkCandidateResult = S['FindLinkCandidateResult']
export type LinkResult = S['LinkResult']
export type Availability = S['Availability']
export type UrlMetadata = S['UrlMetadata']
export type UploadUrlResponse = S['UploadUrlResponse']
export type AvatarImport = S['AvatarImport']

/**
 * Result of the site search (`GET /api/search`, `GET /api/search/member`). Served by the Python Lambda, not by Quarkus, so it
 * is not in the OpenAPI document: keep it in step with `backend/search/search_core/` (`documents.py` lists the hit facts).
 * Expected refusals (too short / too long / rate limited) come back in `error` (+ `retryAfter`), not as an HTTP error.
 */
export type SearchHit = {
    type: string
    id: string
    title: string
    status: string
    score: number
    subtitle: string | null
    excerpt: string | null
    imageKey: string | null
    /** A tip's author (nickname, else username), for the "By ..." line. */
    author: string | null
    /** Raw facts of the row, labelled by the frontend like the list cards. Store: priceRange, shippingTime, shipFrom. */
    priceRange: string | null
    shippingTime: string | null
    shipFrom: string[] | null
    /** Tip: skillLevel, timeRequired, budgetImpact, readingMinutes. */
    skillLevel: number | null
    timeRequired: string | null
    budgetImpact: string | null
    readingMinutes: number | null
}
/** The Lambda leaves out what a row has no value for; `searchResult()` in the client fills those with null. */
export type RawSearchHit = Pick<SearchHit, 'type' | 'id' | 'title' | 'status' | 'score'> & Partial<SearchHit>
export type SearchGroup = {type: string; total: number; capped: boolean; hits: SearchHit[]}
export type SearchResult = {query: string; groups: SearchGroup[]; error?: string | null; retryAfter?: number | null}
export type RawSearchResult = Omit<SearchResult, 'groups'> & {groups: (Omit<SearchGroup, 'hits'> & {hits: RawSearchHit[]})[]}
