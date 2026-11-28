import {computed, ref, toValue, watch, type ComputedRef, type MaybeRefOrGetter} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'

type Tip = Schema['Tip']['type'] & {
    tagIds?: (string | null)[] | null
    requiredMaterials?: (string | null)[] | null
}

export interface SimilarTip {
    tip: Tip
    /** Names of the tags and required materials this tip shares with the current one. */
    shared: string[]
}

const present = (values: (string | null)[] | null | undefined) => (values ?? []).filter((value): value is string => !!value)

/**
 * Other published tips that share tags or required materials with `tip`, most shared tags first, then most
 * shared materials, then newest.
 */
export function useSimilarTips(
    tip: MaybeRefOrGetter<Tip | null>,
    /** The tags of `tip`, to turn shared tag ids into names. */
    tags: MaybeRefOrGetter<{id: string; name: string}[]>,
    limit = 3,
): { similarTips: ComputedRef<SimilarTip[]> } {
    const client = useData()
    const candidates = ref<Tip[]>([])

    watch(() => toValue(tip)?.id, async () => {
        const current = toValue(tip)
        const tagIds = present(current?.tagIds)
        const materials = present(current?.requiredMaterials)

        candidates.value = []
        if (!current || (tagIds.length === 0 && materials.length === 0)) return

        try {
            const {data} = await client.models.Tip.list({
                limit: 100,
                filter: {
                    and: [
                        {published: {eq: true}},
                        {id: {ne: current.id}},
                        {
                            or: [
                                ...tagIds.map(id => ({tagIds: {contains: id}})),
                                ...materials.map(name => ({requiredMaterials: {contains: name}})),
                            ],
                        },
                    ],
                } as any,
            })
            candidates.value = (data ?? []) as Tip[]
        } catch (err) {
            captureHandledError(err, {context: 'TipView.similarTips'})
        }
    }, {immediate: true})

    const similarTips = computed<SimilarTip[]>(() => {
        const current = toValue(tip)
        if (!current) return []

        const tagNames = new Map(toValue(tags).map(tag => [tag.id, tag.name]))
        const tagIds = new Set(present(current.tagIds))
        const materials = new Set(present(current.requiredMaterials).map(name => name.toLowerCase()))

        return candidates.value
            .map(candidate => ({
                tip: candidate,
                sharedTagIds: present(candidate.tagIds).filter(id => tagIds.has(id)),
                sharedMaterials: present(candidate.requiredMaterials).filter(name => materials.has(name.toLowerCase())),
            }))
            .filter(entry => entry.sharedTagIds.length + entry.sharedMaterials.length > 0)
            .sort((a, b) =>
                b.sharedTagIds.length - a.sharedTagIds.length
                || b.sharedMaterials.length - a.sharedMaterials.length
                || (b.tip.createdAt ?? '').localeCompare(a.tip.createdAt ?? ''))
            .slice(0, limit)
            .map(entry => ({
                tip: entry.tip,
                shared: [...entry.sharedTagIds.map(id => tagNames.get(id) ?? id), ...entry.sharedMaterials],
            }))
    })

    return {similarTips}
}
