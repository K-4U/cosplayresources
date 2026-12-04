/**
 * Removes EXIF/XMP/IPTC (GPS position, camera serial, owner name, ...) from a photo BEFORE it is uploaded to a public
 * key, by decoding it and re-encoding the pixels through a canvas: a canvas never carries the source metadata.
 *
 * - The browser applies the EXIF orientation when it decodes an `<img>`, so the re-encoded pixels are already upright
 *   and the (now absent) orientation tag cannot rotate the picture a second time.
 * - JPEG stays JPEG, PNG stays PNG, WebP stays WebP, quality 0.92. Other raster formats the browser can decode (AVIF,
 *   BMP, ...) become WebP (the browser falls back to PNG where it cannot encode WebP).
 * - The long edge is capped at 4096 px (never upscaled): iOS Safari cannot draw a canvas larger than 4096 x 4096.
 * - GIF and SVG are passed through untouched. Re-encoding a GIF would flatten an animation into one still frame, and
 *   neither format carries a camera EXIF/GPS block in practice (SVG is XML, GIF has no EXIF segment).
 * - A file the browser cannot decode (for example HEIC outside Safari) is REJECTED instead of uploaded as is: raw bytes
 *   are exactly what we must not publish.
 */

export const IMAGE_REENCODE_QUALITY = 0.92
export const MAX_IMAGE_EDGE = 4096

const KEEP_FORMAT = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'} as const
const EXTENSION_BY_TYPE: Record<string, string> = {...KEEP_FORMAT, 'image/gif': 'gif', 'image/svg+xml': 'svg'}
/** Formats that are never re-encoded (see the header comment). */
const PASS_THROUGH = new Set(['image/gif', 'image/svg+xml'])

export interface ReencodePlan {
    /** MIME type to ask the canvas for. */
    type: string
    width: number
    height: number
    quality: number
}

/** What to do with an image of `type` that decodes to `width` x `height`. `null` = upload it unchanged. */
export function planImageReencode(type: string, width: number, height: number): ReencodePlan | null {
    if (PASS_THROUGH.has(type)) return null
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(width, height))
    return {
        type: type in KEEP_FORMAT ? type : 'image/webp',
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
        quality: IMAGE_REENCODE_QUALITY,
    }
}

/** Lower-case file extension for a stored image: from its MIME type, else from its name, else `jpg`. Safe for an S3 key. */
export function imageExtension(file: Pick<File, 'type' | 'name'>): string {
    const known = EXTENSION_BY_TYPE[file.type]
    if (known) return known
    const fromName = file.name.split('.').pop()?.toLowerCase() ?? ''
    return /^[a-z0-9]{1,5}$/.test(fromName) ? fromName : 'jpg'
}

function decode(file: Blob): Promise<{image: HTMLImageElement; release: () => void}> {
    const url = URL.createObjectURL(file)
    const release = () => URL.revokeObjectURL(url)
    return new Promise((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve({image, release})
        image.onerror = () => {
            release()
            reject(new Error('The image could not be decoded'))
        }
        image.src = url
    })
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The image could not be encoded')), type, quality)
    })
}

/** Returns a metadata-free copy of the photo (or the file itself for GIF/SVG). Rejects when it cannot be decoded. */
export async function stripImageMetadata(file: File): Promise<File> {
    if (PASS_THROUGH.has(file.type)) return file

    const {image, release} = await decode(file)
    try {
        // naturalWidth/Height are the displayed (orientation applied) size; drawImage applies the orientation too.
        const plan = planImageReencode(file.type, image.naturalWidth, image.naturalHeight)
        if (!plan) return file

        const canvas = document.createElement('canvas')
        canvas.width = plan.width
        canvas.height = plan.height
        const context = canvas.getContext('2d')
        if (!context) throw new Error('The image could not be re-encoded')
        context.imageSmoothingQuality = 'high'
        context.drawImage(image, 0, 0, plan.width, plan.height)

        const blob = await toBlob(canvas, plan.type, plan.quality)
        const name = file.name.replace(/\.[^.]*$/, '') || 'image'
        return new File([blob], `${name}.${imageExtension({type: blob.type, name: ''})}`, {type: blob.type})
    } finally {
        release()
    }
}
