import {nextMockId} from './state'

/** Mock stand-in for `@/api/storage` (aliased in vite.config.ts when VITE_E2E_MOCK=true). Nothing is uploaded. */
export async function uploadFile(
  path: string,
  data: Blob | string,
  options: {contentType?: string; onProgress?: (event: {transferredBytes: number; totalBytes?: number}) => void} = {},
): Promise<{path: string; eTag: string}> {
  const size = typeof data === 'string' ? data.length : data.size
  options.onProgress?.({transferredBytes: size, totalBytes: size})
  return {path, eTag: `mock-etag-${nextMockId('upload')}`}
}

export async function removeFile(_path: string): Promise<void> {
  // nothing to remove in mock mode
}
