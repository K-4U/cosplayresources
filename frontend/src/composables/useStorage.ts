import {removeFile, uploadFile, type UploadOptions} from '@/api/storage'
import {reportDataFailure} from '@/plugins/dataErrors'

/**
 * THE gateway to file storage, the sibling of `useData()`. Importing `@/api/storage` anywhere else is forbidden
 * (a unit test enforces it), so a failed upload or removal always ends up in `reportDataFailure`.
 * Who may write where is decided by the API (presigned PUT, see the backend `StorageRules`).
 */
export function useStorage() {
    async function guarded<T>(operation: string, extra: Record<string, unknown>, run: () => Promise<T>): Promise<T> {
        try {
            return await run()
        } catch (err) {
            reportDataFailure(operation, err, extra)
            throw err
        }
    }

    return {
        /** Uploads a file and resolves when it is stored. Progress comes through `options.onProgress`. */
        upload(input: {path: string; data: Blob | string; options?: UploadOptions}) {
            return guarded('storage.upload', {path: input.path}, () => uploadFile(input.path, input.data, input.options))
        },
        remove(input: {path: string}) {
            return guarded('storage.remove', {path: input.path}, () => removeFile(input.path))
        },
    }
}
