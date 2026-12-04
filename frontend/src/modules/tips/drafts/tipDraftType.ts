import type {DraftType} from '@/drafts/types'

/** The editable fields of a tip: what a Draft row stores and what Publish copies onto the live `Tip`. */
export interface TipPayload {
    title: string
    content: string
    tagIds: string[]
    skillLevel: number | null
    timeRequired: string | null
    budgetImpact: string | null
    requiredMaterials: string[]
    safetyWarnings: string[]
}

/** Light descriptor (registered on `TipModule`); the class itself is only loaded by the editors. */
export const TIP_DRAFT_TYPE: DraftType<TipPayload> = {
    entityType: 'Tip',
    subject: 'Tip',
    icon: 'mdi:lightbulb-on',
    labelKey: 'common.tips',
    itemKey: 'drafts.item.tip',
    editPath: id => `/tips/${id}/edit`,
    viewPath: id => `/tips/${id}`,
    titleOf: payload => payload.title,
    createEntity: async deps => new (await import('./TipDraft')).TipDraft(deps),
}
