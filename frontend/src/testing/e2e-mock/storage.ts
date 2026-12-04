import {getMockState, nextMockId, recordMockUpload} from './state'

type UploadProgress = {transferredBytes: number; totalBytes?: number}

/** Mock stand-in for `@/api/storage` (aliased in vite.config.ts when VITE_E2E_MOCK=true). Nothing is uploaded. */
export async function uploadFile(
  path: string,
  data: Blob | string,
  options: {contentType?: string; onProgress?: (event: UploadProgress) => void} = {},
): Promise<{path: string; eTag: string}> {
  const size = typeof data === 'string' ? data.length : data.size
  const contentType = options.contentType || (typeof data === 'string' ? 'text/plain' : data.type) || 'application/octet-stream'
  // Report progress like the real client, then settle on the next tick so the UI can show the upload stage.
  options.onProgress?.({transferredBytes: Math.floor(size / 2), totalBytes: size})
  await new Promise((resolve) => setTimeout(resolve, 0))
  if (getMockState().flags.forceUploadFailure) {
    throw new Error('Mock upload failed')
  }
  options.onProgress?.({transferredBytes: size, totalBytes: size})
  recordMockUpload({path, size, contentType})
  return {path, eTag: `mock-etag-${nextMockId('upload')}`}
}

export async function removeFile(_path: string): Promise<void> {
  // nothing to remove in mock mode
}
