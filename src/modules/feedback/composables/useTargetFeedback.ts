import {computed, ref, toValue, watch, type MaybeRefOrGetter} from 'vue'
import {useData} from '@/composables/useData'
import {captureHandledError, trackEvent} from '@/plugins/sentry'
import {listAll} from '@/utils/listAll'
import {useAuth} from '@/modules/users/composables/useAuth'
import {parseFeedbackValue, type SuggestionValue} from '../core'
import {FEEDBACK_AUTH, feedbackOutcomeOf, type FeedbackError, type FeedbackOutcome} from '../feedbackOutcome'
import {getFeedbackTarget} from '../registry'
import {isModuleEnabled} from '@/modules'
import type {FeedbackItem, ReportDecision, ReportRecord, SuggestionRecord} from '../types'

export type {FeedbackItem, ReportRecord, SuggestionRecord}
export {feedbackOutcomeOf, parseFeedbackValue, type FeedbackError, type FeedbackOutcome}

const AUTH = FEEDBACK_AUTH

export interface TargetFeedbackOptions {
    /** The target's owner or a moderator: they also load the open items of this target and may decide them. */
    canDecide: MaybeRefOrGetter<boolean>
    /** The target changed (a suggestion went live, it closed or reopened, it went offline): read it again. */
    onChanged?: () => unknown
}

/**
 * Reports and suggested edits on ONE target of a module: what the signed-in person sent (with the answer), what is
 * waiting for the owner or a moderator, and the actions. Every write is a mutation of the `feedback` Lambda, which decides
 * what the caller may do. Design: brainstorms/2026-12-05-generic-feedback-design.md.
 */
