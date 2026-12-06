import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import {captureHandledError} from '@/plugins/sentry'
import type {MetricEntityType} from '../types'

/**
 * Counts one open of a published detail page. Fire and forget: nothing waits for it and a failure never reaches the visitor.
 * The Lambda ignores staff and unpublished items, so callers only skip drafts previews.
 */
export function useRecordItemView() {
    const client = useData()
    const {user} = useAuth()

    return function recordItemView(entityType: MetricEntityType, entityId: string) {
        client.mutations
            .recordItemView({entityType, entityId}, {authMode: user.value ? 'userPool' : 'apiKey'})
            .catch(error => captureHandledError(error, {context: 'useRecordItemView'}))
    }
}
