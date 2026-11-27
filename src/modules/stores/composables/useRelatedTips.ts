import {computed, ref, toValue, watch, type ComputedRef, type MaybeRefOrGetter} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'

type Store = Schema['Store']['type']
type Tip = Schema['Tip']['type']

export interface RelatedTip {
    tip: Tip
    /** Material names that link this tip to the store (through the materials mapping). */
    sharedMaterials: string[]
}

/**
 * Published tips that need materials this store sells. The link goes through the materials mapping:
 * a store's tags -> the material names mapped to those tags -> tips whose `requiredMaterials` list them.
 */
export function useRelatedTips(
    store: MaybeRefOrGetter<Store | null>,
    limit = 3,
): { relatedTips: ComputedRef<RelatedTip[]> } {
    const client = useData()
    const tips = ref<Tip[]>([])
    /** Lowercased names of the materials mapped to this store's tags. */
    const mappedMaterials = ref<Set<string>>(new Set())

    watch(() => toValue(store)?.id, async () => {
        const current = toValue(store)
        const storeTagIds = new Set((current?.tagIds ?? []).filter((id): id is string => !!id))

        tips.value = []
        mappedMaterials.value = new Set()
        if (!current || storeTagIds.size === 0) return

        try {
            // Every mapping row (material name -> store tag id); the table is small, so page through it.
            const names: string[] = []
            let token: string | undefined
            do {
                const result: any = await client.models.MaterialMapping.list({limit: 100, nextToken: token} as any)
                for (const mapping of result.data ?? []) {
                    if (mapping.tagId && storeTagIds.has(mapping.tagId)) names.push(mapping.materialName)
                }
                token = result.nextToken ?? undefined
            } while (token)

            const uniqueNames = [...new Set(names)]
            if (uniqueNames.length === 0) return

            const {data} = await client.models.Tip.list({
                limit: 100,
                filter: {
                    and: [
                        {published: {eq: true}},
                        {or: uniqueNames.map(name => ({requiredMaterials: {contains: name}}))},
                    ],
                } as any,
            })

            mappedMaterials.value = new Set(uniqueNames.map(name => name.toLowerCase()))
            tips.value = data ?? []
        } catch (err) {
            captureHandledError(err, {context: 'StoreView.relatedTips'})
        }
    }, {immediate: true})

    const relatedTips = computed<RelatedTip[]>(() => tips.value
        .map(tip => ({
            tip,
            sharedMaterials: (tip.requiredMaterials ?? [])
                .filter((material): material is string => !!material && mappedMaterials.value.has(material.toLowerCase())),
        }))
        .filter(entry => entry.sharedMaterials.length > 0)
        .sort((a, b) => b.sharedMaterials.length - a.sharedMaterials.length || (b.tip.createdAt ?? '').localeCompare(a.tip.createdAt ?? ''))
        .slice(0, limit))

    return {relatedTips}
}
