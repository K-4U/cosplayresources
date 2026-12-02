import type {DraftType} from '@/drafts/types'

/** The editable fields of a news item. `published` is not one of them: publishing is what the draft system does. */
export interface NewsPayload {
    title: string
    summary: string
    content: string
}

/** Light descriptor (registered on `NewsModule`); the class itself is only loaded by the editors. */
export const NEWS_DRAFT_TYPE: DraftType<NewsPayload> = {
    entityType: 'NewsItem',
    // The CASL subject is the module key, not the model name.
    subject: 'News',
    icon: 'mdi:newspaper-variant',
    labelKey: 'common.news',
    itemKey: 'drafts.item.news',
    editPath: id => `/admin/news/${id}`,
    viewPath: id => `/news/${id}`,
    titleOf: payload => payload.title,
    createEntity: async deps => new (await import('./NewsDraft')).NewsDraft(deps),
}
