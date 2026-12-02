import {computed, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {toTypedSchema} from '@vee-validate/zod'
import {useForm} from 'vee-validate'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {useDraftDeps} from '@/drafts/useDraftDeps'
import {useDraftActions} from '@/drafts/useDraftActions'
import {useDraftSession} from '@/drafts/useDraftSession'
import {uploadTipImage} from '@/utils/tipImageUpload'
import {validateOnceFlagged} from '@/utils/formValidation'
import {TipDraft} from '../drafts/TipDraft'
import type {TipPayload} from '../drafts/tipDraftType'

export type SaveAction = 'draft' | 'publish' | null

/** The fields publishing requires; everything else may stay empty, and drafts may be saved with any of it missing. */
interface PublishFields {
    title: string
    content: string
    skillLevel: number | null
    safetyWarnings: string[]
}

/** Messages of the publish rules a "Publish" attempt flagged, per field. */
export type TipEditorErrors = Partial<Record<keyof PublishFields, string>>

type TipTagRecord = Schema['TipTag']['type']

/**
 * The tip editor's state. Persistence is a `TipDraft` (autosave into a private Draft row, Publish copies it onto the
 * live tip); this composable only binds it to the form fields and the page's actions.
 */
export function useTipEditor() {
    const {t} = useI18n()
    const client = useData()

    const entity = new TipDraft(useDraftDeps())

    // The rules come from the entity (`TipDraft.publishSchema`), the one place they are written.
    const publishSchema = computed(() => toTypedSchema(entity.publishSchema()))

    const {defineField, errors, validate} = useForm<PublishFields>({
        validationSchema: publishSchema,
        initialValues: {title: '', content: '', skillLevel: null, safetyWarnings: []},
    })

    const [title] = defineField('title', validateOnceFlagged)
    const [content] = defineField('content', validateOnceFlagged)
    const [skillLevel] = defineField('skillLevel', validateOnceFlagged)
    const [safetyWarnings] = defineField('safetyWarnings', validateOnceFlagged)

    const tagIds = ref<string[]>([])
    const timeRequired = ref<string | null>(null)
    const budgetImpact = ref<string | null>(null)
    const requiredMaterials = ref<string[]>([])
    const tipTags = ref<TipTagRecord[]>([])
    /** Autosave stays off until the add wizard is done (or skipped), so half-answered steps are not saved. */
    const readyForAutoSave = ref(false)

    const session = useDraftSession(entity, {autosave: readyForAutoSave})

    const timeRequiredOptions = computed(() => [
        {title: t('tips.timeShort'), value: 'short', iconCount: 1},
        {title: t('tips.timeMedium'), value: 'medium', iconCount: 2},
        {title: t('tips.timeLong'), value: 'long', iconCount: 3},
    ])

    const budgetImpactOptions = computed(() => [
        {title: t('tips.budgetSavesMoney'), value: 'saves_money', iconText: '€', color: 'success'},
        {title: t('tips.budgetCheap'), value: 'cheap', iconText: '€'},
        {title: t('tips.budgetAverage'), value: 'average', iconText: '€€'},
        {title: t('tips.budgetInvestment'), value: 'investment', iconText: '€€€'},
    ])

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

    async function loadTipTags() {
        const {data} = await ((client.models as any).TipTag.list() as Promise<{ data: TipTagRecord[] }>)
        tipTags.value = [...(data ?? [])].sort((a, b) => a.name.localeCompare(b.name))
    }

    async function handleImageUpload(file: File) {
        const {key, url} = await uploadTipImage(file)
        entity.registerAsset(key)
        return url
    }

    // --- actions -----------------------------------------------------------------------------------------------
    // Save draft, Unpublish and Discard are shared with every other draftable editor.
    const {savingDraft, saveDraft, publish, unpublish, discardChanges} = useDraftActions({
        session,
        applyPayload: () => applyPayload(entity.payload.value),
        listPath: '/tips',
        context: 'useTipEditor',
        validate: async () => (await validate()).valid,
    })

    const actionLoading = computed<SaveAction>(() => {
        if (entity.busy.value === 'publish') return 'publish'
        return savingDraft.value ? 'draft' : null
    })

    // Opening a blank tip needs no await, so a new tip is ready the moment the page renders.
    void entity.load(null)

    return {
        entity, session,
        title, content, tagIds, skillLevel, timeRequired, budgetImpact,
        requiredMaterials, safetyWarnings, tipTags,
        readyForAutoSave, actionLoading, timeRequiredOptions, budgetImpactOptions, errors,
        open, loadTipTags, handleImageUpload, saveDraft, publish, unpublish, discardChanges,
    }
}
