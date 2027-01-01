import {computed, ref, shallowRef, type Ref} from 'vue'
import type {ZodTypeAny} from 'zod'
import {captureHandledError, trackEvent} from '@/plugins/sentry'
import {isPublished} from './published'
import {pickSlug} from './slug'
import {stableStringify} from './snapshot'
import type {
    DraftBusy,
    DraftDeps,
    DraftPhase,
    DraftRow,
    DraftSaveState,
    DraftType,
    LiveRecord,
    PublishResult,
} from './types'

/** Why somebody takes a published item offline. Only moderators acting on somebody else's store give a reason. */
export interface UnpublishOptions {
    reason?: string
    note?: string
}

/** Amplify reports failures in `errors`, not by throwing: turn them into an exception. */
function assertOk<T extends { data?: unknown; errors?: ReadonlyArray<{ message?: string }> }>(result: T, what: string): T {
    if (result?.errors?.length) throw new Error(`${what}: ${result.errors[0]?.message ?? 'unknown error'}`)
    return result
}

/**
 * Base class of everything that has a "working copy" next to a live, published row (tips, stores, news, ...).
 *
 * The rules live here, once:
 * - Every edit is autosaved into ONE generic `Draft` row (`entityType` + `entityId`), never into the live row.
 *   An item that was never published therefore exists ONLY as a Draft and is invisible to the public API.
 * - The first save that can (`canCreateLive`) also creates the live row, unpublished, so it has its real database id from then on
 *   (the Draft's `entityId` points at it). Publish writes the draft onto that row, sets `published` and clears the draft.
 * - Discard clears the draft; Unpublish takes the live row offline (`published = false`) and keeps its comments.
 * - Uploaded files are never deleted by autosave: only Publish and Discard clean them up.
 *
 * A new entity is one subclass: implement the three abstract members and override the hooks it needs.
 * State the UI reads is exposed as Vue refs/computeds, but the class itself never touches a component lifecycle
 * (autosave timers, route guards and `pagehide` live in `useDraftSession`).
 */
export abstract class DraftEntity<TPayload extends object, TLive extends LiveRecord = LiveRecord> {
    // --- reactive state ---------------------------------------------------------------------------------------
    readonly phase = ref<DraftPhase>('empty')
    readonly entityId = ref('')
    /** The editable fields. Editors write into it; autosave and Publish read from it. */
    readonly payload = ref({}) as Ref<TPayload>
    readonly live = shallowRef<TLive | null>(null)
    readonly hasDraftRow = ref(false)
    /** The item has never been public: its live row (if it has one yet) was only created to hold the draft's id. */
    readonly neverPublished = ref(true)
    /** Every file uploaded while editing (see `registerAsset`). */
    readonly assetKeys = ref<string[]>([])
    readonly saveState = ref<DraftSaveState>('idle')
    readonly saveError = ref<Error | null>(null)
    readonly lastSavedAt = ref<Date | null>(null)
    readonly busy = ref<DraftBusy>(null)
    /**
     * Payload keys of fields that somebody else changed on the LIVE row while this draft already held its own value for them
     * (a suggested edit that was accepted; written to the row by the backend). The editor says "your draft overrides it".
     *
     * When it goes away: the row is deleted (Publish, Discard), or the owner presses "Save draft" (`saveDraft({explicit: true})`),
     * which writes `conflictFields: null`. Autosave of an existing draft NEVER sends the field, so a row keeps it while the owner merely types:
     * the notice cannot disappear before the owner has had the chance to read it.
     */
    readonly conflictFields = ref<string[]>([])
    private readonly draftOwner = ref<string | null>(null)
    private readonly persisted = ref('')
    /** The table holds a row for `entityId`, possibly a soft-deleted one (`hasDraftRow` is false then): a save must update it, a create is refused. */
    private draftRowStored = false
    private chain: Promise<unknown> = Promise.resolve()

    protected constructor(readonly type: DraftType<TPayload>, protected readonly deps: DraftDeps) {}

    // --- what a subclass provides ------------------------------------------------------------------------------
    /** A fresh, empty payload for a new item. */
    protected abstract emptyPayload(): TPayload

    /** Maps a live row onto the editable payload. */
    protected abstract fromLive(live: TLive): TPayload

    /** Maps the payload onto the fields written to the live row (without `id` and `published`). */
    protected abstract toLiveInput(payload: TPayload, ctx: { live: TLive | null; userId: string | null }): Record<string, unknown>

