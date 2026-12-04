import {useData} from './useData'
import {captureHandledError} from '@/plugins/sentry'

type EntityType = 'Store' | 'Comment' | 'Tip' | 'NewsItem' | 'Profile' | 'UserGroup' | 'FeaturedCosplay'
type Action = 'create' | 'update' | 'delete' | 'soft_delete' | 'publish' | 'unpublish'

export interface AuditEntry {
    entityType: EntityType
    entityId: string
    entityLabel?: string | null
    action: Action
    field?: string | null
    oldValue?: string | null
    newValue?: string | null
}

export function useAuditLog() {
    const client = useData()

    async function log(entry: AuditEntry): Promise<void> {
        try {
            await (client as any).mutations.logAuditEvent(entry, {authMode: 'userPool'})
        } catch (err) {
            captureHandledError(err, {context: 'useAuditLog.log'})
            console.warn('[audit] log failed (non-fatal):', err)
        }
    }

    return {log}
}
