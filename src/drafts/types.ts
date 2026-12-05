import type {DraftEntity} from './DraftEntity'

/** The smallest shape every live row (Tip, Store, NewsItem, ...) must have to be draftable. */
export interface LiveRecord {
    id: string
    owner?: string | null
    published?: boolean | null
}

/** One row of the generic `Draft` model. */
export interface DraftRow {
    entityType: string
    entityId: string
    /** The entity's editable fields as a JSON string; the shape is owned by its DraftEntity subclass. */
    payload?: string | null
    /** Every uploaded file this draft may reference (cleaned up on Publish / Discard). */
    assetKeys?: (string | null)[] | null
    /** No live row existed when the draft was saved: an item that was never published. */
    isNew?: boolean | null
    /** Payload keys changed on the live row while the draft held its own value (see `DraftEntity.conflictFields`). */
    conflictFields?: (string | null)[] | null
    owner?: string | null
    createdAt?: string
    updatedAt?: string
}

/** What a DraftEntity needs from the outside world. Injected so the class stays testable and Vue-lifecycle free. */
export interface DraftDeps {
    /** The Amplify data client (`useData()`): `client.models.<Name>`, and `client.mutations` for what hangs off an item. */
    client: { models: Record<string, any>; mutations?: Record<string, any> }
    /** Deletes uploaded files; failures are reported, never thrown. */
    removeFiles(keys: string[]): Promise<void>
    /** The signed-in user's id, used as owner of new rows. */
    currentUserId(): string | null
    /** Translate; used for validation messages. */
    t(key: string, params?: Record<string, unknown>): string
    /** Writes an audit event (non-fatal). Optional: entities that are not audited ignore it. */
    audit?(entry: {
        entityType: 'Store' | 'Tip' | 'NewsItem'
        entityId: string
        entityLabel?: string | null
        action: 'create' | 'update' | 'delete' | 'soft_delete' | 'publish' | 'unpublish'
        field?: string | null
        oldValue?: string | null
        newValue?: string | null
    }): Promise<void>
}

/**
 * Static description of a draftable entity, registered on its AppModule (`AppModule.draftType`).
 * Light on purpose: lists, banners and the "My drafts" page use it without loading the entity class.
 */
export interface DraftType<TPayload extends object = Record<string, any>> {
    /** The Amplify model name; also `Draft.entityType`. */
    readonly entityType: string
    /** CASL subject checked for editing (usually the same as `entityType`). */
    readonly subject: string
    readonly icon: string
    /** i18n key of the plural name, e.g. `common.tips`. */
    readonly labelKey: string
    /** i18n key of the singular noun, used in sentences about one item ("Tip onpubliceren"). */
    readonly itemKey: string
    editPath(id: string): string
    viewPath(id: string): string
    titleOf(payload: TPayload): string
    /** Lazily loads the entity class so it only ends up in the editors' chunks. */
    createEntity(deps: DraftDeps): Promise<DraftEntity<TPayload, any>>
}

export type DraftSaveState = 'idle' | 'saving' | 'saved' | 'error'
export type DraftBusy = 'publish' | 'discard' | 'unpublish' | 'delete' | null
export type DraftPhase = 'empty' | 'loading' | 'ready' | 'notFound'

export type PublishResult<TLive> =
    | { ok: true; live: TLive; created: boolean }
    | { ok: false; errors: Record<string, string> }