    // --- hooks a subclass may override -------------------------------------------------------------------------
    /** Brings a payload into canonical form, so cosmetic differences (`''` vs `null`, spacing) never count as a change. */
    protected normalize(payload: TPayload): TPayload {
        return payload
    }

    /** Whether the live row can be created from this payload (its required fields are filled). Until then nothing is saved. */
    protected canCreateLive(_payload: TPayload): boolean {
        return true
    }

    /** What the item's URL name is made from. `null` (the default): the entity has no slug. */
    protected slugSource(_payload: TPayload): { name: string; fallback: string } | null {
        return null
    }

    /** True while nothing worth saving has been entered: a blank new item is never written to the backend. */
    protected isBlank(payload: TPayload): boolean {
        return stableStringify(this.normalize(payload)) === stableStringify(this.normalize(this.emptyPayload()))
    }

    /** Files the payload references (e.g. images in markdown). Unreferenced uploads are deleted on Publish/Discard. */
    protected collectAssetKeys(_payload: TPayload): string[] {
        return []
    }

    /**
     * The publish rules, as ONE zod schema: the editor hands it to vee-validate, `validate` runs it for everything else.
     * `null` means nothing is required. Written once per entity, never again in a form.
     */
    publishSchema(): ZodTypeAny | null {
        return null
    }

    /** The publish rules applied to a payload: field name to message. Empty means valid. */
    validate(payload: TPayload): Record<string, string> {
        const result = this.publishSchema()?.safeParse(payload)
        if (!result || result.success) return {}
        return Object.fromEntries(result.error.issues.map(issue => [String(issue.path[0]), issue.message]))
    }

    /** Fields cleared whenever the item goes (back) online, so nothing says it is offline any more (an earlier unpublish's banner). */
    protected onlineFields(): Record<string, null> {
        return {}
    }

    /**
     * Writes `published = false` and returns the live row as it is afterwards. A subclass may send it through its own backend
     * operation instead (a store goes through a Lambda that also records WHY); it must throw when that refuses.
     */
    protected async takeOffline(_options?: UnpublishOptions): Promise<TLive> {
        const result = assertOk(
            await this.model.update({id: this.entityId.value, published: false}),
            `${this.type.entityType}.unpublish`,
        )
        return (result.data as TLive | null) ?? {...this.live.value!, published: false}
    }

    protected async onPublished(_live: TLive, _info: { created: boolean }): Promise<void> {}

    protected async onRemoved(_live: TLive): Promise<void> {}

    /** An item that was never published is gone for good (discarded or deleted): clean up what hangs off its id. */
    protected async onNeverPublishedGone(): Promise<void> {}

    // --- derived state -----------------------------------------------------------------------------------------
    /**
     * Canonical string of everything autosave persists. Empty until the entity is loaded: before that the payload is
     * a placeholder that a subclass's `normalize` must never see (the session watches this from the moment it is created).
     */
    readonly snapshot = computed(() => this.phase.value === 'ready'
        ? stableStringify({
            payload: this.normalize(this.payload.value),
            assets: [...this.assetKeys.value].sort(),
        })
        : '')

    /** Changed since the last write to the backend (or since opening). */
    readonly isDirty = computed(() => this.phase.value === 'ready' && this.snapshot.value !== this.persisted.value)

    readonly isPublished = computed(() => !!this.live.value && isPublished(this.live.value))

    readonly differsFromLive = computed(() => {
        const live = this.live.value
        if (!live) return false
        return stableStringify(this.normalize(this.payload.value)) !== stableStringify(this.normalize(this.fromLive(live)))
    })

    /** A published item whose draft differs from what visitors see. */
    readonly hasUnpublishedChanges = computed(() => this.isPublished.value && this.differsFromLive.value)

    /** Never-published items can always be published; published ones only when something changed. */
    readonly canPublish = computed(() => !this.isPublished.value || this.differsFromLive.value)

    /** Author of the item: the live row's owner, else the draft's. Used for edit permission checks. */
    readonly ownerId = computed(() => this.live.value?.owner ?? this.draftOwner.value)

    /** Title for lists and breadcrumbs. */
    readonly title = computed(() => this.type.titleOf(this.payload.value))

