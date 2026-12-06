import {useStorage} from '@/composables/useStorage'
import {uploaderMetadata} from '@/utils/uploaderMetadata'
import {
    FEATURED_ACCEPTED_MIME_TYPES,
    FEATURED_MAX_FILE_BYTES,
    FEATURED_MIN_WIDTH,
} from '@/modules/featured/config'
import {featuredOriginalKey} from '@/utils/featured'
import {captureHandledError} from '@/plugins/sentry'

/** Locale key suffix under `featured.admin.form.photo.errors.*`. */
export type FeaturedFileError = 'type' | 'size' | 'width' | 'unreadable'

const EXTENSION_BY_MIME: Record<(typeof FEATURED_ACCEPTED_MIME_TYPES)[number], string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
}

const isAcceptedMime = (type: string): type is (typeof FEATURED_ACCEPTED_MIME_TYPES)[number] =>
    (FEATURED_ACCEPTED_MIME_TYPES as readonly string[]).includes(type)

/** File extension used in the original's S3 key, derived from the MIME type (never from the file name). */
export function featuredFileExtension(file: Pick<File, 'type'>): string {
    return isAcceptedMime(file.type) ? EXTENSION_BY_MIME[file.type] : 'jpg'
}

/** Natural width of an image file in pixels (EXIF orientation applied where the browser supports it). */
export async function readImageWidth(file: Blob): Promise<number> {
    if (typeof createImageBitmap === 'function') {
        const bitmap = await createImageBitmap(file)
        try {
            return bitmap.width
        } finally {
            bitmap.close()
        }
    }
    const url = URL.createObjectURL(file)
    try {
        return await new Promise<number>((resolve, reject) => {
            const image = new Image()
            image.onload = () => resolve(image.naturalWidth)
            image.onerror = () => reject(new Error('Image could not be decoded'))
            image.src = url
        })
    } finally {
        URL.revokeObjectURL(url)
    }
}

/** Client-side validation (type, size, minimum width). Returns the first problem, or null when the file is fine. */
export async function validateFeaturedFile(file: File): Promise<FeaturedFileError | null> {
    if (!isAcceptedMime(file.type)) return 'type'
    if (file.size > FEATURED_MAX_FILE_BYTES) return 'size'
    try {
        const width = await readImageWidth(file)
        return width >= FEATURED_MIN_WIDTH ? null : 'width'
    } catch (error) {
        captureHandledError(error, {context: 'featuredUpload.readImageWidth'})
        return 'unreadable'
    }
}

export interface FeaturedUploadTarget {
    version: string
    key: string
}

/** Allocates a new upload version (uuid) and the S3 key of its original. */
export function createFeaturedUploadTarget(id: string, file: Pick<File, 'type'>): FeaturedUploadTarget {
    const version = crypto.randomUUID()
    return {version, key: featuredOriginalKey(id, version, featuredFileExtension(file))}
}

/** Uploads the original; the S3 trigger then resizes it and promotes it to the live image. */
export async function uploadFeaturedOriginal(
    target: FeaturedUploadTarget,
    file: File,
    onProgress?: (percent: number) => void,
): Promise<void> {
    await useStorage().upload({
        path: target.key,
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
}
