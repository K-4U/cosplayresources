import {useStorage} from '@/composables/useStorage'
import {getAssetUrl} from './assetUrl'

export async function uploadTipImage(
    file: File,
    onProgress?: (pct: number) => void,
): Promise<{ key: string; url: string }> {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg'
    const uuid = crypto.randomUUID()
    const key = `public/tips/images/${uuid}.${ext}`

    await useStorage().upload({
        path: key,
        data: file,
        options: {
            contentType: file.type,
            onProgress: ({transferredBytes, totalBytes}) => {
                if (!totalBytes || !onProgress) return
                onProgress(Math.round((transferredBytes / totalBytes) * 100))
            },
        },
    })

    const url = getAssetUrl(key)
    return {key, url}
}

export function extractImageKeysFromContent(content: string, cdnDomain: string): string[] {
    const keys: string[] = []
    const regex = /!\[.*?\]\((https?:\/\/[^)]+)\)/g
    let match: RegExpExecArray | null

    while ((match = regex.exec(content)) !== null) {
        const url = match[1]
        if (url.includes(cdnDomain)) {
            const afterDomain = url.split(`${cdnDomain}/`)[1]
            if (afterDomain) keys.push(afterDomain)
        }
    }

    return keys
}
