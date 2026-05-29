import {ref, watch} from 'vue'
import {useData} from './useData'
import {useAuth} from '../modules/auth/composables/useAuth'

// Module-level — one fetch, shared across all UserAvatar instances
const adminIds = ref(new Set<string>())
const moderatorIds = ref(new Set<string>())
let fetchState: 'idle' | 'loading' | 'done' = 'idle'

function load(client: ReturnType<typeof useData>) {
    if (fetchState !== 'idle') return
    fetchState = 'loading'
    Promise.all([
        (client as any).queries.listGroupMembers({groupName: 'Admin'}, {authMode: 'userPool'}),
        (client as any).queries.listGroupMembers({groupName: 'Moderator'}, {authMode: 'userPool'}),
    ]).then(([admins, mods]) => {
        adminIds.value = new Set(admins.data ?? [])
        moderatorIds.value = new Set(mods.data ?? [])
        fetchState = 'done'
    }).catch(() => {
        fetchState = 'idle'
    })
}

export function useGroupCache() {
    const {user} = useAuth()
    const client = useData()

    if (user.value) {
        load(client)
    } else {
        watch(user, u => {
            if (u) load(client)
        }, {once: true})
    }

    function getRole(userId: string | null | undefined): 'admin' | 'moderator' | null {
        if (!userId) return null
        if (adminIds.value.has(userId)) return 'admin'
        if (moderatorIds.value.has(userId)) return 'moderator'
        return null
    }

    return {getRole}
}
