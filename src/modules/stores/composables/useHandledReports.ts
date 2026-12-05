import {ref} from 'vue'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {listAll} from '@/utils/listAll'
import type {StoreReportRecord} from './useStoreFeedback'

const AUTH = {authMode: 'userPool'} as const

/**
 * The reports a moderator already decided, newest decision first: who decided, when, and the note they left. The raw
 * `StoreReport` rows are readable by staff (the schema's auth rules), so this needs no operation of its own.
 */
export function useHandledReports() {
    const client = useData()
    const reports = ref<StoreReportRecord[]>([])
    const loading = ref(false)
    const failed = ref(false)

    async function load() {
        loading.value = true
        failed.value = false
        try {
            const result = await listAll<StoreReportRecord>(token => (client.models.StoreReport as any).list({
                filter: {status: {ne: 'open'}}, nextToken: token ?? undefined, ...AUTH,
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
