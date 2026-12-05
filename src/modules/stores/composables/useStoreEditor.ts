import {computed, ref, watch, type Ref} from 'vue'
import {useDraftDeps} from '@/drafts/useDraftDeps'
import {useDraftActions} from '@/drafts/useDraftActions'
import {useDraftSession} from '@/drafts/useDraftSession'
import {StoreDraft} from '../drafts/StoreDraft'
import {openLocations, useLocationErrorText, useStoreLocations, type NewLocation} from './useStoreLocations'
import {STORE_FORM_DETAILS_STEP, useStoreForm} from './useStoreForm'

/**
 * The store editor's state. Persistence is a `StoreDraft` (autosave into a private Draft row, Publish copies it
 * onto the live store); this composable binds it to the form fields and the page's actions, for the add page
 * (a URL step, then the details) and the edit page alike.
 */
export function useStoreEditor(step: Ref<number> = ref(STORE_FORM_DETAILS_STEP)) {

    const entity = new StoreDraft(useDraftDeps())
    const form = useStoreForm(() => entity.publishSchema(), step)

    /** Nothing is saved while only the address is being looked up: the draft starts on the details step. */
    const session = useDraftSession(entity, {autosave: () => step.value === STORE_FORM_DETAILS_STEP})

    // The shops of the store. They are their own rows and are written at once, against the draft's id.
    const shops = useStoreLocations(() => entity.entityId.value)
    const locationErrorText = useLocationErrorText()
    const locationBusy = ref(false)
    const locationError = ref('')
    watch(shops.locations, rows => {
        entity.approvedLocationCount.value = openLocations(rows).length
    })

    let applying = false

    // Form edits flow into the draft; the draft's own autosave watcher takes it from there.
    watch(form.collectValues, values => {
        if (!applying && entity.phase.value === 'ready') entity.payload.value = values
    }, {deep: true, flush: 'sync'})

    function applyPayload() {
        applying = true
        try {
            form.loadValues(entity.payload.value)
        } finally {
            applying = false
        }
    }

    /** Opens a new store (`null`) or an existing one by id; the draft, when there is one, wins over the live store. */
    async function open(id: string | null) {
        const result = await entity.load(id)
        if (result === 'ready') {
            applyPayload()
            if (id) await shops.load()
        }
        return result
    }

    /** Adds a shop. A shop belongs to a store, so the first one saves the draft (the store needs a name for that). */
    async function addLocation(input: NewLocation): Promise<boolean> {
        locationError.value = ''
        locationBusy.value = true
        try {
            if (!(await session.flush()) || (!entity.hasDraftRow.value && !entity.live.value)) {
                locationError.value = locationErrorText({ok: false, error: 'FAILED'})
                return false
            }
            const outcome = await shops.add(input)
            if (!outcome.ok) locationError.value = locationErrorText(outcome)
            return outcome.ok
        } finally {
            locationBusy.value = false
        }
    }

    async function removeLocation(id: string) {
        locationError.value = ''
        if (!(await shops.remove(id))) locationError.value = locationErrorText({ok: false, error: 'FAILED'})
    }

    const publishing = computed(() => entity.busy.value === 'publish')

    // Save draft, Unpublish and Discard are shared with every other draftable editor.
    const {savingDraft, saveDraft, publish, unpublish, discardChanges} = useDraftActions({
        session,
        applyPayload,
        listPath: '/stores',
        context: 'useStoreEditor',
        validate: async () => (await form.validate()).valid,
    })

    return {entity, session, ...form, shops, locationBusy, locationError, addLocation, removeLocation, publishing, savingDraft, open, publish, saveDraft, unpublish, discardChanges}
}
