import {ref} from 'vue'
import {useData} from './useData'
import {captureHandledError} from '@/plugins/sentry'

// Module-level — one fetch, shared across all UserAvatar instances
const adminIds = ref(new Set<string>())
const moderatorIds = ref(new Set<string>())
let fetchState: 'idle' | 'loading' | 'done' = 'idle'

function load(client: ReturnType<typeof useData>) {
    if (fetchState !== 'idle') return
    fetchState = 'loading'
    Promise.all([
        (client as any).queries.listGroupMembers({groupName: 'Admin'}),
        (client as any).queries.listGroupMembers({groupName: 'Moderator'}),
    ]).then(([admins, mods]) => {
        adminIds.value = new Set(admins.data ?? [])
        moderatorIds.value = new Set(mods.data ?? [])
        fetchState = 'done'
    }).catch((err) => {
        captureHandledError(err, {context: 'useGroupCache.fetch'})
        fetchState = 'idle'
    })
}

export function useGroupCache() {
    const client = useData()

    // Load immediately — uses public apiKey, no auth required
    load(client)

    function getRole(userId: string | null | undefined): 'admin' | 'moderator' | null {
        if (!userId) return null
        if (adminIds.value.has(userId)) return 'admin'
        if (moderatorIds.value.has(userId)) return 'moderator'
        return null
    }

    return {getRole}
}

