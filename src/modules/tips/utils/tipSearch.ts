import type {TipListRecord} from '@/modules/tips/composables/useTipList'
import {matchesSearch} from '@/utils/textSearch'

/** Matches a tip's title, content and tag names against the search query. */
export function tipMatchesSearch(tip: TipListRecord, query: string, tagNames: string[] = []): boolean {
    return matchesSearch(query, [tip.title, tip.content, ...tagNames])
}
