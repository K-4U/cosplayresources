import {ref} from 'vue'
import {useData} from './useData'
import {captureHandledError} from '@/plugins/sentry'
import {allGroups, groupDefinitions, type CognitoGroup} from '@amplify/modules/users/auth/groups'

const markedGroups = allGroups.filter((name) => groupDefinitions[name].pill || groupDefinitions[name].badge)

// Module-level — one fetch, shared across all UserAvatar instances
const members = ref<Partial<Record<CognitoGroup, Set<string>>>>({})
let fetchState: 'idle' | 'loading' | 'done' = 'idle'

async function fetchMembers(client: ReturnType<typeof useData>) {
    try {
        const lists = await Promise.all(
            markedGroups.map((groupName) => (client as any).queries.listGroupMembers({groupName})),
        )
        members.value = Object.fromEntries(
            markedGroups.map((groupName, i) => [groupName, new Set<string>(lists[i].data ?? [])]),
        )
        fetchState = 'done'
    } catch (err) {
        captureHandledError(err, {context: 'useGroupCache.fetch'})
        fetchState = 'idle'
    }
}

function load(client: ReturnType<typeof useData>) {
    if (fetchState !== 'idle') return
    fetchState = 'loading'
    void fetchMembers(client)
}

export function useGroupCache() {
    const client = useData()

    // Load immediately — uses public apiKey, no auth required
    load(client)

    function getRole(userId: string | null | undefined): 'admin' | 'moderator' | null {
        if (!userId) return null
        if (members.value.Admin?.has(userId)) return 'admin'
        if (members.value.Moderator?.has(userId)) return 'moderator'
        return null
    }

    /** The groups with a pill that the user is in, in the order of the group file. Groups with an avatar badge (admin, moderator) are left out: the badge already says it. */
    function getPillGroups(userId: string | null | undefined): CognitoGroup[] {
        if (!userId) return []
        return markedGroups.filter((name) => groupDefinitions[name].pill && !groupDefinitions[name].badge && members.value[name]?.has(userId))
    }

    /** The badge pinned onto the avatar: first group (file order) with a badge the user is in. */
    function getAvatarBadge(userId: string | null | undefined) {
        if (!userId) return null
        const group = markedGroups.find((name) => groupDefinitions[name].badge && members.value[name]?.has(userId))
        return group ? {...groupDefinitions[group].badge!, group} : null
    }

    /** Fetch again, e.g. after the user joined or left a group. */
    function refresh() {
        fetchState = 'loading'
        return fetchMembers(client)
    }

    return {getRole, getPillGroups, getAvatarBadge, refresh}
}
