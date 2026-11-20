import type {FeaturedCredit, FeaturedPendingUpload, Schema} from '@/api/schema'

/** A featured cosplay entry as stored in the FeaturedCosplay model. */
export type FeaturedCosplayRecord = Schema['FeaturedCosplay']['type']
/** Cosplayer / photographer credit (member via `userId`, otherwise free text). */
export type FeaturedCreditRecord = FeaturedCredit
/** Upload awaiting (or failing) server-side processing; absent once promoted to `imageVersion`. */
export type FeaturedPendingUploadRecord = FeaturedPendingUpload
export type FeaturedPendingState = NonNullable<FeaturedPendingUploadRecord['state']>
export type FeaturedPendingReason = NonNullable<FeaturedPendingUploadRecord['reason']>
