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

export type Schema = {
    Profile: Model<Omit<S['Profile'], 'socialLinks'> & {socialLinks?: any}, Omit<S['ProfileInput'], 'socialLinks'> & {socialLinks?: any}>
    UserSettings: Model<S['UserSettings'], S['UserSettingsInput']>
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
