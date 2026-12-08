import {fetchAuthSession} from 'aws-amplify/auth'
import {useStorage} from '@/composables/useStorage'
import {uploaderMetadata} from './uploaderMetadata'
import {getAssetUrl} from './assetUrl'
import {imageExtension, stripImageMetadata} from './stripImageMetadata'

/** Builds the S3 key for a file in the signed-in member's own folder (see `tipImageKey` / `newsImageKey`). */
export type MemberImageKey = (identityId: string, fileName: string) => string

/**
 * Uploads an image to the member's own folder, `<prefix>/{identityId}/<uuid>.<ext>` (only the signed-in member can write
 * into their own folder, see amplify/modules/generic/storage/). The photo is re-encoded first so EXIF data such as the GPS position
 * never reaches the public bucket (`stripImageMetadata`).
 */
export async function uploadMemberImage(
    original: File,
    keyFor: MemberImageKey,
    onProgress?: (pct: number) => void,
): Promise<{ key: string; url: string }> {
    const file = await stripImageMetadata(original)
    const {identityId} = await fetchAuthSession()
    if (!identityId) throw new Error('Missing identityId for upload path')
    const key = keyFor(identityId, `${crypto.randomUUID()}.${imageExtension(file)}`)

    await useStorage().upload({
        path: key,
        data: file,
        options: {
            contentType: file.type,
            metadata: await uploaderMetadata(),
            onProgress: ({transferredBytes, totalBytes}) => {
                if (!totalBytes || !onProgress) return
                onProgress(Math.round((transferredBytes / totalBytes) * 100))
            },
        },
    })

    const url = getAssetUrl(key)
    return {key, url}
}

/** Identity ids contain a colon, which a markdown serializer may percent-encode: compare keys in their decoded form. */
function safeDecode(value: string): string {
    try {
        return decodeURIComponent(value)
    } catch {
        return value
    }
}

export function extractImageKeysFromContent(content: string, cdnDomain: string): string[] {
    const keys: string[] = []
    const regex = /!\[.*?\]\((https?:\/\/[^)]+)\)/g
    let match: RegExpExecArray | null

    while ((match = regex.exec(content)) !== null) {
        const url = match[1]
        if (url.includes(cdnDomain)) {
            const afterDomain = url.split(`${cdnDomain}/`)[1]
            if (afterDomain) keys.push(safeDecode(afterDomain))
        }
    }

    return keys
}
