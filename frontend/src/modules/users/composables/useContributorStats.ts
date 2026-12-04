import {ref, toValue, watch, type MaybeRefOrGetter, type Ref} from 'vue'
import {useData} from '@/composables/useData'
import {PUBLISHED_FILTER} from '@/drafts/published'
import {captureHandledError} from '@/plugins/sentry'

const MAX_PAGES = 10

/** How many stores and published tips a user has shared. `null` until known (or if it can't be loaded). */
export function useContributorStats(userId: MaybeRefOrGetter<string | null | undefined>): { sharedCount: Ref<number | null> } {
    const client = useData()
    const sharedCount = ref<number | null>(null)

    async function countAll(fetchPage: (token: string | undefined) => Promise<{data: any[]; nextToken?: string | null}>) {
        let total = 0
        let token: string | undefined

        for (let page = 0; page < MAX_PAGES; page++) {
            const result = await fetchPage(token)
            total += (result.data ?? []).filter(item => !item.deletedAt).length
            token = result.nextToken ?? undefined
            if (!token) break
        }

        return total
    }

    watch(() => toValue(userId), async id => {
        sharedCount.value = null
        if (!id) return

        try {
            const [stores, tips] = await Promise.all([
                countAll(nextToken => client.models.Store.list({limit: 100, nextToken, filter: {and: [{owner: {eq: id}}, PUBLISHED_FILTER]}} as any) as any),
                countAll(nextToken => client.models.Tip.list({
                    limit: 100,
                    nextToken,
                    filter: {and: [{owner: {eq: id}}, {published: {eq: true}}]},
                } as any) as any),
            ])
            sharedCount.value = stores + tips
        } catch (err) {
            captureHandledError(err, {context: 'ContributorCard.stats'})
        }
    }, {immediate: true})

    return {sharedCount}
}
