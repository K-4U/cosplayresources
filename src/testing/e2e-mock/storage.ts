import {nextMockId} from './state'

export function uploadData(input: {path: string; data: unknown; options?: {contentType?: string}}) {
  return {
    result: Promise.resolve({
      path: input.path,
      key: input.path,
      eTag: `mock-etag-${nextMockId('upload')}`,
      contentType: input.options?.contentType ?? 'application/octet-stream',
      size:
        typeof input.data === 'string'
          ? input.data.length
          : input.data instanceof Blob
            ? input.data.size
            : 0,
    }),
  }
}
