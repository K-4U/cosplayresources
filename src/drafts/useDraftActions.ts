import {ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {captureHandledError, trackEvent} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'
import {formatTime} from '@/utils/dateFormat'
import type {UnpublishOptions} from './DraftEntity'
import type {DraftSession} from './useDraftSession'

export interface DraftActionsOptions {
    session: DraftSession
    /** Fills the form from the entity again, after a discard changed the payload. */
    applyPayload: () => void
    /** Where a never-published item goes once it is discarded: it has no page of its own left. */
    listPath: string
    /** Prefix of the error context sent to Sentry, e.g. `useTipEditor`. */
    context: string
    /**
     * Runs the editor's vee-validate form (fed by the entity's `publishSchema`), flagging the fields that fail.
     * Resolves true when the draft may be published.
     */
    validate: () => Promise<boolean>
}

/**
 * The editor actions every draftable entity shares: "Save draft", Unpublish and Discard, with the same toasts, error
 * handling and navigation. The editors of tips and stores only add what is theirs (publishing, wizard, form fields).
 */
export function useDraftActions({session, applyPayload, listPath, context, validate}: DraftActionsOptions) {
    const {t} = useI18n()
    const toast = useToastStore()
    const router = useRouter()
    const entity = session.entity

    /** The explicit "Save draft" button is busy (autosave has its own status line). */
    const savingDraft = ref(false)

    /** Writes the draft now, autosave aside. `navigate` runs after a successful save (the edit pages go back). */
    async function saveDraft(options?: { navigate?: () => unknown }) {
        savingDraft.value = true
        try {
            trackEvent('draft_save_clicked', {entity: entity.type.entityType})
            if (!(await entity.saveDraft({explicit: true}))) throw entity.saveError.value ?? new Error('save failed')
            toast.success(t('drafts.saved.draftAt', {time: session.savedAtTime.value || formatTime(new Date())}))
            await options?.navigate?.()
        } catch (error) {
            captureHandledError(error, {context: `${context}.saveDraft`})
            toast.error(t('drafts.save.failed'))
        } finally {
            savingDraft.value = false
        }
    }

    /** Validates, then copies the draft onto the live item. `after` decides where to go (new item vs edit). */
    async function publish(after: (id: string, created: boolean) => unknown) {
        if (!(await validate())) {
            // Not a failure of the app, but worth knowing: which rules people trip over.
            trackEvent('publish_blocked', {entity: entity.type.entityType, fields: Object.keys(entity.validate(entity.payload.value)).sort().join(',')})
            return
        }
        try {
            const result = await entity.publish()
            if (!result.ok) return
            toast.success(t('drafts.publish.success'))
            await after(entity.entityId.value, result.created)
        } catch (error) {
            captureHandledError(error, {context: `${context}.publish`})
            toast.error(t('drafts.publish.failed'))
        }
    }

    /** Takes the live item offline; its comments, votes and favourites stay. `options`: the reason a moderator gives (stores only). */
    async function unpublish(options?: UnpublishOptions) {
        try {
            await entity.unpublish(options)
            toast.success(t('drafts.unpublished'))
        } catch (error) {
            captureHandledError(error, {context: `${context}.unpublish`})
            toast.error(t('drafts.unpublish.failed'))
        }
    }

    /** Throws the draft away: a published item returns to what visitors see, a never-published one is removed. */
    async function discardChanges() {
        const neverPublished = entity.neverPublished.value
        try {
            await entity.discard()
            toast.success(t('drafts.discarded'))
            if (neverPublished) await router.push(listPath)
            else applyPayload()
        } catch (error) {
            captureHandledError(error, {context: `${context}.discard`})
            toast.error(t('drafts.discard.failed'))
        }
    }

    return {savingDraft, saveDraft, publish, unpublish, discardChanges}
}

/**
 * A new item's add page: once autosave writes the draft for the first time, the address bar silently changes to the
 * edit page of that draft (no navigation), so a refresh reopens it instead of showing a blank add page.
 */
export function useDraftAddressSync(session: DraftSession, addPath: string, editPath: (id: string, slug?: string | null) => string) {
    const entity = session.entity
    watch(() => entity.hasDraftRow.value, (hasRow, hadRow) => {
        if (hasRow && !hadRow && window.location.pathname === addPath) {
            window.history.replaceState({}, '', editPath(entity.entityId.value, (entity.live.value as { slug?: string | null } | null)?.slug))
        }
    })
}
