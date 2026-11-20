import {useI18n} from 'vue-i18n'
import {useAuditLog} from '@/composables/useAuditLog'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'
import {nextFeaturedSortOrder} from '@/modules/featured/adminState'
import type {FeaturedCosplayRecord, FeaturedPendingReason} from '@/modules/featured/types'
import {createFeaturedUploadTarget, uploadFeaturedOriginal} from '@/utils/featuredUpload'

const AUTH = {authMode: 'userPool'} as const

export interface FeaturedCreditInput {
    userId?: string | null
    name?: string | null
    instagram?: string | null
}

/** Editable fields of an entry (everything except the photo, ordering and visibility). */
export interface FeaturedEntryInput {
    altText: string
    character: string | null
    event: string | null
    year: number | null
    instagramPostUrl: string | null
    cosplayer: FeaturedCreditInput
    photographer: FeaturedCreditInput | null
}

interface GraphqlResult<T> {
    data: T | null
    errors?: readonly { message: string }[]
}

/** Amplify Data resolves with `errors` instead of throwing; turn those into exceptions. */
function unwrap<T>(result: GraphqlResult<T>): T {
    if (result.errors?.length) throw new Error(result.errors.map(error => error.message).join('; '))
    if (result.data === null || result.data === undefined) throw new Error('The request returned no data')
    return result.data
}

const auditSnapshot = (entry: Pick<FeaturedCosplayRecord, 'character' | 'cosplayer' | 'active'>) =>
    JSON.stringify({character: entry.character, cosplayer: entry.cosplayer?.name, active: entry.active})

/**
 * Calls `tick` every `intervalMs` while `shouldPoll()` is true (bounded polling: pages stop asking once
 * nothing is waiting on the server). Errors are captured silently. Returns the stop function.
 */
export function startFeaturedPolling(
    shouldPoll: () => boolean,
    tick: () => Promise<void>,
    intervalMs = 5000,
): () => void {
    let running = false
    const timer = setInterval(async () => {
        if (running || !shouldPoll()) return
        running = true
        try {
            await tick()
        } catch (error) {
            captureHandledError(error, {context: 'FeaturedAdmin.poll'})
        } finally {
            running = false
        }
    }, intervalMs)
    return () => clearInterval(timer)
}

/**
 * Data access for the featured-cosplay admin pages. Every function throws on failure; callers wrap
 * calls in try/catch and report through `reportError`, because `useData` only toasts for Admins and
 * Moderators must see failures too.
 */
