import type {DraftRow, DraftType} from './types'
import {captureHandledError} from '@/plugins/sentry'

/** What a detail page needs to show an item with its draft changes (or a never-published draft) applied. */
export interface DraftPreview<TPayload extends object = Record<string, any>> {
    payload: TPayload
    owner: string | null
    createdAt: string | null
    updatedAt: string | null
    /** Never published: there is no live item behind it. */
    isNew: boolean
}

/** Query flag that turns a detail page into a draft preview (editors only). */
export const DRAFT_PREVIEW_QUERY = 'draft'

/**
 * Opens the item with the draft applied in a new tab, so the editor stays as it is. Saves first, so the tab sees it.
 * Shared by the "Show draft" button and the "Show draft" action.
 */
export async function openDraftPreview(entity: {
    type: { viewPath: (id: string) => string }
    entityId: { value: string }
    saveDraft: () => Promise<boolean>
}) {
    if (!(await entity.saveDraft())) return
    window.open(`${entity.type.viewPath(entity.entityId.value)}?${DRAFT_PREVIEW_QUERY}=1`, '_blank', 'noopener')
}

/**
 * Reads the Draft row of an item. The Draft model is private, so only the author, moderators and admins ever get
 * one back; everyone else simply sees the published version.
 */
export async function loadDraftPreview<TPayload extends object>(
    client: { models: Record<string, any> },
    type: DraftType<TPayload>,
    id: string,
): Promise<DraftPreview<TPayload> | null> {
    const {data} = await client.models.Draft.get({entityType: type.entityType, entityId: id}, {authMode: 'userPool'})
    const row = data as DraftRow | null
    if (!row) return null
    let payload: TPayload
    try {
        payload = JSON.parse(row.payload ?? '{}') as TPayload
    } catch (error) {
        captureHandledError(error, {context: 'loadDraftPreview.parse'})
        return null
    }
    return {
        payload,
        owner: row.owner ?? null,
        createdAt: row.createdAt ?? null,
        updatedAt: row.updatedAt ?? null,
        isNew: row.isNew === true,
    }
}

/**
 * The record a detail page renders in preview: the live row with the draft's fields on top, or, for an item that was
 * never published, a record built from the draft alone. The payload's keys are the live fields' names by design.
 */
export function applyDraftPreview<TLive extends { id: string }>(
    live: TLive | null,
    id: string,
    preview: DraftPreview,
): TLive {
    const base = live ?? {
        id,
        owner: preview.owner,
        published: false,
        createdAt: preview.createdAt ?? new Date().toISOString(),
        updatedAt: preview.updatedAt ?? new Date().toISOString(),
    }
    return {...base, ...preview.payload} as unknown as TLive
}
