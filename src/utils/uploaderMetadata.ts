import {getCurrentUser} from 'aws-amplify/auth'
import {UPLOADER_METADATA_KEY} from '@amplify/modules/generic/shared/member-keys'

/** The S3 `metadata` option that records who uploads: pass it to every `useStorage().upload`. */
export async function uploaderMetadata(): Promise<Record<string, string>> {
    const {userId} = await getCurrentUser()
    return {[UPLOADER_METADATA_KEY]: userId}
}
