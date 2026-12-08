import type {ComposerTranslation} from 'vue-i18n'
import {z} from 'zod'
import {DraftEntity} from '@/drafts/DraftEntity'
import {cleanList, trimOrNull} from '@/drafts/snapshot'
import type {DraftDeps, LiveRecord} from '@/drafts/types'
import {CDN_DOMAIN} from '@/utils/assetUrl'
import {extractImageKeysFromContent} from '@/utils/memberImageUpload'
import {readingMinutes} from '../utils/readingTime'
import {createTipFieldSchemas, isEmptyOtherWarning} from '../utils/tipFormSchema'
import {TIP_DRAFT_TYPE, type TipPayload} from './tipDraftType'

export interface TipLive extends LiveRecord {
    title?: string | null
    content?: string | null
    tagIds?: (string | null)[] | null
    skillLevel?: number | null
    timeRequired?: string | null
    budgetImpact?: string | null
    requiredMaterials?: (string | null)[] | null
    safetyWarnings?: (string | null)[] | null
    imageKeys?: (string | null)[] | null
    readingMinutes?: number | null
}

const strings = (list: (string | null)[] | null | undefined) => (list ?? []).filter((v): v is string => v != null && v !== '')

/** A tip's working copy. Images in the markdown are the only files; autosave never deletes them. */
export class TipDraft extends DraftEntity<TipPayload, TipLive> {
    constructor(deps: DraftDeps) {
        super(TIP_DRAFT_TYPE, deps)
    }

    protected emptyPayload(): TipPayload {
        return {
            title: '', content: '', tagIds: [], skillLevel: null, timeRequired: null, budgetImpact: null,
            requiredMaterials: [], safetyWarnings: [],
        }
    }

    protected fromLive(live: TipLive): TipPayload {
        return {
            title: live.title ?? '',
            content: live.content ?? '',
            tagIds: strings(live.tagIds),
            skillLevel: live.skillLevel ?? null,
            timeRequired: live.timeRequired ?? null,
            budgetImpact: live.budgetImpact ?? null,
            requiredMaterials: strings(live.requiredMaterials),
            safetyWarnings: strings(live.safetyWarnings),
        }
    }

    protected override slugSource(payload: TipPayload) {
        return {name: payload.title, fallback: 'tip'}
    }

    protected toLiveInput(payload: TipPayload) {
        return {
            title: trimOrNull(payload.title),
            content: trimOrNull(payload.content),
            tagIds: [...payload.tagIds],
            skillLevel: payload.skillLevel,
            timeRequired: payload.timeRequired,
            budgetImpact: payload.budgetImpact,
            requiredMaterials: cleanList(payload.requiredMaterials),
            safetyWarnings: cleanList(payload.safetyWarnings).filter(w => !isEmptyOtherWarning(w)),
            imageKeys: this.collectAssetKeys(payload),
            readingMinutes: readingMinutes(payload.content),
        }
    }

    protected override normalize(payload: TipPayload): TipPayload {
        return {
            ...payload,
            title: payload.title.trim(),
            content: payload.content.trim(),
            requiredMaterials: cleanList(payload.requiredMaterials),
            safetyWarnings: cleanList(payload.safetyWarnings).filter(w => !isEmptyOtherWarning(w)),
        }
    }

    /** A tip with neither a title nor text is not worth saving yet (tags alone do not make a draft). */
    protected override isBlank(payload: TipPayload): boolean {
        return !payload.title.trim() && !payload.content.trim()
    }

    protected override collectAssetKeys(payload: TipPayload): string[] {
        return extractImageKeysFromContent(payload.content, CDN_DOMAIN)
    }

    /** What publishing requires: title, content, skill level and finished warnings. Tags and the rest stay optional. */
    override publishSchema() {
        const t = this.deps.t as unknown as ComposerTranslation
        const fields = createTipFieldSchemas(t)
        return z.object({
            title: fields.title,
            content: z.string().trim().min(1, t('tips.contentRequired')),
            skillLevel: fields.skillLevel,
            safetyWarnings: fields.safetyWarnings,
        })
    }
}