    // --- loading -----------------------------------------------------------------------------------------------
    /** Opens an existing item (`id`) or starts a new one (`null`). Existing: the draft wins over the live row. */
    async load(id: string | null): Promise<'ready' | 'notFound'> {
        this.phase.value = 'loading'
        this.resetSaveStatus()
        trackEvent('draft_opened', {entity: this.type.entityType, kind: id ? 'existing' : 'new'})

        if (!id) {
            this.entityId.value = ''
            this.neverPublished.value = true
            this.live.value = null
            this.hasDraftRow.value = false
            this.draftRowStored = false
            this.draftOwner.value = null
            this.conflictFields.value = []
            this.assetKeys.value = []
            this.payload.value = this.emptyPayload()
            return this.settle('ready')
        }

        const [liveResult, rowResult] = await Promise.all([
            this.model.get({id}),
            this.draftModel.get({entityType: this.type.entityType, entityId: id}),
        ])
        // A soft-deleted row (live or draft) counts as absent.
        const liveRow = (liveResult?.data ?? null) as (TLive & {deletedAt?: string | null}) | null
        const live = liveRow && !liveRow.deletedAt ? liveRow as TLive : null
        const draftRow = (rowResult?.data ?? null) as DraftRow | null
        const row = draftRow && !draftRow.deletedAt ? draftRow : null
        if (!live && !row) return this.settle('notFound')

        this.entityId.value = id
        this.live.value = live
        this.neverPublished.value = !live || row?.isNew === true
        this.hasDraftRow.value = !!row
        this.draftRowStored = !!draftRow
        this.draftOwner.value = row?.owner ?? null
        this.conflictFields.value = (row?.conflictFields ?? []).filter((k): k is string => !!k)
        this.assetKeys.value = (row?.assetKeys ?? []).filter((k): k is string => !!k)
        this.payload.value = row ? this.parsePayload(row.payload, live) : this.fromLive(live as TLive)
        return this.settle('ready')
    }

    private parsePayload(raw: string | null | undefined, live: TLive | null): TPayload {
        try {
            // Spread over the defaults so a field added to the entity later never breaks an older draft.
            return {...this.emptyPayload(), ...(JSON.parse(raw ?? '{}') as Partial<TPayload>)}
        } catch (error) {
            captureHandledError(error, {context: `DraftEntity.parse.${this.type.entityType}`})
            return live ? this.fromLive(live) : this.emptyPayload()
        }
    }

    private settle(phase: 'ready' | 'notFound'): 'ready' | 'notFound' {
        // Phase first: the snapshot of a not-ready entity is empty, and the baseline must be the loaded state.
        this.phase.value = phase
        if (phase === 'ready') this.persisted.value = this.snapshot.value
        return phase
    }

    private resetSaveStatus() {
        this.saveState.value = 'idle'
        this.saveError.value = null
        this.lastSavedAt.value = null
    }

    // --- editing -----------------------------------------------------------------------------------------------
    /** Remembers an uploaded file so Publish / Discard can clean it up later. */
    registerAsset(key: string) {
        if (!this.assetKeys.value.includes(key)) this.assetKeys.value = [...this.assetKeys.value, key]
    }

    /**
     * Autosave and the explicit "save draft": writes the Draft row when something changed. Returns success.
     * `explicit` (the Save draft button, Ctrl/Cmd+S) also marks the conflict notice as seen: see `conflictFields`.
     */
    saveDraft(options?: { explicit?: boolean }): Promise<boolean> {
        return this.enqueue(async () => {
            const acknowledging = !!options?.explicit && this.hasDraftRow.value && this.conflictFields.value.length > 0
            if (this.phase.value !== 'ready' || (!this.isDirty.value && !acknowledging)) return true

            const snapshot = this.snapshot.value
            if ((this.isBlank(this.payload.value) || (!this.live.value && !this.canCreateLive(this.normalize(this.payload.value)))) && !this.hasDraftRow.value) {
                this.persisted.value = snapshot
                return true
            }

            this.saveState.value = 'saving'
            try {
                if (!this.live.value) await this.createLiveRow()
                await this.writeDraftRow(acknowledging)
                if (acknowledging) this.conflictFields.value = []
                this.persisted.value = snapshot
                this.lastSavedAt.value = new Date()
                this.saveError.value = null
                this.saveState.value = 'saved'
                trackEvent('draft_saved', {entity: this.type.entityType, kind: this.neverPublished.value ? 'new' : 'changes'})
                return true
            } catch (error) {
                captureHandledError(error, {context: `DraftEntity.save.${this.type.entityType}`})
                this.saveError.value = error instanceof Error ? error : new Error(String(error))
                this.saveState.value = 'error'
                trackEvent('draft_failed', {entity: this.type.entityType, action: 'save'})
                return false
            }
        })
    }

