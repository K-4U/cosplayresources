import {useI18n} from 'vue-i18n'
import {useAuditLog} from '@/composables/useAuditLog'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import type {DraftDeps} from './types'

/** Wires a DraftEntity to the app: data client, auth, i18n, audit log and file storage. Call inside `setup`. */
export function useDraftDeps(): DraftDeps {
    const client = useData()
    const audit = useAuditLog()
    const {t} = useI18n()
    const {user} = useAuth()

    return {
        client: client as unknown as DraftDeps['client'],
        t: (key, params) => t(key, params ?? {}),
        currentUserId: () => user.value?.userId ?? null,
        removeFiles: async keys => {
            const {remove} = await import('aws-amplify/storage')
            await Promise.all(keys.map(key => remove({path: key})))
        },
        audit: entry => audit.log(entry),
    }
}
