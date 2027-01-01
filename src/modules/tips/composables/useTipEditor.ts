import {computed, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useForm} from 'vee-validate'
import {useDraftDeps} from '@/drafts/useDraftDeps'
import {useDraftActions} from '@/drafts/useDraftActions'
import {useDraftSession} from '@/drafts/useDraftSession'
import {tipImageKey} from '@amplify/modules/generic/shared/member-keys'
import {useDraftImageUpload} from '@/drafts/useDraftImageUpload'
import {validateOnceFlagged} from '@/utils/formValidation'
import {TipDraft} from '../drafts/TipDraft'
import {useTipTagCategories} from './useTipTagCategories'
import type {TipPayload} from '../drafts/tipDraftType'
import {budgetImpactEditorOptions, timeRequiredEditorOptions} from '../utils/options'

export type SaveAction = 'draft' | 'publish' | null

/** The fields publishing requires; everything else may stay empty, and drafts may be saved with any of it missing. */
interface PublishFields {
    title: string
    content: string
    skillLevel: number | null
    safetyWarnings: string[]
}

/** Messages of the publish rules a "Publish" attempt flagged, per field. */
export type TipEditorErrors = Partial<Record<keyof PublishFields | 'tagIds', string>>


/**
 * The tip editor's state. Persistence is a `TipDraft` (autosave into a private Draft row, Publish copies it onto the
 * live tip); this composable only binds it to the form fields and the page's actions.
 */
export function useTipEditor() {
    const {t} = useI18n()

    const entity = new TipDraft(useDraftDeps())

    // The rules come from the entity (`TipDraft.publishSchema`), the one place they are written.
    const publishSchema = computed(() => entity.publishSchema())

    const {defineField, errors: fieldErrors, validate} = useForm<PublishFields>({
        validationSchema: publishSchema,
        initialValues: {title: '', content: '', skillLevel: null, safetyWarnings: []},
    })

    const [title] = defineField('title', validateOnceFlagged)
    const [content] = defineField('content', validateOnceFlagged)
    const [skillLevel] = defineField('skillLevel', validateOnceFlagged)
    const [safetyWarnings] = defineField('safetyWarnings', validateOnceFlagged)

    const tagIds = ref<string[]>([])
    /** Names picked in the tag picker that still need a category: not on the tip yet, so publishing waits for them. */
    const unansweredTags = ref<string[]>([])
    const tagsFlagged = ref(false)
    const errors = computed<TipEditorErrors>(() => tagsFlagged.value && unansweredTags.value.length
        ? {...fieldErrors.value, tagIds: t('tips.tagPicker.unanswered', {names: unansweredTags.value.join(', ')})}
        : fieldErrors.value)
    const timeRequired = ref<string | null>(null)
    const budgetImpact = ref<string | null>(null)
    const requiredMaterials = ref<string[]>([])
    const {tagRecords: tipTags, categoryRecords: tipTagCategories} = useTipTagCategories()
    /** Autosave stays off until the add wizard is done (or skipped), so half-answered steps are not saved. */
    const readyForAutoSave = ref(false)

    const session = useDraftSession(entity, {autosave: readyForAutoSave})

    const timeRequiredOptions = computed(() => timeRequiredEditorOptions(t))
    const budgetImpactOptions = computed(() => budgetImpactEditorOptions(t))

    // --- form <-> draft ----------------------------------------------------------------------------------------
    let applying = false

    function gather(): TipPayload {
        return {
            title: title.value,
            content: content.value,
            tagIds: [...tagIds.value],
            skillLevel: skillLevel.value ?? null,
            timeRequired: timeRequired.value,
            budgetImpact: budgetImpact.value,
            requiredMaterials: [...requiredMaterials.value],
            safetyWarnings: [...safetyWarnings.value],
        }
    }

    /** Fills the form from the draft (on open and after a discard). */
    function applyPayload(payload: TipPayload) {
        applying = true
        try {
            title.value = payload.title
            content.value = payload.content
            tagIds.value = [...payload.tagIds]
            unansweredTags.value = []
            skillLevel.value = payload.skillLevel
            timeRequired.value = payload.timeRequired
            budgetImpact.value = payload.budgetImpact
            requiredMaterials.value = [...payload.requiredMaterials]
            safetyWarnings.value = [...payload.safetyWarnings]
        } finally {
            applying = false
        }
    }

    // Form edits flow into the draft; the draft's own autosave watcher takes it from there.
    watch(gather, () => {
        if (!applying && entity.phase.value === 'ready') entity.payload.value = gather()
    }, {deep: true, flush: 'sync'})

    /** Opens a new tip (`null`) or an existing one by id; the draft, when there is one, wins over the published version. */
    async function open(id: string | null) {
        const result = await entity.load(id)
        if (result === 'ready') applyPayload(entity.payload.value)
        return result
    }

    const handleImageUpload = useDraftImageUpload(entity, tipImageKey)

    // --- actions -----------------------------------------------------------------------------------------------
    // Save draft, Unpublish and Discard are shared with every other draftable editor.
    const {savingDraft, saveDraft, publish, unpublish, discardChanges} = useDraftActions({
        session,
        applyPayload: () => applyPayload(entity.payload.value),
        listPath: '/tips',
        context: 'useTipEditor',
        validate: async () => {
            tagsFlagged.value = false
            const {valid} = await validate()
            tagsFlagged.value = unansweredTags.value.length > 0
            return valid && !tagsFlagged.value
        },
    })

    const actionLoading = computed<SaveAction>(() => {
        if (entity.busy.value === 'publish') return 'publish'
        return savingDraft.value ? 'draft' : null
    })

    // Opening a blank tip needs no await, so a new tip is ready the moment the page renders.
    void entity.load(null)

    return {
        entity, session,
        title, content, tagIds, unansweredTags, skillLevel, timeRequired, budgetImpact,
        requiredMaterials, safetyWarnings, tipTags, tipTagCategories,
        readyForAutoSave, actionLoading, timeRequiredOptions, budgetImpactOptions, errors,
        open, handleImageUpload, saveDraft, publish, unpublish, discardChanges,
    }
}
