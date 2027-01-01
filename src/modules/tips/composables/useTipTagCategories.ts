import {computed, ref, type ComputedRef, type Ref} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {createTipTagLookup, sortTipTagCategories, type TipTagLookup} from '@/modules/tips/utils/tipTags'

export type TipTagRecord = Schema['TipTag']['type']
export type TipTagCategoryRecord = Schema['TipTagCategory']['type']

export type TipTagCategoryGroup = {
    id: string | null
    name: string
    color?: string | null
    sortOrder: number
    tags: TipTagRecord[]
}

/**
 * Loads tip tag categories and tags, then exposes grouped tags for filter UIs.
 * Auto-loads once on creation; call `refresh()` to re-fetch after admin changes.
 */
export function useTipTagCategories(): {
    categories: ComputedRef<TipTagCategoryGroup[]>
    /** The same as loaded, without the grouping. `tags` can be written to: a tag somebody just made joins the list. */
    categoryRecords: Ref<TipTagCategoryRecord[]>
    tagRecords: Ref<TipTagRecord[]>
    /** For the words on a tag chip: `tipTagLabels()`. */
    lookup: ComputedRef<TipTagLookup>
    loading: Ref<boolean>
    refresh: () => Promise<void>
} {
    const client = useData()
    const loading = ref(false)
    const categoryRecords = ref<TipTagCategoryRecord[]>([])
    const tagRecords = ref<TipTagRecord[]>([])

    const categories = computed<TipTagCategoryGroup[]>(() => {
        const sortedCategories = sortTipTagCategories(categoryRecords.value)
        const sortedTags = [...tagRecords.value].sort((left, right) => (left.name ?? '').localeCompare(right.name ?? ''))
        const groups: TipTagCategoryGroup[] = sortedCategories.map(category => ({
            id: category.id,
            name: category.name ?? '',
            color: category.color,
            sortOrder: category.sortOrder ?? Number.MAX_SAFE_INTEGER,
            tags: sortedTags.filter(tag => tag.categoryId === category.id),
        }))

        const uncategorizedTags = sortedTags.filter(tag => !sortedCategories.some(category => category.id === tag.categoryId))
        if (uncategorizedTags.length > 0) {
            groups.push({
                id: null,
                name: 'Uncategorized',
                sortOrder: Number.MAX_SAFE_INTEGER,
                tags: uncategorizedTags,
            })
        }

        return groups
    })

    const lookup = computed(() => createTipTagLookup(tagRecords.value, categoryRecords.value))

    async function refresh() {
        loading.value = true

        // Fetch categories and tags independently — a failure in one (e.g. the
        // TipTagCategory table not yet deployed to a given environment) must not
        // wipe out the other, otherwise tags silently disappear from the filter UI.
        const [categoriesResult, tagsResult] = await Promise.allSettled([
            client.models.TipTagCategory.list({filter: {deletedAt: {attributeExists: false}}}),
            client.models.TipTag.list({filter: {deletedAt: {attributeExists: false}}}),
        ])

        if (categoriesResult.status === 'fulfilled') {
            categoryRecords.value = [...(categoriesResult.value.data ?? [])]
        } else {
            console.error('Failed to load tip tag categories:', categoriesResult.reason)
            categoryRecords.value = []
        }

        if (tagsResult.status === 'fulfilled') {
            tagRecords.value = [...(tagsResult.value.data ?? [])]
        } else {
            console.error('Failed to load tip tags:', tagsResult.reason)
            tagRecords.value = []
        }

        loading.value = false
    }

    void refresh()

    return {
        categories,
        categoryRecords,
        tagRecords,
        lookup,
        loading,
        refresh,
    }
}
