import {ref} from 'vue'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {listAll} from '@/utils/listAll'
import type {ReportRecord} from '../types'
import {REPORT_STATUSES} from '../core'

const DECIDED_STATUSES = REPORT_STATUSES.filter(status => status !== 'open')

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
            // "Not open" is not a key condition: one status-index query per decided status.
            const results = await Promise.all(DECIDED_STATUSES.map(status => listAll<ReportRecord>(token => (client.models.Report as any).listReportByStatus(
                {status},
                {filter: module ? {targetModule: {eq: module}} : undefined, nextToken: token ?? undefined},
            ))))
            reports.value = results.flatMap(result => result.items).sort((a, b) => (b.decidedAt ?? b.updatedAt ?? '').localeCompare(a.decidedAt ?? a.updatedAt ?? ''))
            failed.value = results.some(result => result.errors.length > 0)
        } catch (error) {
            failed.value = true
            captureHandledError(error, {context: 'useHandledReports.load'})
        } finally {
            loading.value = false
        }
    }

    return {reports, loading, failed, load}
}
