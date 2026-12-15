import {computed, onMounted, ref, toValue, watch, type MaybeRefOrGetter} from 'vue'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import type {DraftRow, DraftType} from './types'

/** A Draft row with its payload parsed, ready for a list. */
export interface DraftListItem<TPayload extends object = Record<string, any>> {
    type: DraftType<TPayload>
    entityId: string
    /** Never published: there is no live item behind it. */
    isNew: boolean
    /** Taken offline (`published = false`) and without a draft: nothing to publish, but the author still wants to find it. */
    offline: boolean
    payload: TPayload
    owner: string | null
    updatedAt: string | null
    createdAt: string | null
}

export interface UseDraftRowsOptions {
    /** Which entities to list. */
    types: DraftType<any>[]
    /** Only this author's drafts. When given but empty (e.g. not signed in yet), nothing is loaded. */
    ownerId?: MaybeRefOrGetter<string | null | undefined>
    /** Only items that were never published (what lists merge in next to the live rows). */
    onlyNew?: boolean
    /** Also list the owner's items that were taken offline and have no draft (needs `ownerId`). */
    includeOffline?: boolean
    /** Loads nothing while false. */
    enabled?: MaybeRefOrGetter<boolean>
}

function parse(row: DraftRow, type: DraftType<any>): DraftListItem {
    let payload: Record<string, any> = {}
    try {
        payload = JSON.parse(row.payload ?? '{}')
    } catch (error) {
        // A corrupt payload still lists (untitled) so it can be opened or discarded.
        captureHandledError(error, {context: 'useDraftRows.parse'})
    }
    return {
        type,
        entityId: row.entityId,
        isNew: row.isNew === true,
        offline: false,
        payload,
        owner: row.owner ?? null,
        updatedAt: row.updatedAt ?? null,
        createdAt: row.createdAt ?? null,
    }
}

/** A live row as a list item. Live rows use the same field names as their payload (`title`, `name`, `url`). */
function parseLive(live: Record<string, any>, type: DraftType<any>): DraftListItem {
    return {
        type,
        entityId: live.id,
        isNew: false,
        offline: true,
        payload: live,
        owner: live.owner ?? null,
        updatedAt: live.updatedAt ?? null,
        createdAt: live.createdAt ?? null,
    }
}

/** Loads Draft rows (private, so only the author, moderators and admins ever get any) for the given entity types. */
export function useDraftRows(options: UseDraftRowsOptions) {
    const client = useData()
    const {can} = useAbility<AppAbility>()
    const rows = ref<DraftListItem[]>([])
    const loading = ref(false)
    const loadError = ref(false)

    /**
     * Only the types this user may author. Never query one they may not (a plain user has no business listing
     * news: the API rejects it), neither the drafts nor the live rows behind them.
     */
    const permittedTypes = computed(() => options.types.filter(type => can('create', type.subject) || can('update', type.subject)))

    /** The owner's taken-offline items that have no draft of their own (those already show as a draft). */
    async function loadOffline(owner: string, drafts: DraftListItem[]): Promise<DraftListItem[]> {
        const found: DraftListItem[] = []
        for (const type of permittedTypes.value.filter(candidate => can('update', candidate.subject))) {
            let nextToken: string | null | undefined
            do {
                // The owner index of the live model (`listTipByOwner`, `listStoreByOwner`, `listNewsItemByOwner`): a query, not a scan.
                const result: { data?: Record<string, any>[]; nextToken?: string | null } = await (client.models as any)[type.entityType][`list${type.entityType}ByOwner`](
                    {owner},
                    {filter: {published: {eq: false}}, nextToken},
                )
                for (const live of result.data ?? []) {
                    const hasDraft = drafts.some(item => item.type === type && item.entityId === live.id)
                    if (!hasDraft) found.push(parseLive(live, type))
                }
                nextToken = result.nextToken
            } while (nextToken)
        }
        return found
    }

    async function reload() {
        const owner = toValue(options.ownerId)
        const enabled = toValue(options.enabled) ?? true
        const types = permittedTypes.value
        if (!enabled || (options.ownerId !== undefined && !owner) || !types.length) {
            rows.value = []
            return
        }

        const clauses: Record<string, unknown>[] = [
            {deletedAt: {attributeExists: false}},
            types.length === 1
                ? {entityType: {eq: types[0]!.entityType}}
                : {or: types.map(type => ({entityType: {eq: type.entityType}}))},
        ]
        if (options.onlyNew) clauses.push({isNew: {eq: true}})

        loading.value = true
        loadError.value = false
        try {
            const found: DraftListItem[] = []
            let nextToken: string | null | undefined
            do {
                // One person's drafts come from the owner index; the staff-wide list (no owner) has to read the whole table.
                const result: { data?: DraftRow[]; nextToken?: string | null } = owner
                    ? await (client.models as any).Draft.listDraftByOwner({owner}, {filter: {and: clauses}, nextToken})
                    : await (client.models as any).Draft.list({filter: {and: clauses}, nextToken})
                for (const row of result.data ?? []) {
                    const type = types.find(candidate => candidate.entityType === row.entityType)
                    if (type) found.push(parse(row, type))
                }
                nextToken = result.nextToken
            } while (nextToken)
            if (options.includeOffline && owner) found.push(...await loadOffline(owner, found))
            rows.value = found.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
        } catch (error) {
            captureHandledError(error, {context: 'useDraftRows.reload'})
            loadError.value = true
            rows.value = []
        } finally {
            loading.value = false
        }
    }

    onMounted(reload)
    // Permissions arrive after sign-in, so a change in what the user may author reloads too.
    watch(() => [toValue(options.ownerId), toValue(options.enabled), permittedTypes.value.map(type => type.entityType).join()], reload)

    return {rows, loading, loadError, reload}
}
