import {getMockState, nextMockId, recordMockUpload} from './state'

type UploadProgress = {transferredBytes: number; totalBytes?: number}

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
    recordMockUpload({path: input.path, size, contentType})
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
