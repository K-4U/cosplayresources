import type {Schema} from '@amplify/data/resource'

/** A featured cosplay entry as stored in the FeaturedCosplay model. */
export type FeaturedCosplayRecord = Schema['FeaturedCosplay']['type']
/** Cosplayer / photographer credit (member via `userId`, otherwise free text). */
export type FeaturedCreditRecord = Schema['FeaturedCredit']['type']
/** Upload awaiting (or failing) server-side processing; absent once promoted to `imageVersion`. */
export type FeaturedPendingUploadRecord = Schema['FeaturedPendingUpload']['type']
export type FeaturedPendingState = NonNullable<FeaturedPendingUploadRecord['state']>
export type FeaturedPendingReason = NonNullable<FeaturedPendingUploadRecord['reason']>
