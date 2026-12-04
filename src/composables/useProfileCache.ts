import {type MaybeRefOrGetter, ref, toValue, watchEffect} from 'vue'
import {useData} from './useData'
import type {Schema} from '../../amplify/data/resource'

type Profile = Schema['Profile']['type']

// Module-level cache shared across all component instances. Only answers the backend really gave are cached: `null` means
// "there is no such profile" (for example the account was deleted), never "the lookup failed".
const cache = new Map<string, Profile | null>()
const inflight = new Map<string, Promise<LookupResult>>()
const cacheVersion = ref(0)

/** Starts (or joins) the lookup of one profile. Concurrent requests for the same id share one call. */
function lookup(id: string): Promise<LookupResult> {
    const running = inflight.get(id)
    if (running) return running
    const client = useData()
    const p = client.models.Profile.list({filter: {userId: {eq: id}}}).then(
        ({data, errors}): LookupResult => {
            // A GraphQL failure comes back as `errors`, not as a throw: that is not an answer either.
            if (errors?.length) return {profile: null, answered: false}
            const profileRecord = data[0] ?? null
            cache.set(id, profileRecord)
            return {profile: profileRecord, answered: true}
        },
        (): LookupResult => ({profile: null, answered: false}),
    ).finally(() => inflight.delete(id))
    inflight.set(id, p)
    return p
}

/**
 * One profile, without a component: from the cache, else fetched (and cached). `null` = the backend says there is none
 * (a deleted account); `undefined` = the lookup failed, so nothing is known.
 */
export async function fetchProfile(userId: string): Promise<Profile | null | undefined> {
    if (cache.has(userId)) return cache.get(userId) ?? null
    const result = await lookup(userId)
    return result.answered ? result.profile : undefined
}

interface LookupResult {
    profile: Profile | null
    /** False when the lookup itself failed: the profile may well exist. */
    answered: boolean
}

/**
 * Reactively fetches and caches a Profile by userId (Cognito sub UUID).
 * In Amplify Gen 2, the owner field on any model == Cognito sub == Profile.userId,
 * so callers can pass comment.owner / store.owner / user.userId directly.
 *
 * `missing` is true once the backend has answered that there is no profile for the id (a deleted account). It stays
 * false while the lookup runs and when it failed, so a slow or failed lookup never reads as "deleted".
 */
export function useProfileCache(userId: MaybeRefOrGetter<string | null | undefined>) {
    const profile = ref<Profile | null>(null)
    const missing = ref(false)

    watchEffect(async () => {
        cacheVersion.value
        const id = toValue(userId)
        if (!id) {
            profile.value = null
            missing.value = false
            return
        }
        if (cache.has(id)) {
            profile.value = cache.get(id) ?? null
            missing.value = profile.value === null
            return
        }
        // A different id than the one shown before: do not keep the previous answer on screen.
        profile.value = null
        missing.value = false
        const result = await lookup(id)
        if (toValue(userId) !== id) return
        profile.value = result.profile
        missing.value = result.answered && result.profile === null
    })

    return {profile, missing}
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