    /** `slug` and `previousSlugs` for the live row, when the entity has slugs (see `slugSource`). */
    private async slugFields(payload: TPayload, live: TLive | null): Promise<Record<string, unknown>> {
        const source = this.slugSource(payload)
        if (!source) return {}
        const own = this.entityId.value
        const taken = async (slug: string) => {
            const found = (await this.model.getBySlug({slug, claim: true}))?.data as { id: string } | null
            return !!found && found.id !== own
        }
        return pickSlug(source.name, source.fallback, live, !this.neverPublished.value, taken)
    }

    /** First save of a new item: the live row exists (unpublished) from now on, and its id is the item's id. */
    private async createLiveRow() {
        const payload = this.normalize(this.payload.value)
        const input = {...this.toLiveInput(payload, {live: null, userId: this.deps.currentUserId()}), ...await this.slugFields(payload, null)}
        const result = assertOk(await this.model.create({...input, published: false}), `${this.type.entityType}.create`)
        const saved = result.data as TLive | null
        if (!saved) throw new Error(`${this.type.entityType}: create returned no record`)
        this.live.value = saved
        this.entityId.value = saved.id
        this.draftRowStored = false // a new id: nothing is stored under it yet
    }

    private async writeDraftRow(clearConflicts = false) {
        const owner = this.ownerId.value
        const input = {
            entityType: this.type.entityType,
            entityId: this.entityId.value,
            payload: JSON.stringify(this.normalize(this.payload.value)),
            assetKeys: [...this.assetKeys.value],
            isNew: this.neverPublished.value,
            // A saved draft is never a deleted one: this revives a row an earlier discard soft-deleted.
            deletedAt: null,
        }
        if (this.draftRowStored) {
            // `conflictFields` is only ever sent to clear it; left out, the row keeps what the backend wrote there.
            // A revived row is a new draft: conflicts of the one that was published or discarded are not its own.
            const clear = clearConflicts || !this.hasDraftRow.value
            assertOk(await this.draftModel.update(clear ? {...input, conflictFields: null} : input), 'Draft.update')
            this.hasDraftRow.value = true
            return
        }
        const created = await this.draftModel.create({...input, ...(owner ? {owner} : {})})
        if (created?.errors?.length) {
            // A retried create whose first attempt actually landed: the row exists, so update it.
            assertOk(await this.draftModel.update(input), 'Draft.update')
        }
        this.draftRowStored = true
        this.hasDraftRow.value = true
    }

    // --- lifecycle actions -------------------------------------------------------------------------------------
    /** Copies the draft onto the live row (creating it on first publish), clears the draft, cleans up files. */
    publish(): Promise<PublishResult<TLive>> {
        return this.exclusive('publish', async () => {
            const payload = this.normalize(this.payload.value)
            const errors = this.validate(payload)
            if (Object.keys(errors).length) return {ok: false, errors} as const

            if (!this.live.value) await this.createLiveRow()
            const before = this.live.value
            // Read before writing: what the live version references decides which files may go afterwards.
            const previousAssets = before ? this.collectAssetKeys(this.fromLive(before)) : []
            const input = {
                ...this.toLiveInput(payload, {live: before, userId: this.deps.currentUserId()}),
                ...await this.slugFields(payload, before),
                ...this.onlineFields(),
                published: true,
            }
            const created = this.neverPublished.value
            const result = assertOk(await this.model.update({id: this.entityId.value, ...input}), `${this.type.entityType}.update`)
            const saved = result.data as TLive | null
            if (!saved) throw new Error(`${this.type.entityType}: publish returned no record`)

            await this.deleteDraftRow()
            await this.removeUnreferenced(
                [...this.assetKeys.value, ...previousAssets],
                new Set(this.collectAssetKeys(payload)),
            )

            this.live.value = saved
            this.neverPublished.value = false
            this.assetKeys.value = []
            this.payload.value = this.fromLive(saved)
            this.persisted.value = this.snapshot.value
            await this.onPublished(saved, {created})
            trackEvent('draft_published', {entity: this.type.entityType, created})
            return {ok: true, live: saved, created} as const
        })
    }

    /**
     * Throws the draft away. A published item goes back to what visitors see; an item that was never published
     * has nothing to go back to, so it is removed completely.
     */
    discard(): Promise<void> {
        return this.exclusive('discard', async () => {
            const live = this.live.value
            if (this.neverPublished.value) {
                await this.deleteDraftRow()
                if (live) await this.softDeleteLive()
                await this.removeUnreferenced(this.assetKeys.value, new Set())
                this.assetKeys.value = []
                this.live.value = null
                await this.onNeverPublishedGone()
            } else if (live) {
                await this.deleteDraftRow()
                await this.removeUnreferenced(this.assetKeys.value, new Set(this.collectAssetKeys(this.fromLive(live))))
                this.assetKeys.value = []
                this.payload.value = this.fromLive(live)
            }
            this.persisted.value = this.snapshot.value
            this.resetSaveStatus()
            trackEvent('draft_discarded', {entity: this.type.entityType, kind: this.neverPublished.value ? 'new' : 'changes'})
        })
    }

