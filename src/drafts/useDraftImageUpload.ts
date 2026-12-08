import {uploadMemberImage, type MemberImageKey} from '@/utils/memberImageUpload'
import type {DraftEntity} from './DraftEntity'

/** The markdown editor's image upload for a draftable editor: uploads the file and registers it with the draft. */
export function useDraftImageUpload(entity: Pick<DraftEntity<any, any>, 'registerAsset'>, keyFor: MemberImageKey) {
    return async function handleImageUpload(file: File): Promise<string> {
        const {key, url} = await uploadMemberImage(file, keyFor)
        entity.registerAsset(key)
        return url
    }
}
