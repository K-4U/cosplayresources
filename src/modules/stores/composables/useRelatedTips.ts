import {computed, ref, toValue, watch, type ComputedRef, type MaybeRefOrGetter} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {listAll} from '@/utils/listAll'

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
            // The mapping rows (material name -> store tag id) of this store's tags, one tag-index query per tag.
            const perTag = await Promise.all([...storeTagIds].map(async tagId => {
                const {items, errors} = await listAll<{materialName: string}>(nextToken =>
                    client.models.MaterialMapping.listMaterialMappingByTagId({tagId}, {nextToken: nextToken ?? undefined}) as any)
                if (errors.length) throw new Error(errors[0]?.message ?? 'Failed to load material mappings')
                return items.map(mapping => mapping.materialName)
            }))
            const names = perTag.flat()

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