    /**
     * Takes a live item offline; its comments, votes and favourites stay. The draft is untouched.
     * `options` carry the reason a moderator gives (see `takeOffline`); an owner passes none.
     */
    unpublish(options?: UnpublishOptions): Promise<void> {
        return this.exclusive('unpublish', async () => {
            if (!this.live.value) return
            this.live.value = await this.takeOffline(options)
            trackEvent('draft_unpublished', {entity: this.type.entityType})
        })
    }

    /** Puts a taken-offline item back online exactly as it is (no publish rules: its content was already live once). */
    republish(): Promise<void> {
        return this.exclusive('publish', async () => {
            if (!this.live.value) return
            const result = assertOk(
                await this.model.update({id: this.entityId.value, ...this.onlineFields(), published: true}),
                `${this.type.entityType}.republish`,
            )
            this.live.value = (result.data as TLive | null) ?? {...this.live.value, published: true}
            trackEvent('draft_republished', {entity: this.type.entityType})
        })
    }

    /** Deletes the item: the live row and the draft are soft-deleted (kept, marked `deletedAt`); the files are removed. */
    remove(): Promise<void> {
        return this.exclusive('delete', async () => {
            const live = this.live.value
            const files = [...this.assetKeys.value, ...(live ? this.collectAssetKeys(this.fromLive(live)) : [])]
            if (live) await this.softDeleteLive()
            await this.deleteDraftRow()
            await this.removeUnreferenced(files, new Set())
            this.live.value = null
            this.assetKeys.value = []
            this.persisted.value = this.snapshot.value
            const wasNew = this.neverPublished.value
            if (live && !wasNew) await this.onRemoved(live)
            else await this.onNeverPublishedGone()
            trackEvent('draft_deleted', {entity: this.type.entityType, kind: wasNew ? 'draft' : 'published'})
        })
    }

    // --- internals ---------------------------------------------------------------------------------------------
    protected get model() {
        return this.deps.client.models[this.type.entityType]
    }

    protected get draftModel() {
        return this.deps.client.models.Draft
    }

    /** Draft writes and lifecycle actions never overlap, so a slow autosave cannot overwrite a Publish. */
    private enqueue<T>(job: () => Promise<T>): Promise<T> {
        const run = this.chain.then(job)
        this.chain = run.catch(() => undefined)
        return run
    }

    private async exclusive<T>(action: Exclude<DraftBusy, null>, job: () => Promise<T>): Promise<T> {
        return this.enqueue(async () => {
            this.busy.value = action
            try {
                return await job()
            } catch (error) {
                // One place reports every failed lifecycle action, whoever called it (editor, banner, list, detail page).
                captureHandledError(error, {context: `DraftEntity.${action}.${this.type.entityType}`})
                trackEvent('draft_failed', {entity: this.type.entityType, action})
                throw error
            } finally {
                this.busy.value = null
            }
        })
    }

    /** Marks the live row deleted: nothing is ever hard-deleted, the public queries leave such a row out. */
    private async softDeleteLive() {
        assertOk(await this.model.update({id: this.entityId.value, deletedAt: new Date().toISOString()}), `${this.type.entityType}.softDelete`)
    }

    /** Soft-deletes the Draft row. A failure is reported but never blocks: a leftover row is harmless (it is stale, not wrong). */
    private async deleteDraftRow() {
        if (!this.hasDraftRow.value) return
        try {
            assertOk(
                await this.draftModel.update({entityType: this.type.entityType, entityId: this.entityId.value, deletedAt: new Date().toISOString()}),
                'Draft.softDelete',
            )
            this.hasDraftRow.value = false
            this.conflictFields.value = []
        } catch (error) {
            captureHandledError(error, {context: `DraftEntity.deleteRow.${this.type.entityType}`})
        }
    }

    private async removeUnreferenced(candidates: string[], keep: Set<string>) {
        const orphans = [...new Set(candidates)].filter(key => !keep.has(key))
        if (!orphans.length) return
        try {
            await this.deps.removeFiles(orphans)
        } catch (error) {
            captureHandledError(error, {context: `DraftEntity.removeFiles.${this.type.entityType}`})
        }
    }
}
