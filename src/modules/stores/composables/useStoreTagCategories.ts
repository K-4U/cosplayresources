import {computed, ref, type ComputedRef, type Ref} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'

export type StoreTagRecord = Schema['StoreTag']['type']
export type StoreTagCategoryRecord = Schema['StoreTagCategory']['type']

export type StoreTagCategoryGroup = {
    id: string | null
    name: string
    color?: string | null
    sortOrder: number
    tags: StoreTagRecord[]
}

/**
 * Loads store tag categories and tags, then exposes grouped tags for filter UIs.
 * Auto-loads once on creation; call `refresh()` to re-fetch after admin changes.
 */
export function useStoreTagCategories(): {
    categories: ComputedRef<StoreTagCategoryGroup[]>
    loading: Ref<boolean>
    refresh: () => Promise<void>
} {
    const client = useData()
    const loading = ref(false)
    const categoryRecords = ref<StoreTagCategoryRecord[]>([])
    const tagRecords = ref<StoreTagRecord[]>([])

    const categories = computed<StoreTagCategoryGroup[]>(() => {
        const sortedCategories = [...categoryRecords.value].sort((left, right) => {
            const leftOrder = left.sortOrder ?? Number.MAX_SAFE_INTEGER
            const rightOrder = right.sortOrder ?? Number.MAX_SAFE_INTEGER

            if (leftOrder !== rightOrder) return leftOrder - rightOrder
            return (left.name ?? '').localeCompare(right.name ?? '')
        })

        const sortedTags = [...tagRecords.value].sort((left, right) => (left.name ?? '').localeCompare(right.name ?? ''))
        const groups: StoreTagCategoryGroup[] = sortedCategories.map(category => ({
            id: category.id,
            name: category.name ?? '',
            color: category.color,
            sortOrder: category.sortOrder ?? Number.MAX_SAFE_INTEGER,
            tags: sortedTags.filter(tag => tag.categoryId === category.id),
        }))

        const uncategorizedTags = sortedTags.filter(tag => !tag.categoryId)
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

    async function refresh() {
        loading.value = true

        // Fetch categories and tags independently — a failure in one (e.g. the
        // StoreTagCategory table not yet deployed to a given environment) must not
        // wipe out the other, otherwise tags silently disappear from the filter UI.
        const [categoriesResult, tagsResult] = await Promise.allSettled([
            client.models.StoreTagCategory.list({filter: {deletedAt: {attributeExists: false}}}),
            client.models.StoreTag.list({filter: {deletedAt: {attributeExists: false}}}),
        ])

        if (categoriesResult.status === 'fulfilled') {
            categoryRecords.value = [...(categoriesResult.value.data ?? [])]
        } else {
            console.error('Failed to load store tag categories:', categoriesResult.reason)
            categoryRecords.value = []
        }

        if (tagsResult.status === 'fulfilled') {
            tagRecords.value = [...(tagsResult.value.data ?? [])]
        } else {
            console.error('Failed to load store tags:', tagsResult.reason)
            tagRecords.value = []
        }

        loading.value = false
    }

    void refresh()

    return {
        categories,
        loading,
        refresh,
    }
}
