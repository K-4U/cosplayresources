import type {RemoveWithPathInput, UploadDataWithPathInput} from 'aws-amplify/storage'
import {reportDataFailure} from '@/plugins/dataErrors'

/**
 * THE gateway to file storage, the sibling of `useData()`. Importing `aws-amplify/storage` anywhere else is forbidden
 * (a unit test enforces it), so a failed upload or removal always ends up in `reportDataFailure`.
 * Loaded on demand: storage is only needed once somebody actually uploads.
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
        upload(input: UploadDataWithPathInput) {
            return guarded('storage.upload', {path: input.path}, async () => {
                const {uploadData} = await import('aws-amplify/storage')
                return uploadData(input).result
            })
        },
        remove(input: RemoveWithPathInput) {
            return guarded('storage.remove', {path: input.path}, async () => {
                const {remove} = await import('aws-amplify/storage')
                return remove(input)
            })
        },
    }
}