export function useFeaturedAdmin() {
    const client = useData()
    const audit = useAuditLog()
    const toast = useToastStore()
    const {t} = useI18n()
    const model = () => client.models.FeaturedCosplay

    /** Sentry + console + explicit error toast (`message: details`). */
    function reportError(error: unknown, context: string, message: string) {
        captureHandledError(error, {context})
        console.error(`[${context}]`, error)
        const details = error instanceof Error ? error.message : ''
        toast.error(details ? `${message}: ${details}` : message)
    }

    async function listEntries(): Promise<FeaturedCosplayRecord[]> {
        const entries: FeaturedCosplayRecord[] = []
        let nextToken: string | null | undefined
        do {
            const page = await model().list({limit: 1000, nextToken, ...AUTH})
            if (page.errors?.length) throw new Error(page.errors.map(error => error.message).join('; '))
            entries.push(...page.data)
            nextToken = page.nextToken
        } while (nextToken)
        return entries
    }

    async function getEntry(id: string): Promise<FeaturedCosplayRecord | null> {
        const {data, errors} = await model().get({id}, AUTH)
        if (errors?.length) throw new Error(errors.map(error => error.message).join('; '))
        return data
    }

    /**
     * Live list of all entries (statuses flip while the Lambda processes uploads), or of one entry when `id` is given.
     * Returns the unsubscribe function.
     *
     * Not `observeQuery`: that also subscribes to `onDelete`, which does not exist for this model because the raw
     * delete mutation is disabled (removal goes through `removeFeaturedCosplay`), so it always failed. Instead: one
     * initial fetch plus `onCreate`/`onUpdate` subscriptions. Removals are handled by the caller.
     */
    function observeEntries(
        onChange: (entries: FeaturedCosplayRecord[], isSynced: boolean) => void,
        onError: (error: unknown) => void,
        id?: string,
    ): () => void {
        let entries: FeaturedCosplayRecord[] = []
        let closed = false
        const emit = () => onChange([...entries], true)
        const upsert = (record: FeaturedCosplayRecord) => {
            entries = entries.some(entry => entry.id === record.id)
                ? entries.map(entry => entry.id === record.id ? record : entry)
                : [...entries, record]
            emit()
        }

        const options = {...AUTH, ...(id ? {filter: {id: {eq: id}}} : {})}
        const subscriptions = [
            model().onCreate(options).subscribe({next: upsert, error: onError}),
            model().onUpdate(options).subscribe({next: upsert, error: onError}),
        ]

        const initial = id ? getEntry(id).then(entry => entry ? [entry] : []) : listEntries()
        initial.then((loaded) => {
            if (closed) return
            // Events that arrived while the initial fetch was running are newer than the fetched copy.
            const arrived = new Map(entries.map(entry => [entry.id, entry]))
            entries = [
                ...loaded.map(entry => arrived.get(entry.id) ?? entry),
                ...entries.filter(entry => !loaded.some(candidate => candidate.id === entry.id)),
            ]
            emit()
        }).catch((error) => {
            if (!closed) onError(error)
        })

        return () => {
            closed = true
            subscriptions.forEach(subscription => subscription.unsubscribe())
        }
    }

    /**
     * Creates an inactive entry at the end of the order; the photo is uploaded separately. Pass the entries the page
     * already holds as `knownEntries` to skip re-listing the table just to compute `sortOrder`.
     */
    async function createEntry(
        input: FeaturedEntryInput,
        knownEntries?: readonly FeaturedCosplayRecord[],
    ): Promise<FeaturedCosplayRecord> {
        const sortOrder = nextFeaturedSortOrder(knownEntries ?? await listEntries())
        const created = unwrap(await model().create({...input, active: false, sortOrder}, AUTH))
        await audit.log({
            entityType: 'FeaturedCosplay',
            entityId: created.id,
            entityLabel: created.character || created.cosplayer?.name,
            action: 'create',
            newValue: auditSnapshot(created),
        })
        return created
    }

    async function updateEntry(
        id: string,
        patch: Partial<FeaturedEntryInput> & { active?: boolean },
        previous?: FeaturedCosplayRecord,
    ): Promise<FeaturedCosplayRecord> {
        const updated = unwrap(await model().update({id, ...patch}, AUTH))
        await audit.log({
            entityType: 'FeaturedCosplay',
            entityId: id,
            entityLabel: updated.character || updated.cosplayer?.name,
            action: 'update',
            oldValue: previous ? auditSnapshot(previous) : null,
            newValue: auditSnapshot(updated),
        })
        return updated
    }

    /** Switches an entry on (appended to the end of the order) or off. `knownEntries`: see `createEntry`. */
    async function setActive(
        entry: FeaturedCosplayRecord,
        active: boolean,
        knownEntries?: readonly FeaturedCosplayRecord[],
    ): Promise<FeaturedCosplayRecord> {
        if (!active) return updateEntry(entry.id, {active}, entry)
        const sortOrder = nextFeaturedSortOrder(knownEntries ?? await listEntries())
        const updated = unwrap(await model().update({id: entry.id, active, sortOrder}, AUTH))
        await audit.log({
            entityType: 'FeaturedCosplay',
            entityId: entry.id,
            entityLabel: updated.character || updated.cosplayer?.name,
            action: 'update',
            field: 'active',
            oldValue: String(entry.active),
            newValue: String(active),
        })
        return updated
    }

    async function writeSortOrders(updates: readonly { id: string; sortOrder: number }[]): Promise<void> {
        await Promise.all(updates.map(async ({id, sortOrder}) => unwrap(await model().update({id, sortOrder}, AUTH))))
    }

    async function writePending(
        id: string,
        pending: { version: string; key: string; startedAt: string },
        state: 'processing' | 'failed',
        reason?: FeaturedPendingReason,
    ) {
        unwrap(await model().update({
            id,
            pendingUpload: {...pending, state, ...(reason ? {reason} : {})},
        }, AUTH))
    }

    /**
     * Upload flow for a new or replacement photo: mark the entry `pendingUpload: processing`, upload the
     * original, and let the S3-triggered Lambda promote it. A replacement keeps `imageVersion` untouched, so
     * the old photo stays live. A failed upload marks the pending upload `failed` and rethrows.
     */
    async function uploadPhoto(id: string, file: File, onProgress?: (percent: number) => void): Promise<void> {
        const target = createFeaturedUploadTarget(id, file)
        const pending = {...target, startedAt: new Date().toISOString()}
        await writePending(id, pending, 'processing')
        try {
            await uploadFeaturedOriginal(target, file, onProgress)
        } catch (error) {
            try {
                await writePending(id, pending, 'failed', 'error')
            } catch (markError) {
                captureHandledError(markError, {context: 'FeaturedAdmin.markUploadFailed'})
            }
            throw error
        }
    }

    /** Permanently deletes the entry, its files and CDN copies through the cleanup mutation. */
    async function removeEntry(entry: FeaturedCosplayRecord): Promise<void> {
        const result = await client.mutations.removeFeaturedCosplay({id: entry.id}, AUTH)
        if (result.errors?.length) throw new Error(result.errors.map(error => error.message).join('; '))
        if (result.data !== true) throw new Error(t('featured.admin.delete.failed'))
        await audit.log({
            entityType: 'FeaturedCosplay',
            entityId: entry.id,
            entityLabel: entry.character || entry.cosplayer?.name,
            action: 'delete',
            oldValue: auditSnapshot(entry),
        })
    }

    return {
        reportError,
        listEntries,
        getEntry,
        observeEntries,
        createEntry,
        updateEntry,
        setActive,
        writeSortOrders,
        uploadPhoto,
        removeEntry,
    }
}
