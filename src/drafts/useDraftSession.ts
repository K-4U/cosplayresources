import {computed, onBeforeUnmount, onMounted, ref, toValue, watch, type MaybeRefOrGetter} from 'vue'
import {onBeforeRouteLeave} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {trackEvent} from '@/plugins/sentry'
import {formatTime} from '@/utils/dateFormat'
import type {DraftEntity} from './DraftEntity'

export interface DraftSessionOptions {
    /** Autosave only runs while this is true (e.g. after the add-tip wizard). Default: always. */
    autosave?: MaybeRefOrGetter<boolean>
    delayMs?: number
}

/** Which dialog the leave guard shows: unpublished changes (3-way) or a save that failed (2-way). */
export type DraftLeaveDialog = 'closed' | 'changes' | 'failed'
export type DraftLeaveChoice = 'keep' | 'stay' | 'discard'

/**
 * Vue side of a DraftEntity: debounced autosave, flushing before leaving or hiding the tab, the leave guard and
 * the status line. All of it works for any entity, so editors only create the session.
 */
export function useDraftSession(entity: DraftEntity<any, any>, options: DraftSessionOptions = {}) {
    const {t, locale} = useI18n()
    const delayMs = options.delayMs ?? 3000
    const autosaveOn = () => toValue(options.autosave) ?? true

    let timer: ReturnType<typeof setTimeout> | null = null
    const leaveDialog = ref<DraftLeaveDialog>('closed')
    let resolveLeave: ((allowed: boolean) => void) | null = null

    function clearTimer() {
        if (timer) clearTimeout(timer)
        timer = null
    }

    /** Writes the draft now when autosave is on. Resolves false when a save failed. */
    async function flush(): Promise<boolean> {
        clearTimer()
        // A change made while a save was in flight leaves the entity dirty: keep writing until it is not.
        while (autosaveOn() && entity.isDirty.value) {
            if (!(await entity.saveDraft())) return false
        }
        return entity.saveState.value !== 'error'
    }

    function schedule() {
        clearTimer()
        timer = setTimeout(() => void flush(), delayMs)
    }

    // One watcher covers every edit; "opening" is never a change because the baseline is set on load.
    watch([entity.snapshot, autosaveOn], () => {
        if (autosaveOn() && entity.isDirty.value) schedule()
    })

    /** Retry after a failed save. */
    const retry = () => flush()

    // --- leaving -----------------------------------------------------------------------------------------------
    onBeforeRouteLeave(async () => {
        if (!(await flush())) return ask('failed')
        if (entity.hasUnpublishedChanges.value) return ask('changes')
        return true
    })

    function ask(kind: Exclude<DraftLeaveDialog, 'closed'>) {
        leaveDialog.value = kind
        return new Promise<boolean>(resolve => {
            resolveLeave = resolve
        })
    }

    /** Resolves the leave dialog: keep the draft and leave, keep editing, or discard the changes and leave. */
    async function choose(choice: DraftLeaveChoice) {
        trackEvent('draft_leave_choice', {entity: entity.type.entityType, dialog: leaveDialog.value, choice})
        const resolve = resolveLeave
        resolveLeave = null
        leaveDialog.value = 'closed'
        if (!resolve) return
        if (choice === 'discard') {
            try {
                await entity.discard()
                resolve(true)
            } catch {
                resolve(false)
            }
            return
        }
        // On a failed save "keep" means "leave anyway": the changes in this tab are lost, which the dialog says.
        resolve(choice === 'keep')
    }

    // --- closing / hiding the tab ------------------------------------------------------------------------------
    /** Only while something is not yet persisted: no "leave site?" prompt for a clean or fully saved draft. */
    const hasUnsavedWork = () => entity.isDirty.value || entity.saveState.value === 'saving' || entity.saveState.value === 'error'

    function onBeforeUnload(event: BeforeUnloadEvent) {
        if (!hasUnsavedWork()) return
        event.preventDefault()
        event.returnValue = ''
    }

    function onHidden() {
        if (document.visibilityState === 'hidden') void flush()
    }

    function onPageHide() {
        void flush()
    }

    onMounted(() => {
        window.addEventListener('beforeunload', onBeforeUnload)
        window.addEventListener('pagehide', onPageHide)
        document.addEventListener('visibilitychange', onHidden)
    })
    onBeforeUnmount(() => {
        clearTimer()
        window.removeEventListener('beforeunload', onBeforeUnload)
        window.removeEventListener('pagehide', onPageHide)
        document.removeEventListener('visibilitychange', onHidden)
        resolveLeave?.(false)
    })

    // --- status line -------------------------------------------------------------------------------------------
    const savedAtTime = computed(() => formatTime(entity.lastSavedAt.value, locale.value))

    const status = computed(() => {
        if (entity.busy.value === 'publish' || entity.saveState.value === 'saving') {
            return {icon: 'mdi:content-save-outline', color: 'primary', text: t('drafts.saving')}
        }
        if (entity.saveState.value === 'error') {
            return {icon: 'mdi:alert-circle-outline', color: 'error', text: t('drafts.save.failed')}
        }
        if (savedAtTime.value && !entity.isDirty.value) {
            const key = entity.isPublished.value ? 'drafts.saved.changesAt' : 'drafts.saved.draftAt'
            return {icon: 'mdi:check-circle-outline', color: 'success', text: t(key, {time: savedAtTime.value})}
        }
        if (entity.hasUnpublishedChanges.value) {
            return {icon: 'mdi:pencil-circle-outline', color: 'warning', text: t('drafts.hasChanges')}
        }
        return entity.isPublished.value
            ? {icon: 'mdi:check-circle-outline', color: 'medium-emphasis', text: t('drafts.published')}
            : {icon: 'mdi:clock-outline', color: 'medium-emphasis', text: t('drafts.draft')}
    })

    return {entity, status, savedAtTime, leaveDialog, choose, flush, retry}
}

export type DraftSession = ReturnType<typeof useDraftSession>
