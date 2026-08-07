import {type MaybeRefOrGetter, ref, toValue, watchEffect} from 'vue'
import {useData} from './useData'
import type {Schema} from '../../amplify/data/resource'

type Profile = Schema['Profile']['type']

// Module-level cache shared across all component instances
const cache = new Map<string, Profile | null>()
const inflight = new Map<string, Promise<Profile | null>>()
const cacheVersion = ref(0)

/**
 * Reactively fetches and caches a Profile by userId (Cognito sub UUID).
 * In Amplify Gen 2, the owner field on any model == Cognito sub == Profile.userId,
 * so callers can pass comment.owner / store.owner / user.userId directly.
 */
export function useProfileCache(userId: MaybeRefOrGetter<string | null | undefined>) {
    const client = useData()
    const profile = ref<Profile | null>(null)

    watchEffect(async () => {
        cacheVersion.value
        const id = toValue(userId)
        if (!id) {
            profile.value = null
            return
        }
        if (cache.has(id)) {
            profile.value = cache.get(id) ?? null
            return
        }
        // Deduplicate concurrent requests for the same id
        if (!inflight.has(id)) {
            const p = client.models.Profile.list({filter: {userId: {eq: id}}}).then(
                ({data}) => {
                    const profileRecord = data[0] ?? null
                    cache.set(id, profileRecord)
                    return profileRecord
                },
                () => {
                    cache.set(id, null)
                    return null
                }
            ).finally(() => inflight.delete(id))
            inflight.set(id, p)
        }
        profile.value = await inflight.get(id)!
    })

    return {profile}
}

export function invalidateProfileCache(userId?: string) {
  if (userId) {
    cache.delete(userId)
    inflight.delete(userId)
    cacheVersion.value += 1
    return
  }

  cache.clear()
  inflight.clear()
  cacheVersion.value += 1
}
