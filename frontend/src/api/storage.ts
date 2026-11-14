/**
 * Asset uploads and deletes. Replaces `uploadData`/`remove` from aws-amplify/storage:
 * the API hands out a short-lived presigned PUT URL and the browser uploads straight to S3.
 * Who may write where is decided by the API (see backend StorageRules).
 */
import {apiRequest} from './http'
import type {UploadUrlResponse} from './schema'

export type UploadOptions = {
    contentType?: string
    onProgress?: (event: {transferredBytes: number; totalBytes?: number}) => void
}

/** Uploads `data` to the object key `path`. Resolves with the key once S3 has accepted the object. */
export async function uploadFile(path: string, data: Blob | string, options: UploadOptions = {}): Promise<{path: string}> {
    const body = typeof data === 'string' ? new Blob([data], {type: options.contentType ?? 'text/plain'}) : data
    const contentType = options.contentType || body.type || 'application/octet-stream'
    const target = await apiRequest<UploadUrlResponse>('POST', '/api/storage/upload-url', {
        body: {path, contentType},
    })

    // XMLHttpRequest instead of fetch: it is the only browser API with upload progress events.
    if (!target.url || !target.method || !target.path) throw new Error('Upload URL response is incomplete')
    const {url, method} = target
    await new Promise<void>((resolve, reject) => {
        const request = new XMLHttpRequest()
        request.open(method, url)
        for (const [header, value] of Object.entries(target.headers ?? {})) request.setRequestHeader(header, value)
        request.upload.onprogress = (event) => {
            options.onProgress?.({transferredBytes: event.loaded, totalBytes: event.lengthComputable ? event.total : undefined})
        }
        request.onload = () => request.status >= 200 && request.status < 300
            ? resolve()
            : reject(new Error(`Upload failed with HTTP ${request.status}`))
        request.onerror = () => reject(new Error('Upload failed: network error'))
        request.send(body)
    })
    return {path: target.path}
}

/** Deletes one object. Only Admins are allowed to; others get an error. */
export async function removeFile(path: string): Promise<void> {
    await apiRequest('DELETE', '/api/storage/object', {query: {path}})
}
