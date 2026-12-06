import {onMounted, ref, type Ref} from 'vue'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import type {DashboardMetrics, StorageMetrics} from '../types'

/** AppSync wraps the Lambda's JSON string once more, so the value can arrive double-encoded: unwrap until it is an object. */
function parseJson(value: unknown): unknown {
    let result = value
    for (let i = 0; i < 3 && typeof result === 'string'; i++) {
        try {
            result = JSON.parse(result)
        } catch {
            return null
        }
    }
    return result
}

/** The two admin queries answer with a JSON string (`a.json()`). */
function useMetricsQuery<T>(name: 'adminMetrics' | 'storageMetrics') {
    const client = useData()
    const metrics = ref<T | null>(null) as Ref<T | null>
    const loading = ref(false)
    const failed = ref(false)

    async function load() {
        loading.value = true
        failed.value = false
        try {
            const response = await client.queries[name]({authMode: 'userPool'})
            const parsed = parseJson(response.data)
            if (response.errors?.length || !parsed || typeof parsed !== 'object') {
                failed.value = true
                return
            }
            metrics.value = parsed as T
        } catch (error) {
            failed.value = true
            captureHandledError(error, {context: `useMetricsQuery.${name}`})
        } finally {
            loading.value = false
        }
    }

    onMounted(load)
    return {metrics, loading, failed, load}
}

export const useDashboardMetrics = () => useMetricsQuery<DashboardMetrics>('adminMetrics')
export const useStorageMetrics = () => useMetricsQuery<StorageMetrics>('storageMetrics')
