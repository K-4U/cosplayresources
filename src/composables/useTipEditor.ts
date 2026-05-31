import {computed, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import type {Schema} from '../../amplify/data/resource'
import {useAutoSave} from './useAutoSave'
import {useData} from './useData'
import {useToastStore} from '../stores/toast'
import {CDN_DOMAIN} from '../utils/assetUrl'
import {extractImageKeysFromContent, uploadTipImage} from '../utils/tipImageUpload'

export type SaveAction = 'draft' | 'publish' | 'delete' | null

type TipRecord = Schema['Tip']['type']
type TipTagRecord = Schema['TipTag']['type']

export function useTipEditor() {
    const {t} = useI18n()
    const client = useData()
    const toast = useToastStore()
    const router = useRouter()

    const title = ref('')
    const content = ref('')
    const tagIds = ref<string[]>([])
    const skillLevel = ref<number | null>(null)
    const timeRequired = ref<string | null>(null)
    const budgetImpact = ref<string | null>(null)
    const requiredMaterials = ref<string[]>([])
    const safetyWarnings = ref<string[]>([])
    const tipTags = ref<TipTagRecord[]>([])
    const savedTipId = ref<string | null>(null)
    const uploadedKeys = ref<string[]>([])
    const published = ref(false)
    const actionLoading = ref<SaveAction>(null)
    const readyForAutoSave = ref(false)

    const timeRequiredOptions = computed(() => [
        {title: t('tips.timeShort'), value: 'short'},
        {title: t('tips.timeMedium'), value: 'medium'},
        {title: t('tips.timeLong'), value: 'long'},
    ])

    const budgetImpactOptions = computed(() => [
        {title: t('tips.budgetSavesMoney'), value: 'saves_money'},
        {title: t('tips.budgetCheap'), value: 'cheap'},
        {title: t('tips.budgetAverage'), value: 'average'},
        {title: t('tips.budgetInvestment'), value: 'investment'},
    ])

    const canPublish = computed(() =>
        !!title.value.trim() && !!content.value.trim() && skillLevel.value !== null,
    )

    const {trigger, saveState} = useAutoSave(async () => {
        await persistTip(published.value)
    })

    const saveStatus = computed(() => {
        if (actionLoading.value && actionLoading.value !== 'delete') {
            return {icon: 'mdi:content-save-outline', color: 'primary', text: 'Saving...'}
        }
        if (saveState.value === 'saving') {
            return {icon: 'mdi:content-save-outline', color: 'primary', text: 'Saving...'}
        }
        if (saveState.value === 'saved') {
            return {icon: 'mdi:check-circle-outline', color: 'success', text: 'Saved ✓'}
        }
        if (saveState.value === 'error') {
            return {icon: 'mdi:alert-circle-outline', color: 'error', text: 'Auto-save failed'}
        }
        return {
            icon: 'mdi:clock-outline',
            color: 'medium-emphasis',
            text: published.value ? 'Published' : 'Draft',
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
            safetyWarnings: normalizeList(safetyWarnings.value),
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
    }

    async function handleImageUpload(file: File) {
        const {key, url} = await uploadTipImage(file)
        if (!uploadedKeys.value.includes(key)) uploadedKeys.value.push(key)
        return url
    }

    async function runSave(publishedValue: boolean) {
        actionLoading.value = publishedValue ? 'publish' : 'draft'
        try {
            await persistTip(publishedValue)
            toast.success(publishedValue ? t('tips.shareSuccess') : 'Draft saved')
            if (publishedValue && savedTipId.value) {
                await router.push(`/tips/${savedTipId.value}`)
            }
        } catch (error) {
            console.error('Failed to save tip:', error)
            toast.error(publishedValue ? t('tips.shareFailed') : 'Failed to save draft')
        } finally {
            actionLoading.value = null
        }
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
            console.error('Failed to delete tip:', error)
            toast.error(t('tips.deleteFailed'))
        } finally {
            actionLoading.value = null
        }
    }

    return {
        title, content, tagIds, skillLevel, timeRequired, budgetImpact,
        requiredMaterials, safetyWarnings, tipTags, savedTipId, uploadedKeys,
        published, actionLoading, readyForAutoSave,
        timeRequiredOptions, budgetImpactOptions, canPublish, saveStatus,
        loadTipTags, persistTip, handleImageUpload, runSave, deleteTip, stringList,
    }
}
