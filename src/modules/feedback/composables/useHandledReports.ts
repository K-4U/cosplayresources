import {ref} from 'vue'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {listAll} from '@/utils/listAll'
import {FEEDBACK_AUTH} from '../feedbackOutcome'
import type {ReportRecord} from '../types'

/**
 * The reports of ONE module (all modules when none is named) that a moderator already decided, newest decision first: who decided, when, and the note
 * they left. The raw `Report` rows are readable by staff (the schema's auth rules), so this needs no operation of its own.
 */
export function useHandledReports(module?: string) {
    const client = useData()
    const reports = ref<ReportRecord[]>([])
    const loading = ref(false)
    const failed = ref(false)

    async function load() {
        loading.value = true
        failed.value = false
        try {
            const result = await listAll<ReportRecord>(token => (client.models.Report as any).list({
                filter: module ? {and: [{targetModule: {eq: module}}, {status: {ne: 'open'}}]} : {status: {ne: 'open'}}, nextToken: token ?? undefined, ...FEEDBACK_AUTH,
            }))
            reports.value = result.items.sort((a, b) => (b.decidedAt ?? b.updatedAt ?? '').localeCompare(a.decidedAt ?? a.updatedAt ?? ''))
            failed.value = result.errors.length > 0
        } catch (error) {
            failed.value = true
            captureHandledError(error, {context: 'useHandledReports.load'})
        } finally {
            loading.value = false
        }
    }

    return {reports, loading, failed, load}
}
