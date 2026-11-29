import {computed, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {toTypedSchema} from '@vee-validate/zod'
import {useForm} from 'vee-validate'
import {z} from 'zod'
import type {Schema} from '@amplify/data/resource'
import {useAutoSave} from '@/composables/useAutoSave'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'
import {CDN_DOMAIN} from '@/utils/assetUrl'
import {extractImageKeysFromContent, uploadTipImage} from '@/utils/tipImageUpload'
import {createTipFieldSchemas, isEmptyOtherWarning} from '../utils/tipFormSchema'
import {validateOnceFlagged} from '@/utils/formValidation'

export type SaveAction = 'draft' | 'publish' | 'delete' | null

/** The fields publishing requires; everything else may stay empty, and drafts may be saved with any of it missing. */
interface PublishFields {
    title: string
    content: string
    skillLevel: number | null
    safetyWarnings: string[]
}

/** Messages of the publish rules a "Publish" attempt flagged, per field. */
export type TipEditorErrors = Partial<Record<keyof PublishFields, string>>

interface SaveOptions {
    draftUrlOnly?: boolean
    redirectTo?: string
    navigate?: () => void
}

type TipRecord = Schema['Tip']['type']
type TipTagRecord = Schema['TipTag']['type']

export function useTipEditor() {
    const {t} = useI18n()
    const client = useData()
    const toast = useToastStore()
    const router = useRouter()

    const publishSchema = computed(() => {
        const fields = createTipFieldSchemas(t)
        return toTypedSchema(z.object({
            title: fields.title,
            content: z.string().trim().min(1, t('tips.contentRequired')),
            skillLevel: fields.skillLevel,
            safetyWarnings: fields.safetyWarnings,
        }))
    })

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
    const savedTipId = ref<string | null>(null)
    const uploadedKeys = ref<string[]>([])
    const published = ref(false)
    /** When the tip was last written to the backend (autosave or a button), for the "saved at" line. */
    const lastSavedAt = ref<Date | null>(null)
    const actionLoading = ref<SaveAction>(null)
    const readyForAutoSave = ref(false)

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

    const {trigger, saveState} = useAutoSave(async () => {
        await persistTip(published.value)
    })

    const saveStatus = computed(() => {
        if (actionLoading.value && actionLoading.value !== 'delete') {
            return {icon: 'mdi:content-save-outline', color: 'primary', text: t('tips.draftSaving')}
        }
        if (saveState.value === 'saving') {
            return {icon: 'mdi:content-save-outline', color: 'primary', text: t('tips.draftSaving')}
        }
        if (saveState.value === 'saved') {
            return {icon: 'mdi:check-circle-outline', color: 'success', text: t('tips.savedStatus')}
        }
        if (saveState.value === 'error') {
            return {icon: 'mdi:alert-circle-outline', color: 'error', text: t('tips.autoSaveFailed')}
        }
        return {
            icon: 'mdi:clock-outline',
            color: 'medium-emphasis',
            text: published.value ? t('tips.published') : t('tips.draft'),
        }
    })

    watch(
        () => ({
            title: title.value,
            content: content.value,
            tagIds: [...tagIds.value],
            skillLevel: skillLevel.value,
            timeRequired: timeRequired.value,
            budgetImpact: budgetImpact.value,
            requiredMaterials: [...requiredMaterials.value],
            safetyWarnings: [...safetyWarnings.value],
        }),
        () => {
            if (!readyForAutoSave.value) return
            if (!title.value.trim() && !content.value.trim()) return
            trigger()
        },
        {deep: true},
    )

    function normalizeString(value: string) {
        return value.trim() || null
    }

    function normalizeList(values: string[]) {
        return values.map(v => v.trim()).filter(Boolean)
    }

    function stringList(values: Array<string | null> | null | undefined): string[] {
        return (values ?? []).filter((v): v is string => Boolean(v))
    }

    function buildPayload(publishedValue: boolean, imageKeys: string[]) {
        return {
            title: normalizeString(title.value),
            content: normalizeString(content.value),
            tagIds: [...tagIds.value],
            skillLevel: skillLevel.value,
            timeRequired: timeRequired.value,
            budgetImpact: budgetImpact.value,
            requiredMaterials: normalizeList(requiredMaterials.value),
            safetyWarnings: normalizeList(safetyWarnings.value).filter(warning => !isEmptyOtherWarning(warning)),
            imageKeys,
            published: publishedValue,
        }
    }

    async function loadTipTags() {
        const {data} = await ((client.models as any).TipTag.list() as Promise<{ data: TipTagRecord[] }>)
        tipTags.value = [...(data ?? [])].sort((a, b) => a.name.localeCompare(b.name))
    }

    async function cleanupOrphanImages(markdownContent: string, currentImageKeys: string[]) {
        const referenced = extractImageKeysFromContent(markdownContent, CDN_DOMAIN)
        const orphans = currentImageKeys.filter(key => !referenced.includes(key))
        if (orphans.length) {
            const {remove} = await import('aws-amplify/storage')
            await Promise.all(orphans.map(key => remove({path: key})))
        }
        return referenced
    }

    async function persistTip(publishedValue = published.value) {
        const imageKeys = await cleanupOrphanImages(content.value, uploadedKeys.value)
        uploadedKeys.value = imageKeys
        const payload = buildPayload(publishedValue, imageKeys)

        if (!savedTipId.value) {
            const {data} = await ((client.models.Tip as any).create(payload, {authMode: 'userPool'}) as Promise<{
                data: TipRecord | null
            }>)
            if (data?.id) savedTipId.value = data.id
        } else {
            await (client.models.Tip as any).update({id: savedTipId.value, ...payload}, {authMode: 'userPool'})
        }

        published.value = publishedValue
        lastSavedAt.value = new Date()
    }

    async function handleImageUpload(file: File) {
        const {key, url} = await uploadTipImage(file)
        if (!uploadedKeys.value.includes(key)) uploadedKeys.value.push(key)
        return url
    }

    async function runSave(publishedValue: boolean, options?: SaveOptions) {
        actionLoading.value = publishedValue ? 'publish' : 'draft'
        try {
            await persistTip(publishedValue)
            toast.success(publishedValue ? t('tips.shareSuccess') : t('tips.draftSaved'))
            if (savedTipId.value) {
                if (!publishedValue && options?.draftUrlOnly) {
                    // Update the URL bar silently — no navigation, no component swap.
                    // If the user refreshes, the edit page loads the saved tip by ID.
                    window.history.replaceState({}, '', `/tips/${savedTipId.value}/edit`)
                } else if (options?.navigate) {
                    // Editing an *existing* tip doesn't change its identity, so "where to land
                    // after saving" is exactly the same destination as Cancel — reuse the same
                    // back-if-possible navigation instead of always pushing a new history entry
                    // (which would otherwise leave this edit page stuck in history forever, making
                    // a later "Back to Tips" land back on the edit form instead of the list).
                    options.navigate()
                } else {
                    await router.push(options?.redirectTo ?? `/tips/${savedTipId.value}`)
                }
            }
        } catch (error) {
            captureHandledError(error, {context: 'useTipEditor.save'})
            console.error('Failed to save tip:', error)
            toast.error(publishedValue ? t('tips.shareFailed') : t('tips.draftSaveFailed'))
        } finally {
            actionLoading.value = null
        }
    }

    const saveDraft = (options?: SaveOptions) => runSave(false, options)

    /** Publishing is the only save that needs the full schema; a failed attempt only flags the fields. */
    async function publish(options?: SaveOptions) {
        if ((await validate()).valid) await runSave(true, options)
    }

    async function deleteTip() {
        if (!savedTipId.value) return
        actionLoading.value = 'delete'
        try {
            const {remove} = await import('aws-amplify/storage')
            await Promise.all([...new Set(uploadedKeys.value)].map(key => remove({path: key})))
            await (client.models.Tip as any).delete({id: savedTipId.value}, {authMode: 'userPool'})
            toast.success(t('tips.deleteSuccess'))
            await router.push('/tips')
        } catch (error) {
            captureHandledError(error, {context: 'useTipEditor.delete'})
            console.error('Failed to delete tip:', error)
            toast.error(t('tips.deleteFailed'))
        } finally {
            actionLoading.value = null
        }
    }

    return {
        title, content, tagIds, skillLevel, timeRequired, budgetImpact,
        requiredMaterials, safetyWarnings, tipTags, savedTipId, uploadedKeys,
        published, lastSavedAt, actionLoading, readyForAutoSave,
        timeRequiredOptions, budgetImpactOptions, errors, saveStatus,
        loadTipTags, handleImageUpload, saveDraft, publish, deleteTip, stringList,
    }
}
