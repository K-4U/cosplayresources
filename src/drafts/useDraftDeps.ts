import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import {useStorage} from '@/composables/useStorage'
import {useAuth} from '@/modules/users/composables/useAuth'
import type {DraftDeps} from './types'

/** Wires a DraftEntity to the app: data client, auth, i18n and file storage. Call inside `setup`. */
export function useDraftDeps(): DraftDeps {
    const client = useData()
    const {t} = useI18n()
    const {user} = useAuth()

    return {
        client: client as unknown as DraftDeps['client'],
        t: (key, params) => t(key, params ?? {}),
        currentUserId: () => user.value?.userId ?? null,
        removeFiles: async keys => {
            const storage = useStorage()
            await Promise.all(keys.map(key => storage.remove({path: key})))
        },
    }
}
