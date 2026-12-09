import {computed, nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {
    featuredEntryName,
    featuredNotShown,
    getFeaturedEntryState,
    featuredOnHome,
    isFeaturedAwaitingServer,
    nextFeaturedSortOrder,
} from '@/modules/featured/adminState'
import {startFeaturedPolling, useFeaturedAdmin} from '@/modules/featured/composables/useFeaturedAdmin'
import type {FeaturedCosplayRecord} from '@/modules/featured/types'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

const REORDER_DEBOUNCE_MS = 500

/**
 * State and actions of the featured admin list: live entries, optimistic visibility switches, debounced and
 * serialised reordering (rolled back on failure) and the delete dialog flow.
 */
export function useFeaturedList() {
    const {t} = useI18n()
    const toast = useToastStore()
    const admin = useFeaturedAdmin()

    const entries = ref<FeaturedCosplayRecord[]>([])
    const loading = ref(true)
    const loadFailed = ref(false)
    /** Text for the single polite live region. */
    const announcement = ref('')

    const onHome = computed(() => featuredOnHome(entries.value))
    const notShown = computed(() => featuredNotShown(entries.value))

    // --- Live data -----------------------------------------------------------------------------------------
    // Optimistic order (id -> sortOrder) applied on top of every incoming snapshot until all writes are done.
    let optimistic: Map<string, number> | null = null
    // Server values (id -> sortOrder) the optimistic change started from; restored on failure.
    let committed: Map<string, number> | null = null
    let version = 0
    let flushTimer: ReturnType<typeof setTimeout> | undefined
    let writeChain: Promise<void> = Promise.resolve()

    // Deleted by the cleanup Lambda (no subscription event), so later snapshots must not bring them back.
    const removedIds = new Set<string>()

    function applySnapshot(snapshot: FeaturedCosplayRecord[]) {
        const overrides = optimistic
        const items = snapshot.filter(item => !removedIds.has(item.id))
        entries.value = overrides
            ? items.map(item => overrides.has(item.id) ? {...item, sortOrder: overrides.get(item.id)!} : item)
            : items
    }

    let stopObserving: (() => void) | null = null
    let stopPolling: (() => void) | null = null

    function startObserving() {
        loading.value = true
        loadFailed.value = false
        stopObserving?.()
        stopObserving = admin.observeEntries(
            (items, isSynced) => {
                applySnapshot(items)
                loading.value = !isSynced && items.length === 0
            },
            (error) => {
                loading.value = false
                loadFailed.value = true
                admin.reportError(error, 'FeaturedList.observe', t('featured.admin.loadFailed'))
            },
        )
    }

    onMounted(() => {
        startObserving()
        stopPolling = startFeaturedPolling(
            () => entries.value.some(entry => isFeaturedAwaitingServer(entry)),
            async () => applySnapshot(await admin.listEntries()),
        )
    })

    onBeforeUnmount(() => {
        stopObserving?.()
        stopPolling?.()
        if (flushTimer) {
            clearTimeout(flushTimer)
            scheduleFlush()
        }
    })

    // --- Status changes found by polling -------------------------------------------------------------------
    // The resize Lambda flips an entry from processing to ready/failed without any user action: say so politely, once.
    let lastPending = new Map<string, string>()
    watch(entries, (items) => {
        const next = new Map<string, string>()
        for (const entry of items) {
            const state = getFeaturedEntryState(entry)
            const kind = state.pending === 'tooLong' ? 'processing' : state.pending
            next.set(entry.id, kind)
            if (lastPending.get(entry.id) !== 'processing') continue
            const name = featuredEntryName(entry, t('featured.admin.untitled'))
            if (kind === 'none' && state.hasPhoto) announcement.value = t('featured.admin.announce.ready', {name})
            else if (kind === 'failed') {
                announcement.value = t('featured.admin.announce.failed', {name, reason: t(`featured.admin.reasons.${state.reason ?? 'error'}`)})
            }
        }
        lastPending = next
    })

    // --- Visibility ----------------------------------------------------------------------------------------
    function replaceEntry(next: FeaturedCosplayRecord) {
        entries.value = entries.value.map(entry => entry.id === next.id ? next : entry)
    }

    async function focusSwitch(id: string) {
        await nextTick()
        document.getElementById(`featured-switch-${id}`)?.focus()
    }

    /** Switches an entry on (appended to the end) or off; optimistic, restored on failure. */
    async function setActive(entry: FeaturedCosplayRecord, active: boolean): Promise<boolean> {
        const sortOrder = active ? nextFeaturedSortOrder(entries.value) : entry.sortOrder
        // The entries the list already holds are enough to compute the next sortOrder (no re-list).
        const known = entries.value
        replaceEntry({...entry, active, sortOrder})
        void focusSwitch(entry.id)
        try {
            replaceEntry(await admin.setActive(entry, active, known))
            announcement.value = active
                ? t('featured.admin.visibility.shown', {position: onHome.value.findIndex(e => e.id === entry.id) + 1, total: onHome.value.length})
                : t('featured.admin.visibility.switchedOff')
            return true
        } catch (error) {
            replaceEntry(entry)
            admin.reportError(error, 'FeaturedList.setActive', t('featured.admin.toasts.visibility.failed'))
            return false
        }
    }

    // --- Reordering ----------------------------------------------------------------------------------------
    async function flush() {
        if (!optimistic || !committed) return
        const target = new Map(optimistic)
        const base = committed
        const startedVersion = version
        const updates = [...target]
            .filter(([id, sortOrder]) => base.get(id) !== sortOrder)
            .map(([id, sortOrder]) => ({id, sortOrder}))
        try {
            await admin.writeSortOrders(updates)
            target.forEach((sortOrder, id) => base.set(id, sortOrder))
            if (version === startedVersion) {
                optimistic = null
                committed = null
            }
        } catch (error) {
            const restore = committed
            optimistic = null
            committed = null
            version += 1
            clearTimeout(flushTimer)
            flushTimer = undefined
            if (restore) {
                entries.value = entries.value.map(entry => restore.has(entry.id) ? {...entry, sortOrder: restore.get(entry.id)!} : entry)
            }
            admin.reportError(error, 'FeaturedList.reorder', t('featured.admin.toasts.reorderFailed'))
            // Some writes may have gone through before the failure: reconcile with the server in the background.
            admin.listEntries().then(applySnapshot).catch(error => captureHandledError(error, {context: 'FeaturedList.reconcile'}))
        }
    }

    function scheduleFlush() {
        flushTimer = undefined
        writeChain = writeChain.then(flush)
    }

    /** Applies the new order of the "On the home page" list immediately and writes it debounced. */
    function applyOrder(ids: string[]) {
        if (!optimistic || !committed) {
            committed = new Map(onHome.value.map(entry => [entry.id, entry.sortOrder]))
            optimistic = new Map()
        }
        const overrides = optimistic
        ids.forEach((id, index) => overrides.set(id, index))
        entries.value = entries.value.map(entry => overrides.has(entry.id) ? {...entry, sortOrder: overrides.get(entry.id)!} : entry)
        version += 1
        clearTimeout(flushTimer)
        flushTimer = setTimeout(scheduleFlush, REORDER_DEBOUNCE_MS)
    }

    async function focusMoveButton(id: string, preferred: 'up' | 'down') {
        await nextTick()
        const other = preferred === 'up' ? 'down' : 'up'
        const button = document.getElementById(`featured-move-${preferred}-${id}`) as HTMLButtonElement | null
        const fallback = document.getElementById(`featured-move-${other}-${id}`) as HTMLButtonElement | null
        ;(button && !button.disabled ? button : fallback)?.focus()
    }

    /** Moves an entry of the "On the home page" list to `targetIndex` (0-based). */
    function reorder(id: string, targetIndex: number): boolean {
        const ids = onHome.value.map(entry => entry.id)
        const from = ids.indexOf(id)
        if (from < 0 || targetIndex < 0 || targetIndex >= ids.length || from === targetIndex) return false
        ids.splice(targetIndex, 0, ...ids.splice(from, 1))
        applyOrder(ids)
        announcement.value = t('featured.admin.reorder.moved', {position: targetIndex + 1, total: ids.length})
        return true
    }

    function move(entry: FeaturedCosplayRecord, direction: 'up' | 'down') {
        const index = onHome.value.findIndex(candidate => candidate.id === entry.id)
        if (reorder(entry.id, index + (direction === 'up' ? -1 : 1))) void focusMoveButton(entry.id, direction)
    }

    // --- Delete dialog -------------------------------------------------------------------------------------
    const deleteTarget = ref<FeaturedCosplayRecord | null>(null)
    const deleteDialogOpen = ref(false)
    const deleting = ref(false)
    const deleteError = ref('')

    function askDelete(entry: FeaturedCosplayRecord) {
        deleteTarget.value = entry
        deleteError.value = ''
        deleteDialogOpen.value = true
    }

    function closeDelete() {
        if (!deleting.value) deleteDialogOpen.value = false
    }

    /** Permanently removes the entry; the dialog stays open and shows the failure if it did not work. Returns success. */
    async function confirmDelete(): Promise<boolean> {
        const entry = deleteTarget.value
        if (!entry) return false
        deleting.value = true
        deleteError.value = ''
        try {
            await admin.removeEntry(entry)
            removedIds.add(entry.id)
            entries.value = entries.value.filter(candidate => candidate.id !== entry.id)
            deleteDialogOpen.value = false
            toast.success(t('featured.admin.toasts.deleted'))
            return true
        } catch (error) {
            deleteError.value = t('featured.admin.delete.failed')
            admin.reportError(error, 'FeaturedList.delete', t('featured.admin.toasts.deleteFailed'))
            return false
        } finally {
            deleting.value = false
        }
    }

    /** Switches the entry off instead of deleting it and closes the dialog. Returns success. */
    async function deactivateInstead(): Promise<boolean> {
        const entry = deleteTarget.value
        if (!entry) return false
        deleting.value = true
        try {
            if (await setActive(entry, false)) {
                deleteDialogOpen.value = false
                return true
            }
            deleteError.value = t('featured.admin.toasts.visibility.failed')
            return false
        } finally {
            deleting.value = false
        }
    }

    return {
        entries,
        onHome,
        notShown,
        loading,
        loadFailed,
        announcement,
        retryLoad: startObserving,
        setActive,
        reorder,
        move,
        deleteTarget,
        deleteDialogOpen,
        deleting,
        deleteError,
        askDelete,
        closeDelete,
        confirmDelete,
        deactivateInstead,
    }
}
