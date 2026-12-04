import {getMockState, nextMockId, recordMockUpload} from './state'

type UploadProgress = {transferredBytes: number; totalBytes?: number}

/** True when a Blob still holds EXIF metadata (JPEG `Exif`, PNG `eXIf`, WebP `EXIF` markers), like a real S3 object would. */
async function containsExif(data: unknown): Promise<boolean | undefined> {
  if (!(data instanceof Blob)) return undefined
  const bytes = new Uint8Array(await data.slice(0, 2 * 1024 * 1024).arrayBuffer())
  const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('').toLowerCase()
  return text.includes('exif')
}

const sizeOf = (data: unknown): number =>
  typeof data === 'string' ? data.length : data instanceof Blob ? data.size : 0

export function uploadData(input: {
  path: string
  data: unknown
  options?: {contentType?: string; onProgress?: (progress: UploadProgress) => void}
}) {
  const size = sizeOf(input.data)
  const contentType = input.options?.contentType ?? 'application/octet-stream'

  const result = (async () => {
    // Report progress like the real client, then settle on the next tick so the UI can show the upload stage.
    input.options?.onProgress?.({transferredBytes: Math.floor(size / 2), totalBytes: size})
    await new Promise((resolve) => setTimeout(resolve, 0))
    if (getMockState().flags.forceUploadFailure) {
      throw new Error('Mock upload failed')
    }
    input.options?.onProgress?.({transferredBytes: size, totalBytes: size})
    recordMockUpload({path: input.path, size, contentType, hasExif: await containsExif(input.data)})
    return {
      path: input.path,
      key: input.path,
      eTag: `mock-etag-${nextMockId('upload')}`,
      contentType,
      size,
    }
  })()
  // The caller awaits `result`; avoid an unhandled rejection when it is never awaited.
  result.catch(() => undefined)

  return {result}
}

export async function remove(input: {path: string}) {
  return {path: input.path}
}

export async function getUrl(input: {path: string}) {
  return {url: new URL(`https://mock-storage.invalid/${input.path.replace(/^\//, '')}`), expiresAt: new Date(Date.now() + 3600_000)}
}