export function useTargetFeedback(module: string, targetId: MaybeRefOrGetter<string | null | undefined>, options: TargetFeedbackOptions) {
    const client = useData()
    const {user} = useAuth()
    const target = getFeedbackTarget(module)
    const only = {filter: {targetModule: {eq: module}}}

    const reports = ref<ReportRecord[]>([])
    const suggestions = ref<SuggestionRecord[]>([])
    const open = ref<FeedbackItem[]>([])
    const loading = ref(false)
    const loadFailed = ref(false)
    let loadRevision = 0

    /** Only the person's own rows: a moderator's raw list holds everybody's. */
    const enabled = computed(() => isModuleEnabled('Feedback') && isModuleEnabled(module))
    const myReports = computed(() => enabled.value ? reports.value.filter(row => row.owner === user.value?.userId) : [])
    const mySuggestions = computed(() => enabled.value ? suggestions.value.filter(row => row.owner === user.value?.userId) : [])
    const waitingCount = computed(() => enabled.value ? open.value.length : 0)

    async function load() {
        const revision = ++loadRevision
        const id = toValue(targetId)
        if (!enabled.value || !id || !user.value) {
            reports.value = []
            suggestions.value = []
            open.value = []
            return
        }
        loading.value = true
        loadFailed.value = false
        try {
            const [own, own2, items] = await Promise.all([
                listAll<ReportRecord>(token => (client.models.Report as any).listReportByTargetId({targetId: id}, {...only, nextToken: token ?? undefined, ...AUTH})),
                listAll<SuggestionRecord>(token => (client.models.Suggestion as any).listSuggestionByTargetId({targetId: id}, {...only, nextToken: token ?? undefined, ...AUTH})),
                toValue(options.canDecide) ? client.queries.targetFeedback({targetModule: module, targetId: id}, AUTH) : Promise.resolve(null),
            ])
            if (revision !== loadRevision || !enabled.value) return
            reports.value = own.items
            suggestions.value = own2.items
            open.value = (items?.data ?? []) as FeedbackItem[]
            loadFailed.value = own.errors.length > 0 || own2.errors.length > 0 || Boolean(items?.errors?.length)
        } catch (error) {
            if (revision === loadRevision) loadFailed.value = true
            captureHandledError(error, {context: 'useTargetFeedback.load'})
        } finally {
            if (revision === loadRevision) loading.value = false
        }
    }

    watch(enabled, active => {
        if (active) void load()
        else {
            loadRevision++
            reports.value = []
            suggestions.value = []
            open.value = []
            loading.value = false
        }
    })

    /**
     * Runs one mutation of the Lambda and turns its answer into an outcome. An accepted one (or a late "somebody else
     * already decided") reads the lists again; `changesTarget` also tells the page the target itself changed.
     */
    async function mutate(run: () => Promise<any>, track: (outcome: FeedbackOutcome) => void, changesTarget = false) {
        const outcome = feedbackOutcomeOf(await run())
        track(outcome)
        if (outcome.ok || outcome.error === 'ALREADY_DECIDED') {
            await load()
            if (outcome.ok && changesTarget) await options.onChanged?.()
        }
        return outcome
    }

    const label = (outcome: FeedbackOutcome) => outcome.ok ? 'sent' : outcome.error.toLowerCase()
    const failed = () => Promise.resolve<FeedbackOutcome>({ok: false, error: 'FAILED'})

    /** Report the target: one of the module's reasons (a reason that points at another target or a part of this one names which) and a note. */
    function report(reason: string, note?: string, relatedTargetId?: string, subTargetId?: string) {
        const id = toValue(targetId)
        if (!id) return failed()
        return mutate(
            () => client.mutations.reportTarget({targetModule: module, targetId: id, reason, note: note?.trim() || undefined, relatedTargetId, subTargetId}, AUTH),
            outcome => trackEvent(`${target.eventPrefix}_reported`, {reason, outcome: label(outcome)}),
        )
    }

    /** Suggest the new value of ONE field (a JSON string on the wire). */
    function suggest(field: string, value: SuggestionValue, note?: string) {
        const id = toValue(targetId)
        if (!id) return failed()
        return mutate(
            () => client.mutations.suggestEdit({targetModule: module, targetId: id, field, proposedValue: JSON.stringify(value), note: note?.trim() || undefined}, AUTH),
            outcome => trackEvent(`${target.eventPrefix}_edit_suggested`, {field, outcome: label(outcome)}),
        )
    }

    /** Confirm or dismiss a report. A confirmation carries the module's `action` (and its `text`) when it asks for one. */
    function decideReport(id: string, {decision, note, action, text}: ReportDecision, kind?: string) {
        return mutate(
            () => client.mutations.decideReport({id, decision, note: note?.trim() || undefined, action, text}, AUTH),
            outcome => trackEvent(`${target.eventPrefix}_feedback_decided`, {kind: 'report', reason: kind ?? 'unknown', decision, outcome: label(outcome)}),
            decision === 'confirm',
        )
    }

    function decideSuggestion(id: string, decision: 'accept' | 'decline', declineReason?: string, field?: string) {
        return mutate(
            () => client.mutations.decideSuggestion({id, decision, declineReason}, AUTH),
            outcome => trackEvent(`${target.eventPrefix}_feedback_decided`, {kind: 'suggestion', reason: field ?? 'unknown', decision, outcome: label(outcome)}),
            decision === 'accept',
        )
    }

    /** The author clears their own report or suggestion from the page. */
    async function dismiss(kind: 'report' | 'suggestion', id: string): Promise<boolean> {
        const result = await client.mutations.dismissFeedback({id, kind}, AUTH)
        const ok = !result.errors?.length && result.data === true
        if (ok) await load()
        return ok
    }

    return {
        module, target, targetId, reports, suggestions, myReports, mySuggestions, open, waitingCount, loading, loadFailed,
        load, mutate, report, suggest, decideReport, decideSuggestion, dismiss,
    }
}

/** Everything `useTargetFeedback` hands out: the detail page owns one, its cards and dialogs read from it. */
export type TargetFeedback = ReturnType<typeof useTargetFeedback>
