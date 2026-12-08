<script lang="ts" setup>
definePage({meta: {titleKey: 'pageTitles.tipEdit', action: 'update', subject: 'Tip'}})
import {subject} from '@casl/ability'
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute, useRouter} from 'vue-router'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {useBackNavigation} from '@/composables/useBackNavigation'
import DraftActions from '@/drafts/components/DraftActions.vue'
import DraftLeaveDialog from '@/drafts/components/DraftLeaveDialog.vue'
import DraftNotice from '@/drafts/components/DraftNotice.vue'
import {useDraftPageActions} from '@/drafts/useDraftPageActions'
import {useTipEditor} from '@/modules/tips/composables/useTipEditor'
import {useAuth} from '@/modules/users/composables/useAuth'
import TipEditorCard from '@/modules/tips/components/TipEditorCard.vue'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const route = useRoute()
const router = useRouter()
const {checkStatus} = useAuth()
const tipId = String((route.params as { id?: string }).id ?? '')
const fromAdmin = (route.query.from as string) === 'admin'

const {
  entity, session,
  title, content, tagIds, skillLevel, timeRequired, budgetImpact,
  requiredMaterials, safetyWarnings, tipTags, actionLoading, readyForAutoSave,
  timeRequiredOptions, budgetImpactOptions, errors,
  open, loadTipTags, handleImageUpload, saveDraft, publish, unpublish, discardChanges,
} = useTipEditor()

// A tip that was never published has no detail page yet, so "back" falls back to the list.
const {goBack: cancelEdit} = useBackNavigation(() => fromAdmin ? '/admin/tips' : !entity.neverPublished.value ? `/tips/${tipId}` : '/tips')

const pageLoading = ref(true)
const tipSubject = (value: { owner?: string | null }) => subject('Tip', value) as any

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), to: '/tips'},
  {title: title.value || t('tips.editTitle'), disabled: true},
])

/** First publish lands on the new tip; later publishes go back to where the editor came from. */
const afterPublish = (id: string, created: boolean) => created ? router.push(`/tips/${id}`) : cancelEdit()

// Ctrl/Cmd+S saves and stays; `P` publishes (after a question); the same as the buttons, in the actions dialog too.
const {requestPublish, canPublish, publishing} = useDraftPageActions({session, saveDraft: () => saveDraft(), publish: () => publish(afterPublish), unpublish, discard: discardChanges, back: cancelEdit})

onMounted(async () => {
  pageLoading.value = true
  try {
    await checkStatus({background: true})
    await loadTipTags()

    // The draft, when there is one, opens by default: editing never starts from a stale published version.
    if (await open(tipId) === 'notFound') {
      await router.replace('/tips')
      return
    }

    if (!can('update', tipSubject({owner: entity.ownerId.value}))) {
      await router.replace('/403')
      return
    }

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
      <DraftNotice :session="session" :view-path="`/tips/${tipId}`" @discard="discardChanges"/>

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
          :card-title="t('tips.editTitle')"
          :on-image-upload="handleImageUpload"
          :session="session"
          :time-required-options="timeRequiredOptions"
          v-model:tip-tags="tipTags"
          @discard="discardChanges"
          @unpublish="unpublish"
      >
        <template #actions>
          <DraftActions
              :can-publish="canPublish"
              :publishing="publishing"
              :saving-draft="actionLoading === 'draft'"
              :session="session"
              @publish="requestPublish"
              @save-draft="saveDraft({navigate: cancelEdit})"
          />
        </template>
      </TipEditorCard>
    </template>

    <div v-else class="flex justify-center py-12">
      <v-progress-circular color="primary" indeterminate size="48"/>
    </div>

    <DraftLeaveDialog :session="session"/>
  </v-container>
</template>
