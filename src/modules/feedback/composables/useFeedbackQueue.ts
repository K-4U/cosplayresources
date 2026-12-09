import {computed, ref, shallowReactive, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {captureHandledError} from '@/plugins/sentry'
import type {FeedbackOutcome} from '../feedbackOutcome'
import {getFeedbackTargets} from '../registry'
import type {FeedbackItem, FeedbackQueueData, RegisteredFeedbackTarget, ReportDecision} from '../types'
import {useReviewFeed} from './useReviewFeed'

/** The icons of the two kinds every target has (full literals, so the icon generator finds them). */
const REPORT_ICON = 'mdi:flag-outline'
const SUGGESTION_ICON = 'mdi:pencil-outline'

/** One filter chip: a kind of row of one module ("Store reports", "Suggested edits"). */
export interface QueueKind {
    /** `<module>/<report | suggestion>`. */
    id: string
    module: string
    label: string
    plural: string
    icon: string
}

/** One row of the mixed list: what kind it is, which module, when it was filed, and the row itself. */
export interface QueueEntry {
    type: 'report' | 'suggestion'
    key: string
    kind: string
    module: string
    id: string
    createdAt: string
    item: FeedbackItem
}

/**
 * The moderators' ONE queue: the open reports and suggested edits of every module that registered a target, oldest first,
 * narrowed by module and by kind. Reads and decisions go through `useReviewFeed` (the `feedback` Lambda).
 */
export function useFeedbackQueue(targets?: readonly RegisteredFeedbackTarget[]) {
    const {t, te} = useI18n()
    const data = ref(new Map<string, FeedbackQueueData>())
    const loading = ref(false)
    const failed = ref(false)
    /** The kinds / modules the list is narrowed to; empty shows everything. */
    const kinds = ref<string[]>([])
    const modules = ref<string[]>([])

    // A decision (or a late "somebody else decided") reads the whole queue again: the entities may have changed too.
    const activeTargets = computed(() => {
        const enabled = getFeedbackTargets()
        return targets ? targets.filter(target => enabled.some(entry => entry.module === target.module)) : enabled
    })
    const feeds = shallowReactive(new Map<string, ReturnType<typeof useReviewFeed>>())
    function feedFor(module: string) {
        let feed = feeds.get(module)
        if (!feed) {
            feed = useReviewFeed(module, {reload: () => load()})
            feeds.set(module, feed)
        }
        return feed
    }

    const targetOf = (module: string) => activeTargets.value.find(target => target.module === module)!
    const wordOf = (target: RegisteredFeedbackTarget, key: string) => {
        const own = `${target.textKey}.feedback.${key}`
        return t(te(own) ? own : `feedback.${key}`)
    }

    const kindList = computed<QueueKind[]>(() => activeTargets.value.flatMap(target => [
        {id: `${target.module}/report`, module: target.module, label: wordOf(target, 'review.kinds.report'), plural: wordOf(target, 'review.kindsPlural.report'), icon: REPORT_ICON},
        ...(Object.keys(target.fields).length ? [{id: `${target.module}/suggestion`, module: target.module, label: wordOf(target, 'review.kinds.suggestion'), plural: wordOf(target, 'review.kindsPlural.suggestion'), icon: SUGGESTION_ICON}] : []),
    ]))
    const moduleList = computed(() => activeTargets.value.map(target => ({id: target.module, label: wordOf(target, 'review.module.label')})))

    const entries = computed<QueueEntry[]>(() => activeTargets.value.flatMap(target => [
        ...(feeds.get(target.module)?.items.value ?? []).map((item): QueueEntry => ({
            type: item.kind === 'report' ? 'report' : 'suggestion', key: `${target.module}/${item.kind}/${item.id}`,
            kind: `${target.module}/${item.kind === 'report' ? 'report' : 'suggestion'}`, module: target.module, id: item.id, createdAt: item.createdAt ?? '', item,
        })),
    ]).sort((a, b) => a.createdAt.localeCompare(b.createdAt)))

    const visible = computed(() => entries.value.filter(entry =>
        (!kinds.value.length || kinds.value.includes(entry.kind)) && (!modules.value.length || modules.value.includes(entry.module))))
    const countOf = (kind: string) => entries.value.filter(entry => entry.kind === kind).length
    const countOfModule = (module: string) => entries.value.filter(entry => entry.module === module).length
    /** Everything waiting: the one number on the admin card. */
    const pendingCount = computed(() => entries.value.length)

    /** The module's entities by id (the names), and what its rows need next to them. */
    const entitiesOf = (module: string) => data.value.get(module)?.entities ?? new Map<string, any>()
    const contextOf = (module: string) => data.value.get(module)?.context

    async function load() {
        loading.value = true
        failed.value = false
        try {
            const nextData = new Map<string, FeedbackQueueData>()
            await Promise.all(activeTargets.value.map(async target => {
                const shared = await target.queue.load()
                nextData.set(target.module, shared)
                await feedFor(target.module).load()
            }))
            data.value = nextData
            failed.value = activeTargets.value.some(target => feeds.get(target.module)?.failed.value)
        } catch (error) {
            failed.value = true
            captureHandledError(error, {context: 'useFeedbackQueue.load'})
        } finally {
            loading.value = false
        }
    }

    const decideReport = (module: string, id: string, decision: ReportDecision): Promise<FeedbackOutcome> =>
        feedFor(module).decideReport(id, decision)

    const decideSuggestion = (module: string, id: string, decision: 'accept' | 'decline', declineReason?: string): Promise<FeedbackOutcome> =>
        feedFor(module).decideSuggestion(id, decision, declineReason)

    watch(() => activeTargets.value.map(target => target.module).join('|'), () => { void load() })

    return {
        entries, visible, kinds, modules, kindList, moduleList, loading, failed, pendingCount, countOf, countOfModule,
        entitiesOf, contextOf, targetOf, load, decideReport, decideSuggestion,
    }
}
