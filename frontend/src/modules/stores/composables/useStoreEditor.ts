import {computed, ref, watch, type Ref} from 'vue'
import {useDraftDeps} from '@/drafts/useDraftDeps'
import {useDraftActions} from '@/drafts/useDraftActions'
import {useDraftSession} from '@/drafts/useDraftSession'
import {StoreDraft} from '../drafts/StoreDraft'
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
        if (result === 'ready') applyPayload()
        return result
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

    return {entity, session, ...form, publishing, savingDraft, open, publish, saveDraft, unpublish, discardChanges}
}
