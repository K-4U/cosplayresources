import {z} from 'zod'
import {DraftEntity} from '@/drafts/DraftEntity'
import type {DraftDeps, LiveRecord} from '@/drafts/types'
import {CDN_DOMAIN} from '@/utils/assetUrl'
import {extractImageKeysFromContent} from '@/utils/memberImageUpload'
import {NEWS_DRAFT_TYPE, type NewsPayload} from './newsDraftType'

export interface NewsLive extends LiveRecord {
    title?: string | null
    summary?: string | null
    content?: string | null
}

/** A news item's working copy. Images in the markdown are the only files; moderators/admins are the only authors. */
export class NewsDraft extends DraftEntity<NewsPayload, NewsLive> {
    constructor(deps: DraftDeps) {
        super(NEWS_DRAFT_TYPE, deps)
    }

    protected emptyPayload(): NewsPayload {
        return {title: '', summary: '', content: ''}
    }

    protected fromLive(live: NewsLive): NewsPayload {
        return {title: live.title ?? '', summary: live.summary ?? '', content: live.content ?? ''}
    }

    protected override slugSource(payload: NewsPayload) {
        return {name: payload.title, fallback: 'news'}
    }

    protected toLiveInput(payload: NewsPayload, ctx: { live: NewsLive | null; userId: string | null }) {
        return {
            title: payload.title,
            // `null` clears a removed summary on update; `undefined` would keep the old one.
            summary: payload.summary || (ctx.live ? null : undefined),
            content: payload.content,
            owner: ctx.live?.owner ?? ctx.userId ?? undefined,
        }
    }

    protected override normalize(payload: NewsPayload): NewsPayload {
        return {title: payload.title.trim(), summary: payload.summary.trim(), content: payload.content.trim()}
    }

    protected override isBlank(payload: NewsPayload): boolean {
        return !payload.title.trim() && !payload.content.trim()
    }

    protected override collectAssetKeys(payload: NewsPayload): string[] {
        return extractImageKeysFromContent(payload.content, CDN_DOMAIN)
    }

    /** The live row needs a title (a required field). */
    protected override canCreateLive(payload: NewsPayload): boolean {
        return !!payload.title
    }

    /** What publishing requires: a title and the text. The summary is optional. */
    override publishSchema() {
        const required = this.deps.t('news.validationRequired')
        return z.object({
            title: z.string().trim().min(1, required),
            summary: z.string().trim(),
            content: z.string().trim().min(1, required),
        })
    }
}
