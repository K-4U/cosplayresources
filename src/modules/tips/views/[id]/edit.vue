<script lang="ts" setup>
definePage({meta: {action: 'update', subject: 'Tip'}})
import {subject} from '@casl/ability'
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute, useRouter} from 'vue-router'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {useBackNavigation} from '@/composables/useBackNavigation'
import {useData} from '@/composables/useData'
import {useTipEditor} from '@/modules/tips/composables/useTipEditor'
import {useAuth} from '@/modules/users/composables/useAuth'
import TipEditorCard from '@/modules/tips/components/TipEditorCard.vue'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const route = useRoute()
const router = useRouter()
const {user, checkStatus} = useAuth()
const client = useData()
const tipId = String((route.params as { id?: string }).id ?? '')
const fromAdmin = (route.query.from as string) === 'admin'
const {goBack: cancelEdit} = useBackNavigation(fromAdmin ? '/admin/tips' : `/tips/${tipId}`)

const {
  title, content, tagIds, skillLevel, timeRequired, budgetImpact,
  requiredMaterials, safetyWarnings, tipTags, savedTipId, uploadedKeys,
  published, lastSavedAt, actionLoading, readyForAutoSave,
  timeRequiredOptions, budgetImpactOptions, errors, saveStatus,
  loadTipTags, handleImageUpload, saveDraft, publish, deleteTip, stringList,
} = useTipEditor()

const pageLoading = ref(true)
const tipSubject = (value: { owner?: string | null }) => subject('Tip', value) as any

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), to: '/tips'},
  {title: title.value || t('tips.editTitle'), disabled: true},
])

onMounted(async () => {
  pageLoading.value = true
  try {
    await checkStatus({background: true})
    await loadTipTags()

    const {data} = await (client.models.Tip as any).get({id: tipId}, {authMode: 'userPool'})
    const tip = data

    if (!tip) {
      await router.replace('/tips')
      return
    }

    if (!can('update', tipSubject(tip))) {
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
    captureHandledError(error, {context: 'TipEdit.load'})
    console.error('Failed to load tip:', error)
    await router.replace('/tips')
  } finally {
    pageLoading.value = false
  }
})
</script>

<template>
  <v-container class="py-8">
    <!-- Breadcrumbs on the left, back button on the right -->
    <div class="mb-8 flex items-center justify-between gap-3 max-md:justify-start">
      <AppBreadcrumbs :items="breadcrumbs" class="min-w-0 max-md:hidden" flush/>
      <v-btn class="shrink-0" prepend-icon="mdi:arrow-left" @click="cancelEdit">
        {{ t('common.back') }}
      </v-btn>
    </div>

    <template v-if="!pageLoading">
      <TipEditorCard
          v-model:budget-impact="budgetImpact"
          v-model:content="content"
          v-model:required-materials="requiredMaterials"
          v-model:safety-warnings="safetyWarnings"
          v-model:skill-level="skillLevel"
          v-model:tag-ids="tagIds"
          v-model:time-required="timeRequired"
          v-model:title="title"
          :action-loading="actionLoading"
          :budget-impact-options="budgetImpactOptions"
          :errors="errors"
          :last-saved-at="lastSavedAt"
          :published="published"
          :card-title="t('tips.editTitle')"
          :on-image-upload="handleImageUpload"
          :save-status="saveStatus"
          :time-required-options="timeRequiredOptions"
          :tip-tags="tipTags"
      >
        <template #danger>
          <ConfirmDialog :loading="actionLoading === 'delete'" :message="t('tips.deleteConfirm')"
                         @confirm="deleteTip">
            <template #activator="{props}">
              <v-btn color="error" v-bind="props">
                {{ t('common.delete') }}
              </v-btn>
            </template>
          </ConfirmDialog>
        </template>

        <template #cancel>
          <v-btn :aria-label="t('common.cancel')" icon="mdi:close" size="default" @click="cancelEdit"></v-btn>
        </template>

        <template #actions>
          <v-btn :loading="actionLoading === 'draft'" variant="text"
                 @click="saveDraft({navigate: cancelEdit})">
            {{ t('tips.saveDraft') }}
          </v-btn>
          <v-btn :loading="actionLoading === 'publish'"
                 class="border-primary!" color="primary" variant="flat" @click="publish({navigate: cancelEdit})">
            {{ t('tips.publish') }}
          </v-btn>
        </template>
      </TipEditorCard>
    </template>

    <div v-else class="flex justify-center py-12">
      <v-progress-circular color="primary" indeterminate size="48"/>
    </div>
  </v-container>
</template>
