<script lang="ts" setup>
import {computed, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute, useRouter} from 'vue-router'
import type {Schema} from '../../../../amplify/data/resource'
import AppBreadcrumbs from '../../../components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '../../../components/ui/ConfirmDialog.vue'
import MarkdownEditor from '../../../components/ui/MarkdownEditor.vue'
import TagSelector from '../../../components/ui/TagSelector.vue'
import {useAutoSave} from '../../../composables/useAutoSave'
import {useData} from '../../../composables/useData'
import {useAuth} from '../../../modules/auth/composables/useAuth'
import MaterialsInput from '../../../modules/tips/components/MaterialsInput.vue'
import SafetyWarningsInput from '../../../modules/tips/components/SafetyWarningsInput.vue'
import SkillLevelInput from '../../../modules/tips/components/SkillLevelInput.vue'
import {useToastStore} from '../../../stores/toast'
import {CDN_DOMAIN} from '../../../utils/assetUrl'
import {extractImageKeysFromContent, uploadTipImage} from '../../../utils/tipImageUpload'

type TipRecord = Schema['Tip']['type']
type TipTagRecord = Schema['TipTag']['type']

type SaveAction = 'draft' | 'publish' | 'delete' | null

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {user, isAdmin, checkStatus} = useAuth()
const tipId = String((route.params as { id?: string }).id ?? '')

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
const pageLoading = ref(true)

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), to: '/tips'},
  {title: title.value || 'Edit Tip', disabled: true},
])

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

const canPublish = computed(() => !!title.value.trim() && !!content.value.trim() && skillLevel.value !== null)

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

  return {icon: 'mdi:clock-outline', color: 'medium-emphasis', text: published.value ? 'Published' : 'Draft'}
})

function normalizeString(value: string) {
  return value.trim() || null
}

function normalizeList(values: string[]) {
  return values
      .map(value => value.trim())
      .filter(Boolean)
}

function stringList(values: Array<string | null> | null | undefined) {
  return (values ?? []).filter((value): value is string => Boolean(value))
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
  if (!savedTipId.value) return

  const imageKeys = await cleanupOrphanImages(content.value, uploadedKeys.value)
  uploadedKeys.value = imageKeys

  await (client.models.Tip as any).update({
    id: savedTipId.value,
    ...buildPayload(publishedValue, imageKeys),
  }, {authMode: 'userPool'})

  published.value = publishedValue
}

async function handleImageUpload(file: File) {
  const {key, url} = await uploadTipImage(file)
  if (!uploadedKeys.value.includes(key)) {
    uploadedKeys.value.push(key)
  }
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
    const keys = [...new Set(uploadedKeys.value)]
    await Promise.all(keys.map(key => remove({path: key})))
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

const {trigger, saveState} = useAutoSave(async () => {
  await persistTip(published.value)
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
      trigger()
    },
    {deep: true},
)

onMounted(async () => {
  pageLoading.value = true

  try {
    await checkStatus({background: true})
    await loadTipTags()

    const {data} = await ((client.models.Tip as any).get({id: tipId}, {authMode: 'userPool'}) as Promise<{
      data: TipRecord | null
    }>)
    const tip = data

    if (!tip) {
      await router.replace('/tips')
      return
    }

    if (!isAdmin.value && tip.owner !== user.value?.userId) {
      await router.replace(`/tips/${tipId}`)
      return
    }

    title.value = tip.title ?? ''
    content.value = tip.content ?? ''
    tagIds.value = stringList(tip.tagIds)
    skillLevel.value = tip.skillLevel ?? null
    timeRequired.value = tip.timeRequired ?? null
    budgetImpact.value = tip.budgetImpact ?? null
    requiredMaterials.value = stringList(tip.requiredMaterials)
    safetyWarnings.value = stringList(tip.safetyWarnings)
    uploadedKeys.value = stringList(tip.imageKeys)
    published.value = !!tip.published
    savedTipId.value = tip.id
    readyForAutoSave.value = true
  } catch (error) {
    console.error('Failed to load tip:', error)
    await router.replace('/tips')
  } finally {
    pageLoading.value = false
  }
})
</script>

<template>
  <v-container class="py-8">
    <AppBreadcrumbs :items="breadcrumbs"/>

    <v-row v-if="!pageLoading" justify="center">
      <v-col cols="12" md="8">
        <v-card class="glass-card" elevation="0">
          <v-card-title class="d-flex align-center justify-space-between flex-wrap ga-3 pa-6">
            <span class="text-h4">Edit Tip</span>
            <div class="d-flex align-center ga-2 text-caption">
              <v-icon :color="saveStatus.color" size="16">{{ saveStatus.icon }}</v-icon>
              <span :class="`text-${saveStatus.color}`">{{ saveStatus.text }}</span>
            </div>
          </v-card-title>

          <v-card-text>
            <v-form>
              <v-text-field
                  v-model="title"
                  :label="t('tips.fieldProblem')"
                  class="mb-4"
                  variant="outlined"
              />

              <TagSelector
                  v-model="tagIds"
                  :label="t('tips.fieldTags')"
                  :tags="tipTags as any"
                  class="mb-4"
              />

              <div class="mb-4">
                <SkillLevelInput v-model="skillLevel"/>
              </div>

              <v-row>
                <v-col cols="12" md="6">
                  <v-select
                      v-model="timeRequired"
                      :items="timeRequiredOptions"
                      :label="t('tips.fieldTimeRequired')"
                      clearable
                      item-title="title"
                      item-value="value"
                      variant="outlined"
                  />
                </v-col>
                <v-col cols="12" md="6">
                  <v-select
                      v-model="budgetImpact"
                      :items="budgetImpactOptions"
                      :label="t('tips.fieldBudgetImpact')"
                      clearable
                      item-title="title"
                      item-value="value"
                      variant="outlined"
                  />
                </v-col>
              </v-row>

              <MaterialsInput v-model="requiredMaterials" class="mb-4"/>
              <SafetyWarningsInput v-model="safetyWarnings" class="mb-4"/>

              <div class="text-caption text-medium-emphasis mb-1">{{ t('tips.fieldContent') }}</div>
              <MarkdownEditor
                  v-model="content"
                  :allow-images="true"
                  :disabled="actionLoading !== null"
                  :on-image-upload="handleImageUpload"
                  :placeholder="t('tips.fieldContent')"
                  class="mb-6"
              />
            </v-form>
          </v-card-text>

          <v-card-actions class="px-6 pb-6 pt-0">
            <ConfirmDialog :loading="actionLoading === 'delete'" :message="t('tips.deleteConfirm')"
                           @confirm="deleteTip">
              <template #activator="{props}">
                <v-btn class="text-none" color="error" v-bind="props" variant="text">
                  {{ t('common.delete') }}
                </v-btn>
              </template>
            </ConfirmDialog>
            <v-spacer/>
            <v-btn :to="`/tips/${tipId}`" class="text-none" variant="text">
              {{ t('common.cancel') }}
            </v-btn>
            <v-btn
                :loading="actionLoading === 'draft'"
                class="text-none"
                variant="outlined"
                @click="runSave(false)"
            >
              Save Draft
            </v-btn>
            <v-btn
                :disabled="!canPublish"
                :loading="actionLoading === 'publish'"
                class="text-none"
                color="primary"
                variant="flat"
                @click="runSave(true)"
            >
              Publish
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>

    <div v-else class="d-flex justify-center py-12">
      <v-progress-circular color="primary" indeterminate size="48"/>
    </div>
  </v-container>
</template>
